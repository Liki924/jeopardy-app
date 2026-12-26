import { clearNotice, once, showNotice } from '../lib/dom.js';
import { showEditor } from './editor.js';
import { showHome } from './home.js';
import { showPlay } from './play.js';
import { showSetup } from './setup.js';

const root = document.createElement('div');
root.id = 'app';
document.body.append(root);

// Eine Ansicht darf mitgeben: mayLeave() kann das Verlassen verhindern, leave() räumt danach auf.
let current = null;

const mayLeave = async () => await current?.mayLeave?.() ?? true;

const show = once(async (open) => {
  if (!await mayLeave()) return;
  await current?.leave?.();
  current = null;
  clearNotice();
  root.replaceChildren();
  current = await open() ?? null;
});

const nav = {
  home: () => show(() => showHome(root, nav)),
  editor: (id) => show(() => showEditor(root, nav, id)),
  setup: (id) => show(() => showSetup(root, nav, id)),
  play: () => show(() => showPlay(root, nav)),
  async resume(id) {
    const { ok, message } = await window.api.play.resume(id);
    if (ok) await nav.play();
    else showNotice(message);
  },
};

window.api.onBeforeClose(mayLeave);

await nav.home();
document.body.dataset.ready = '';
