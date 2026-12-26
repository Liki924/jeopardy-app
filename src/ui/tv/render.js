import { formatPoints, h } from '../lib/dom.js';
import { fitAll } from '../lib/fit.js';

/** Ein Kasten, dessen Text so groß wird, wie er hineinpasst. size ist die Obergrenze als Anteil der Bildhöhe. */
const fitted = (text, className, size) =>
  h('div', { class: className, 'data-fit': size }, h('span', { class: 'fitted' }, text));

const heading = (category, value) => h('header', { class: 'tv-heading' },
  fitted(category, 'tv-category', 0.055),
  value === undefined ? null : h('strong', {}, formatPoints(value)));

function task({ text, image, hasAudio }) {
  const showNote = hasAudio && !text.trim() && !image;
  return h('div', { class: `tv-task${text.trim() && image ? ' tv-split' : ''}` },
    image ? h('img', { src: image, alt: '' }) : null,
    text.trim() ? fitted(text, 'tv-text', 0.105) : null,
    showNote ? h('div', { class: 'tv-note', role: 'img', 'aria-label': 'Aufgabe zum Hören' }, '♪') : null);
}

const phases = {
  clue: (view) => [heading(view.category, view.value), task(view)],
  solution: (view) => [
    heading(view.category, view.value),
    task(view),
    fitted(view.answer, 'tv-answer', 0.1),
  ],
};

const podium = ({ name, score, chooser }) => h('li', { class: chooser ? 'chooser' : null },
  fitted(name, 'tv-name', 0.036),
  h('strong', { class: score < 0 ? 'negative' : null }, formatPoints(score)));

const refitters = new WeakMap();

function keepFitted(root) {
  if (refitters.has(root)) return;
  const observer = new ResizeObserver(() => fitAll(root));
  observer.observe(root);
  refitters.set(root, observer);
  document.fonts.ready.then(() => fitAll(root));
}

/** Zeichnet das Fernsehbild. Dieselbe Funktion füllt auch die Vorschau im Editor. */
export function renderTv(root, view) {
  root.className = `tv-screen phase-${view.phase}`;
  root.replaceChildren(
    h('main', { class: 'tv-stage' }, phases[view.phase](view)),
    view.players.length ? h('ol', { class: 'tv-players' }, view.players.map(podium)) : '',
  );
  fitAll(root);
  keepFitted(root);
}
