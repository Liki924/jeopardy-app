import { isPlayable, missing } from '../../shared/game.js';
import { attempt, button, confirmDialog, h, once, showNotice } from '../lib/dom.js';

const MIN_PLAYERS = 2;
const MAX_PLAYERS = 6;

export async function showSetup(root, nav, gameId) {
  const game = await attempt(() => window.api.games.load(gameId));
  if (!game) {
    root.append(h('main', { class: 'home' }, button('Alle Spiele', nav.home)));
    return;
  }
  const interrupted = (await attempt(window.api.games.list) ?? []).some((g) => g.id === gameId && g.hasSession);
  const playable = isPlayable(game);
  const gaps = missing(game);
  const names = Array(MIN_PLAYERS).fill('');
  const players = h('ol', { class: 'player-fields' });
  const add = button('Spieler hinzufügen', () => {
    names.push('');
    drawPlayers();
    players.lastElementChild.querySelector('input').focus();
  });

  function drawPlayers() {
    players.replaceChildren(...names.map((name, i) => h('li', {},
      h('input', {
        type: 'text',
        maxlength: 20,
        value: name,
        'aria-label': `Spieler ${i + 1}`,
        placeholder: `Spieler oder Team ${i + 1}`,
        oninput: (event) => { names[i] = event.target.value; },
      }),
      names.length > MIN_PLAYERS
        ? button('Entfernen', () => { names.splice(i, 1); drawPlayers(); }, { 'aria-label': `Spieler ${i + 1} entfernen` })
        : null)));
    add.disabled = names.length === MAX_PLAYERS;
  }

  const start = once(async () => {
    if (interrupted && !await confirmDialog('Von vorn anfangen?',
      'Der unterbrochene Spielstand wird ersetzt. Deine Fragen bleiben.', 'Von vorn anfangen')) return;
    const { ok, message } = await window.api.play.start(gameId, names, interrupted);
    if (ok) await nav.play();
    else showNotice(message);
  });

  const gapList = gaps.length ? h('section', { class: 'gaps' },
    h('h2', {}, `Das fehlt noch (${gaps.length})`),
    h('p', {}, playable
      ? 'Du kannst trotzdem spielen. Unvollständige Felder sind dann auf dem Brett schon weg.'
      : 'Fülle zuerst mindestens ein Feld mit Aufgabe und Lösung aus.'),
    h('ul', {}, gaps.map((gap) => h('li', {}, gap))),
    button('Spiel bearbeiten', () => nav.editor(gameId))) : null;

  root.append(h('main', { class: 'setup' },
    h('header', {}, button('Alle Spiele', nav.home), h('h1', {}, game.title || 'Ohne Namen')),
    h('form', { onsubmit: (event) => { event.preventDefault(); start(); } },
      interrupted ? h('div', { class: 'interrupted' },
        h('p', {}, 'Dieses Spiel ist noch nicht zu Ende.'),
        button('Weiterspielen', () => nav.resume(gameId), { class: 'primary' })) : null,
      h('h2', {}, 'Wer spielt mit?'),
      players,
      add,
      h('button', { type: 'submit', class: 'primary', disabled: !playable }, 'Spiel starten')),
    gapList ?? ''));
  drawPlayers();
  players.querySelector('input').focus();
}
