import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as electron from 'electron';
import { connect } from './ipc.js';
import { TvWindow } from './displays.js';
import { createHandler } from './protocol.js';
import { GameStore } from './store.js';

const { app, BrowserWindow, Menu, dialog, ipcMain, protocol, screen, session } = electron;

const preload = (name) => fileURLToPath(new URL(`../preload/${name}.cjs`, import.meta.url));
const windowOptions = (preloadName) => ({
  backgroundColor: '#070b3f',
  autoHideMenuBar: true,
  webPreferences: {
    preload: preload(preloadName),
    contextIsolation: true,
    sandbox: true,
    nodeIntegration: false,
    spellcheck: false,
    backgroundThrottling: false,
  },
});

const CLOSE_PATIENCE = 2000;
const MOVE_SETTLES = 300;

function createHostWindow() {
  // Auf dem Laptop öffnen, auch wenn Windows den Fernseher als Hauptbildschirm führt.
  const display = screen.getAllDisplays().find((d) => d.internal) ?? screen.getPrimaryDisplay();
  const { x, y, width: maxWidth, height: maxHeight } = display.workArea;
  const width = Math.min(1440, maxWidth);
  const height = Math.min(900, maxHeight);
  return new BrowserWindow({
    ...windowOptions('host'),
    title: 'Jeopardy',
    x: x + Math.round((maxWidth - width) / 2),
    y: y + Math.round((maxHeight - height) / 2),
    width,
    height,
    minWidth: 1024,
    minHeight: 640,
  });
}

/** Lässt die Oberfläche vor dem Schließen speichern oder nachfragen. Antwortet sie gar nicht, schließt es trotzdem. */
function finishBeforeClose(hostWindow, connection) {
  let asking = false;
  let patience = null;

  async function answer(mayClose) {
    if (!asking) return;
    asking = false;
    clearTimeout(patience);
    if (!mayClose) return;
    await Promise.race([connection.settled(), new Promise((r) => { setTimeout(r, CLOSE_PATIENCE); })]);
    connection.stop();
    hostWindow.destroy();
  }

  ipcMain.on('close-pending', () => clearTimeout(patience));
  ipcMain.on('close-answer', (_event, mayClose) => answer(mayClose));
  hostWindow.on('close', (event) => {
    event.preventDefault();
    if (asking) return;
    asking = true;
    patience = setTimeout(answer, CLOSE_PATIENCE, true);
    hostWindow.webContents.send('before-close');
  });
}

/** Für den Bau auf GitHub: Meldet in einer Datei, dass die Oberfläche geladen ist, und beendet sich. */
function reportWhenLoaded(hostWindow, file) {
  hostWindow.webContents.once('did-finish-load', async () => {
    await hostWindow.webContents.executeJavaScript(`new Promise((resolve) => {
      const check = () => ('ready' in document.body.dataset ? resolve() : setTimeout(check, 50));
      check();
    })`);
    fs.writeFileSync(file, 'ok');
    app.exit(0);
  });
}

function launch() {
  Menu.setApplicationMenu(null);
  const store = new GameStore(path.join(app.getPath('userData'), 'spiele'));
  protocol.handle('app', createHandler(store));
  session.defaultSession.setPermissionRequestHandler((_contents, _permission, answer) => answer(false));

  const hostWindow = createHostWindow();
  let connection = null;
  const tv = new TvWindow({
    electron,
    options: windowOptions('tv'),
    hostWindow,
    onChange: () => connection?.sendDisplays(),
  });
  connection = connect({ electron, store, tv, hostWindow });
  finishBeforeClose(hostWindow, connection);
  let settling = null;
  hostWindow.on('move', () => {
    clearTimeout(settling);
    settling = setTimeout(() => { if (!hostWindow.isDestroyed()) tv.hostMoved(); }, MOVE_SETTLES);
  });
  app.on('second-instance', () => {
    if (hostWindow.isMinimized()) hostWindow.restore();
    hostWindow.focus();
  });
  if (process.env.JEOPARDY_SMOKE) reportWhenLoaded(hostWindow, process.env.JEOPARDY_SMOKE);
  hostWindow.loadURL('app://src/ui/host.html');
}

process.on('uncaughtException', (error) => {
  dialog.showErrorBox('Jeopardy hat ein Problem', `${error.message}\n\nDeine Spiele sind gespeichert. Starte die App neu.`);
  app.exit(1);
});

// Die App braucht kein Netz. Chromium würde sonst von sich aus Wörterbücher und Updates abrufen.
app.commandLine.appendSwitch('host-resolver-rules', 'MAP * ~NOTFOUND');
app.commandLine.appendSwitch('no-proxy-server');

if (process.env.JEOPARDY_DATA_DIR) app.setPath('userData', process.env.JEOPARDY_DATA_DIR);

if (app.requestSingleInstanceLock()) {
  protocol.registerSchemesAsPrivileged([
    { scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } },
  ]);
  app.on('web-contents-created', (_event, contents) => {
    contents.on('will-navigate', (event) => event.preventDefault());
    contents.setWindowOpenHandler(() => ({ action: 'deny' }));
  });
  app.on('window-all-closed', () => app.quit());
  app.whenReady().then(launch);
} else {
  app.quit();
}
