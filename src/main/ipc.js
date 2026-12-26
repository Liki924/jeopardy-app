import path from 'node:path';
import { exportGame, importGame } from './archive.js';
import { GameSession } from './session.js';
import { AUDIO_TYPES, IMAGE_TYPES } from './store.js';
import { hostView, tvView } from '../shared/views.js';

const ARCHIVE_FILTER = [{ name: 'Jeopardy-Spiel', extensions: ['jeopardy'] }];
const MEDIA_FILTERS = {
  image: [{ name: 'Bilder', extensions: IMAGE_TYPES }],
  audio: [{ name: 'Töne', extensions: AUDIO_TYPES }],
};

const safeFileName = (title) => title.replace(/[<>:"/\\|?*\u0000-\u001f]/g, '').replace(/[. ]+$/, '').trim() || 'Spiel';

/** Verbindet die Oberfläche mit Speicher, laufendem Spiel und Fernseh-Fenster. */
export function connect({ electron, store, tv, hostWindow }) {
  const { ipcMain, dialog, powerSaveBlocker } = electron;
  let play = null; // { id, session, saveFailed, awake }
  let lastSave = Promise.resolve();

  const toHost = (channel, payload) => {
    if (!hostWindow.isDestroyed()) hostWindow.webContents.send(channel, payload);
  };
  const sendDisplays = () => toHost('displays', tv.status());
  const sendTv = () => play && tv.send('view', tvView(play.session.game, play.session.state));
  const sendPlay = () => {
    if (!play) return;
    const { session, saveFailed } = play;
    toHost('play', { view: hostView(session.game, session.state), canUndo: session.canUndo, saveFailed });
    sendTv();
  };

  function saveSession() {
    const current = play;
    lastSave = store.saveSession(current.id, current.session).then(() => true, () => false).then((saved) => {
      if (current.saveFailed === !saved) return;
      current.saveFailed = !saved;
      if (play === current) sendPlay();
    });
    return lastSave;
  }

  async function begin(id, session) {
    stop();
    play = { id, session, saveFailed: false, awake: powerSaveBlocker.start('prevent-display-sleep') };
    if (!tv.isOpen) tv.open();
    sendPlay();
    await saveSession();
  }

  async function change(work) {
    if (!play) throw new Error('Es läuft gerade kein Spiel.');
    work(play.session);
    sendPlay();
    await saveSession();
  }

  function stop() {
    if (play) powerSaveBlocker.stop(play.awake);
    play = null;
    tv.close();
  }

  const handlers = {
    'games.list': () => store.list(),
    'games.create': (title) => store.create(title),
    'games.load': (id) => store.load(id),
    'games.save': (game) => store.save(game),
    'games.copy': (id) => store.copy(id),
    'games.remove': (id) => store.remove(id),
    'games.clean': (id) => store.cleanMedia(id),
    async 'games.export'(id) {
      const { title } = await store.load(id);
      const { canceled, filePath } = await dialog.showSaveDialog(hostWindow, {
        defaultPath: `${safeFileName(title)}.jeopardy`,
        filters: ARCHIVE_FILTER,
      });
      if (canceled || !filePath) return false;
      await exportGame(store, id, filePath);
      return true;
    },
    async 'games.import'() {
      const { canceled, filePaths } = await dialog.showOpenDialog(hostWindow, { filters: ARCHIVE_FILTER, properties: ['openFile'] });
      return canceled || !filePaths.length ? null : importGame(store, filePaths[0]);
    },
    async 'media.pick'(id, kind) {
      const { canceled, filePaths } = await dialog.showOpenDialog(hostWindow, { filters: MEDIA_FILTERS[kind], properties: ['openFile'] });
      if (canceled || !filePaths.length) return null;
      const allowed = kind === 'image' ? IMAGE_TYPES : AUDIO_TYPES;
      if (!allowed.includes(path.extname(filePaths[0]).slice(1).toLowerCase())) {
        throw new Error(`Dieses Dateiformat wird nicht unterstützt. Möglich sind: ${allowed.join(', ')}.`);
      }
      return store.addMedia(id, filePaths[0]);
    },
    async 'play.start'(id, names, replace = false) {
      if (!replace && await store.hasSession(id)) throw new Error('Dieses Spiel ist noch nicht zu Ende.');
      await begin(id, GameSession.start(await store.load(id), names));
      await store.cleanMedia(id).catch(() => {});
    },
    async 'play.resume'(id) {
      const session = await store.loadSession(id);
      if (!session) throw new Error('Dieser Spielstand lässt sich nicht mehr öffnen. Starte das Spiel neu.');
      await begin(id, session);
    },
    'play.dispatch': (action) => change((session) => session.dispatch(action)),
    async 'play.save'() {
      if (play) await saveSession();
      if (play?.saveFailed) throw new Error('Der Spielstand lässt sich gerade nicht speichern.');
    },
    'play.undo': () => change((session) => session.undo()),
    async 'play.leave'() {
      if (!play) return;
      const { id, session } = play;
      stop();
      await lastSave;
      if (session.state.phase === 'ranking') {
        await store.removeSession(id);
        await store.cleanMedia(id).catch(() => {});
      }
    },
    'tv.open': (displayId) => { tv.open(displayId ?? undefined); },
    'tv.openAsWindow': () => tv.openAsWindow(),
    'tv.close': () => tv.close(),
  };

  // Fehler gehen als Meldung zurück, weil Electron sie sonst mit englischem Vorspann versieht.
  ipcMain.handle('call', async (event, name, ...args) => {
    if (event.sender !== hostWindow.webContents || !Object.hasOwn(handlers, name)) return { ok: false, message: 'Nicht erlaubt.' };
    try {
      return { ok: true, value: await handlers[name](...args) };
    } catch (error) {
      return { ok: false, message: error.code ? `Das hat nicht geklappt (${error.code}). Versuche es noch mal.` : error.message };
    }
  });
  ipcMain.on('host-ready', (event) => {
    if (event.sender !== hostWindow.webContents) return;
    sendDisplays();
    sendPlay();
  });
  ipcMain.on('tv-ready', (event) => tv.owns(event.sender) && sendTv());

  return { sendDisplays, stop, settled: () => lastSave };
}
