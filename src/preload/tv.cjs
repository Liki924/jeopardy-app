const { contextBridge, ipcRenderer } = require('electron');

let last = null;
let listener = null;
ipcRenderer.on('view', (_event, view) => {
  last = view;
  listener?.(view);
});

contextBridge.exposeInMainWorld('tv', {
  onView: (callback) => {
    listener = callback;
    if (last) callback(last);
  },
});

ipcRenderer.send('tv-ready');
