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

const headline = (text, size = 0.16) => fitted(text, 'tv-headline', size);
const line = (text) => fitted(text, 'tv-line', 0.06);

const phases = {
  board: ({ categories }) => h('div', { class: 'tv-board' }, categories.map(({ name, cells }) =>
    h('div', { class: 'tv-column' },
      fitted(name, 'tv-tile tv-board-category', 0.05),
      cells.map(({ value, open }) => h('div', { class: 'tv-tile' }, open ? h('strong', {}, formatPoints(value)) : null))))),
  wagerIntro: (view) => [headline('Einsatz-Feld', 0.2), line(view.category), line(`${view.playerName} spielt allein und setzt`)],
  clue: (view) => [heading(view.category, view.value), task(view)],
  solution: (view) => [heading(view.category, view.value), task(view), fitted(view.answer, 'tv-answer', 0.1)],
  roundEnd: (view) => headline(`Runde ${view.round + 1} ist vorbei`),
  finaleCategory: (view) => [line('Finale'), headline(view.category), line(`Es spielen: ${view.finalists.join(', ')}`)],
  finaleClue: (view) => [heading(view.category), task(view)],
  finaleReveal: (view) => [
    heading(view.category),
    task(view),
    h('ul', { class: 'tv-results' },
      view.results.map(({ name, amount, correct }) => h('li', {},
        fitted(name, 'tv-name', 0.036),
        h('strong', { class: correct ? null : 'negative' }, `${correct ? '+' : '−'}${formatPoints(amount)}`))),
      h('li', { class: 'next' }, fitted(view.playerName, 'tv-name', 0.036), h('strong', {}, '?'))),
  ],
  ranking: (view) => [
    h('ol', { class: 'tv-ranking' }, view.ranking.map(({ name, score, place }) =>
      h('li', { class: place === 1 ? 'winner' : null },
        h('strong', {}, `${place}.`),
        fitted(name, 'tv-rank-name', 0.1),
        h('strong', { class: score < 0 ? 'negative' : null }, formatPoints(score))))),
    view.answer ? h('div', { class: 'tv-final-answer' }, h('p', {}, 'Lösung im Finale'), fitted(view.answer, 'tv-answer', 0.07)) : null,
  ],
};

const podium = ({ name, score, chooser }) => h('li', { class: chooser ? 'chooser' : null },
  fitted(name, 'tv-name', 0.036),
  h('strong', { class: score < 0 ? 'negative' : null }, formatPoints(score)));

const FONTS = ['400 20px Anton', "400 20px 'Young Serif'", '600 20px Archivo'];

/** Erst mit den richtigen Schriften stimmt die berechnete Größe. */
export const fontsReady = Promise.all(FONTS.map((font) => document.fonts.load(font, 'aß'))).catch(() => {});
document.fonts.addEventListener('loadingdone', () => document.querySelectorAll('.tv-screen').forEach(fitAll));

const refitters = new WeakMap();

function keepFitted(root) {
  if (refitters.has(root)) return;
  const observer = new ResizeObserver(() => fitAll(root));
  observer.observe(root);
  refitters.set(root, observer);
}

// Wie in der Sendung springt das gewählte Feld aus dem Brett heraus und füllt den Bildschirm.
function zoomFrom(rect, root) {
  if (!rect || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const stage = root.querySelector('.tv-stage');
  const full = stage.getBoundingClientRect();
  stage.animate([
    {
      transformOrigin: '0 0',
      transform: `translate(${rect.left - full.left}px, ${rect.top - full.top}px) scale(${rect.width / full.width}, ${rect.height / full.height})`,
    },
    { transformOrigin: '0 0', transform: 'none' },
  ], { duration: 420, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' });
}

const openedTile = (root, { cell }) =>
  cell && root.querySelectorAll('.tv-column')[cell.cat]?.children[cell.row + 1]?.getBoundingClientRect();

/** Zeichnet das Fernsehbild. Dieselbe Funktion füllt auch die Vorschau im Editor. */
export function renderTv(root, view) {
  const tile = openedTile(root, view);
  root.className = `tv-screen phase-${view.phase}`;
  root.replaceChildren(
    h('main', { class: 'tv-stage' }, phases[view.phase](view)),
    view.players.length && view.phase !== 'ranking' ? h('ol', { class: 'tv-players' }, view.players.map(podium)) : '',
  );
  fitAll(root);
  keepFitted(root);
  zoomFrom(tile, root);
}
