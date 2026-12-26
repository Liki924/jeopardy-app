export function pickDisplay(displays, hostDisplayId) {
  const others = displays.filter((d) => d.id !== hostDisplayId).map((d) => d.id);
  if (!others.length) return { mode: 'single' };
  return others.length === 1 ? { mode: 'auto', id: others[0] } : { mode: 'choose', ids: others };
}

/** Das Fenster mit dem Spielbrett. Electron kommt von außen, damit die Bildschirmwahl ohne Electron testbar bleibt. */
export class TvWindow {
  #electron;
  #options;
  #hostWindow;
  #onChange;
  #window = null;
  #displayId = null;

  constructor({ electron, options, hostWindow, onChange }) {
    this.#electron = electron;
    this.#options = options;
    this.#hostWindow = hostWindow;
    this.#onChange = onChange;
    for (const event of ['display-added', 'display-removed', 'display-metrics-changed']) {
      electron.screen.on(event, () => this.#displaysChanged());
    }
  }

  get isOpen() { return this.#window !== null; }

  get #displays() { return this.#electron.screen.getAllDisplays(); }

  get #choice() {
    const { screen } = this.#electron;
    return pickDisplay(this.#displays, screen.getDisplayMatching(this.#hostWindow.getBounds()).id);
  }

  status() {
    const choice = this.#choice;
    const ids = choice.ids ?? (choice.id === undefined ? [] : [choice.id]);
    return {
      count: this.#displays.length,
      tvOpen: this.isOpen,
      asWindow: this.isOpen && this.#displayId === null,
      choices: ids.map((id) => {
        const { label, size } = this.#displays.find((d) => d.id === id);
        return { id, label: `${label || 'Bildschirm'} (${size.width} × ${size.height})` };
      }),
    };
  }

  /** Öffnet das Brett im Vollbild. Ohne Angabe nur, wenn die Wahl eindeutig ist. */
  open(displayId = this.#choice.id) {
    const display = this.#displays.find((d) => d.id === displayId);
    if (!display) return false;
    this.close();
    this.#displayId = display.id;
    this.#create({ ...display.bounds, frame: false, fullscreen: true, skipTaskbar: true });
    return true;
  }

  openAsWindow() {
    this.close();
    this.#create({ width: 960, height: 540, minWidth: 640, minHeight: 360 });
  }

  close() {
    this.#window?.destroy();
  }

  send(channel, payload) {
    this.#window?.webContents.send(channel, payload);
  }

  owns(webContents) {
    return this.#window?.webContents === webContents;
  }

  #create(placement) {
    const window = new this.#electron.BrowserWindow({ ...this.#options, ...placement, title: 'Jeopardy: Spielbrett', show: false });
    this.#window = window;
    window.once('ready-to-show', () => window.showInactive());
    window.webContents.on('render-process-gone', () => window.destroy());
    window.on('closed', () => {
      if (this.#window !== window) return;
      this.#window = null;
      this.#displayId = null;
      this.#onChange();
    });
    window.loadURL('app://src/ui/tv.html');
    this.#onChange();
  }

  // Verschwindet der Fernseher, schiebt Windows sein Fenster auf den Laptop. Dort würde es
  // die Steuerung verdecken, deshalb geht es zu.
  #displaysChanged() {
    if (this.#displayId !== null && !this.#displays.some((d) => d.id === this.#displayId)) this.close();
    this.#onChange();
  }
}
