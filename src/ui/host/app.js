import { clearNotice, showNotice } from '../lib/dom.js';
import { showEditor } from './editor.js';
import { showHome } from './home.js';
import { showPlay } from './play.js';
import { showSetup } from './setup.js';

const root = document.createElement('div');
root.id = 'app';
document.body.append(root);

// Eine Ansicht darf leave() mitgeben. Das läuft, bevor die nächste erscheint.
let current = null;

async function show(view, ...args) {
  await current?.leave?.();
  current = null;
  clearNotice();
  root.replaceChildren();
  current = await view(root, nav, ...args) ?? null;
}

const nav = {
  home: () => show(showHome),
  editor: (id) => show(showEditor, id),
  setup: (id) => show(showSetup, id),
  play: () => show(showPlay),
  async resume(id) {
    const { ok, message } = await window.api.play.resume(id);
    if (ok) await nav.play();
    else showNotice(message);
  },
};

window.api.onBeforeClose(() => current?.flush?.());

await nav.home();
document.body.dataset.ready = '';
