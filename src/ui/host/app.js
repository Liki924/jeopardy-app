import { clearNotice } from '../lib/dom.js';
import { showEditor } from './editor.js';
import { showHome } from './home.js';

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
};

window.api.onBeforeClose(() => current?.flush?.());

await nav.home();
document.body.dataset.ready = '';
