import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { _electron } from 'playwright-core';
import { GameStore } from '../../src/main/store.js';
import { fullGame } from '../unit/builders.js';

export { fullGame, at } from '../unit/builders.js';

// Ohne Schrägstrich am Ende, sonst liest Windows den Pfad in Anführungszeichen falsch.
export const root = path.resolve(fileURLToPath(new URL('../../', import.meta.url)));
export const fixture = (name) => path.join(root, 'tests/fixtures', name);

export const LAPTOP = { id: 1, label: 'Laptop', bounds: { x: 0, y: 0, width: 1920, height: 1080 } };
export const TV = { id: 2, label: 'Fernseher', bounds: { x: 1920, y: 0, width: 1920, height: 1080 } };

/** Tauscht im laufenden Programm aus, welche Bildschirme Windows meldet. */
async function setDisplays(app, displays) {
  await app.evaluate(({ screen }, list) => {
    const full = list.map((d) => ({ ...d, workArea: d.bounds, workAreaSize: d.bounds, size: d.bounds, scaleFactor: 1 }));
    const before = screen.getAllDisplays().length;
    screen.getAllDisplays = () => full;
    screen.getPrimaryDisplay = () => full[0];
    globalThis.hostDisplay ??= 1;
    screen.getDisplayMatching = () => full.find((d) => d.id === globalThis.hostDisplay) ?? full[0];
    screen.emit(full.length < before ? 'display-removed' : 'display-added', {}, full.at(-1));
  }, displays);
}

export async function launchApp({ dataDir, tv = true } = {}) {
  const ownDir = dataDir ?? await fs.mkdtemp(path.join(os.tmpdir(), 'jeopardy-e2e-'));
  const env = { ...process.env, JEOPARDY_DATA_DIR: ownDir };
  delete env.NODE_OPTIONS;
  const packaged = process.env.JEOPARDY_EXE;
  const app = await _electron.launch({
    executablePath: packaged ?? createRequire(import.meta.url)('electron'),
    args: [...(process.platform === 'linux' ? ['--no-sandbox', '--disable-gpu'] : []), ...(packaged ? [] : [root])],
    env,
    timeout: 30_000,
  });
  const host = await app.firstWindow();
  const errors = [];
  host.on('pageerror', (error) => errors.push(error));
  await host.waitForSelector('body[data-ready]', { state: 'attached' });
  host.setDefaultTimeout(5000);
  await setDisplays(app, tv ? [LAPTOP, TV] : [LAPTOP]);
  return {
    app,
    host,
    errors,
    dataDir: ownDir,
    connectTv: () => setDisplays(app, [LAPTOP, TV]),
    unplugTv: () => setDisplays(app, [LAPTOP]),
    setDisplays: (displays) => setDisplays(app, displays),
    /** Tut so, als hätte jemand das Steuerfenster auf einen anderen Bildschirm gezogen. */
    moveHostTo: (id) => app.evaluate(({ BrowserWindow }, display) => {
      globalThis.hostDisplay = display;
      BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().includes('host.html')).emit('move');
    }, id),
    async tv() {
      for (let i = 0; i < 100; i++) {
        const page = app.windows().find((w) => w.url().includes('tv.html'));
        if (page) {
          page.setDefaultTimeout(5000);
          await page.waitForSelector('body[data-ready]', { state: 'attached' });
          return page;
        }
        await new Promise((r) => setTimeout(r, 50));
      }
      throw new Error('Das Fernseh-Fenster ist nicht aufgegangen.');
    },
    hasTv: () => app.windows().some((w) => w.url().includes('tv.html')),
    close: () => app.close(),
  };
}

const cleanups = new WeakMap();

/** Räumt nach dem Test in umgekehrter Reihenfolge auf: erst das Programm schließen, dann seinen Ordner löschen. */
function cleanUp(t, work) {
  if (!cleanups.has(t)) {
    cleanups.set(t, []);
    t.after(async () => { for (const next of cleanups.get(t).reverse()) await next(); });
  }
  cleanups.get(t).push(work);
}

/** Startet das Programm für einen Test und räumt danach auf. */
export async function withApp(t, options) {
  const running = await launchApp(options);
  cleanUp(t, async () => {
    await running.close().catch(() => {});
    if (!options?.dataDir) await fs.rm(running.dataDir, { recursive: true, force: true, maxRetries: 5 }).catch(() => {});
  });
  return running;
}

export async function tempDir(t) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'jeopardy-e2e-'));
  cleanUp(t, () => fs.rm(dir, { recursive: true, force: true, maxRetries: 5 }).catch(() => {}));
  return dir;
}

/** Legt ein fertiges Spiel direkt im Datenordner ab. */
export async function seedGame(dataDir, options = {}, change = () => {}) {
  const store = new GameStore(path.join(dataDir, 'spiele'));
  const { id } = await store.create('x');
  const game = { ...fullGame(options), id, title: options.title ?? 'Testspiel' };
  await change(game, (file) => store.addMedia(id, file));
  await store.save(game);
  return { store, game, id };
}

export async function until(check, message = 'Zeit abgelaufen') {
  for (let i = 0; i < 100; i++) {
    if (await check()) return;
    await new Promise((r) => setTimeout(r, 50));
  }
  throw new Error(message);
}
