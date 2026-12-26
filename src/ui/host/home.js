import { attempt, button, confirmDialog, h } from '../lib/dom.js';

const { games } = window.api;

export async function showHome(root, nav) {
  const list = h('ul', { class: 'games' });

  async function refresh() {
    const entries = await attempt(games.list) ?? [];
    list.replaceChildren(...entries.map(row));
    empty.hidden = entries.length > 0;
  }

  const thenRefresh = (work) => async () => {
    await attempt(work);
    await refresh();
  };

  const create = () => attempt(async () => nav.editor((await games.create('Neues Spiel')).id));

  async function remove({ id, title, broken }) {
    const text = broken
      ? 'Die Datei lässt sich nicht mehr lesen. Das Spiel wird vom Laptop entfernt.'
      : `„${title}“ wird mit allen Fragen, Bildern und Tönen vom Laptop entfernt. Das lässt sich nicht rückgängig machen.`;
    if (await confirmDialog('Spiel löschen?', text, 'Endgültig löschen')) await games.remove(id);
  }

  async function restart({ id, title }) {
    const text = `Der unterbrochene Spielstand von „${title}“ wird ersetzt. Die Fragen bleiben.`;
    if (await confirmDialog('Von vorn anfangen?', text, 'Neu starten')) await nav.setup(id);
  }

  function row(entry) {
    const { id, title, filled, total, broken, hasSession } = entry;
    const deleteButton = button('Löschen', thenRefresh(() => remove(entry)));
    if (broken) {
      return h('li', {},
        h('div', {}, h('h2', {}, title), h('p', {}, 'Die Datei lässt sich nicht mehr lesen.')),
        h('div', { class: 'row-actions' }, deleteButton));
    }
    return h('li', {},
      h('div', {}, h('h2', {}, title || 'Ohne Namen'), h('p', {}, `${filled} von ${total} ausgefüllt`)),
      h('div', { class: 'row-actions' },
        hasSession
          ? [button('Weiterspielen', () => nav.resume(id), { class: 'primary' }), button('Neu starten', () => restart(entry))]
          : button('Spielen', () => nav.setup(id), { class: 'primary' }),
        button('Bearbeiten', () => nav.editor(id)),
        button('Kopieren', thenRefresh(() => games.copy(id))),
        button('Exportieren', () => attempt(() => games.export(id))),
        deleteButton));
  }

  const empty = h('div', { class: 'empty', hidden: true },
    h('h2', {}, 'Noch kein Spiel angelegt'),
    h('p', {}, 'Leg ein Spiel an und trag deine Fragen ein. Oder importiere eine .jeopardy-Datei, die dir jemand geschickt hat.'));

  root.append(h('main', { class: 'home' },
    h('header', {},
      h('h1', {}, 'Deine Spiele'),
      button('Neues Spiel anlegen', create, { class: 'primary' }),
      button('Spiel importieren', thenRefresh(games.import))),
    empty,
    list));
  await refresh();
}
