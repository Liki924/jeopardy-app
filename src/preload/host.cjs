const { contextBridge, ipcRenderer } = require('electron');

const call = (name, ...args) => ipcRenderer.invoke('call', name, ...args);

async function value(name, ...args) {
  const answer = await call(name, ...args);
  if (!answer.ok) throw new Error(answer.message);
  return answer.value;
}

async function report(name, ...args) {
  const { ok, message } = await call(name, ...args);
  return ok ? { ok } : { ok, message };
}

// Hält den letzten Stand fest, damit eine Ansicht ihn auch bekommt, wenn sie erst später zuhört.
function channel(name) {
  let last = null;
  let listener = null;
  ipcRenderer.on(name, (_event, payload) => {
    last = payload;
    listener?.(payload);
  });
  return (callback) => {
    listener = callback;
    if (callback && last) callback(last);
  };
}

let beforeClose = null;
ipcRenderer.on('before-close', async () => {
  // Die Oberfläche lebt und fragt vielleicht noch nach. Bis zur Antwort wartet das Programm.
  ipcRenderer.send('close-pending');
  const mayClose = await Promise.resolve(beforeClose?.()).then((answer) => answer !== false, () => true);
  ipcRenderer.send('close-answer', mayClose);
});

contextBridge.exposeInMainWorld('api', {
  games: {
    list: () => value('games.list'),
    create: (title) => value('games.create', title),
    load: (id) => value('games.load', id),
    save: (game) => value('games.save', game),
    copy: (id) => value('games.copy', id),
    remove: (id) => value('games.remove', id),
    clean: (id) => value('games.clean', id),
    export: (id) => value('games.export', id),
    import: () => value('games.import'),
  },
  media: { pick: (id, kind) => value('media.pick', id, kind) },
  play: {
    start: (id, names, replace) => report('play.start', id, names, replace),
    resume: (id) => report('play.resume', id),
    dispatch: (action) => report('play.dispatch', action),
    save: () => report('play.save'),
    undo: () => report('play.undo'),
    leave: () => report('play.leave'),
  },
  tv: {
    open: (displayId) => report('tv.open', displayId),
    openAsWindow: () => report('tv.openAsWindow'),
    close: () => report('tv.close'),
  },
  onPlay: channel('play'),
  onDisplays: channel('displays'),
  onBeforeClose: (callback) => { beforeClose = callback; },
});

ipcRenderer.send('host-ready');
