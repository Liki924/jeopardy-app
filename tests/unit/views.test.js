import test from 'node:test';
import assert from 'node:assert/strict';
import { clueAt, visibleRefs } from '../../src/shared/game.js';
import { reduce } from '../../src/shared/engine.js';
import { tvView, hostView } from '../../src/shared/views.js';
import {
  at, fullGame, run, fixedState, open, judge, stake, setScore, CONTINUE, END_ROUND, NEXT_ROUND,
} from './builders.js';

const SHOW = { type: 'SHOW_FINALE_CLUE' };
const REVEAL = { type: 'START_REVEAL' };

test('der Fernseher bekommt eine Lösung nie vor der Freigabe', () => {
  const game = fullGame({ wagers: [at(0, 1, 1), at(1, 0, 0), at(1, 2, 3)] });
  let state = fixedState(game);
  const seen = new Set();
  const check = () => {
    seen.add(state.phase);
    const text = JSON.stringify(tvView(game, state));
    const secrets = text.match(/GEHEIM-[\w-]+/g) ?? [];
    if (state.phase === 'solution') {
      const { cat, row } = state.current;
      assert.deepEqual(secrets, [`GEHEIM-${state.round}-${cat}-${row}`]);
    } else if (state.phase === 'ranking') {
      assert.deepEqual(secrets, ['GEHEIM-FINALE']);
    } else {
      assert.deepEqual(secrets, [], `Lösung sichtbar in ${state.phase}`);
    }
    assert.ok(!text.includes('wagers'));
  };
  const go = (action) => { state = reduce(game, state, action); check(); };

  check();
  for (const round of [0, 1]) {
    for (const { cat, row } of visibleRefs(game, round)) {
      go(open(cat, row));
      if (state.phase === 'wagerIntro') {
        go(stake(100));
        go(judge(state.current.player, true));
      } else {
        go(judge(1, false));
        go(judge(0, true));
      }
      go(CONTINUE);
    }
    go(NEXT_ROUND);
  }
  [SHOW, REVEAL].forEach(go);
  while (state.phase === 'finaleReveal') go({ type: 'FINALE_JUDGE', amount: 1, correct: true });
  assert.deepEqual([...seen].sort(), ['board', 'clue', 'finaleCategory', 'finaleClue', 'finaleReveal',
    'ranking', 'roundEnd', 'solution', 'wagerIntro']);
});

test('auf dem Brett sieht ein Einsatz-Feld aus wie jedes andere', () => {
  const withWager = fullGame({ wagers: [at(0, 1, 1)] });
  const without = fullGame();
  assert.deepEqual(tvView(withWager, fixedState(withWager)), tvView(without, fixedState(without)));
});

test('das Brett zeigt sichtbare Kategorien, Werte und gespielte Felder', () => {
  const game = fullGame({ categories: 3 });
  game.rounds[0].categories[2].name = ' ';
  const view = tvView(game, run(game, fixedState(game), open(0, 1), judge(1, true), CONTINUE));
  assert.equal(view.phase, 'board');
  assert.deepEqual(view.categories.map((c) => c.name), ['Kategorie 00', 'Kategorie 01', 'Kategorie 3']);
  assert.deepEqual(view.categories[0].cells.map((c) => c.value), [100, 200, 300, 400, 500]);
  assert.deepEqual(view.categories[0].cells.map((c) => c.open), [true, false, true, true, true]);
  assert.deepEqual(view.players, [
    { name: 'Anna', score: 0, chooser: false },
    { name: 'Ben', score: 200, chooser: true },
    { name: 'Cem', score: 0, chooser: false },
  ]);
});

test('eine Aufgabe mit Bild und Ton', () => {
  const game = fullGame();
  Object.assign(clueAt(game, at(0, 0, 2)), { image: 'b.png', audio: 't.mp3' });
  const state = run(game, fixedState(game), open(0, 2));
  const tv = tvView(game, state);
  assert.equal(tv.category, 'Kategorie 00');
  assert.equal(tv.value, 300);
  assert.deepEqual(tv.cell, { cat: 0, row: 2 });
  assert.equal(tv.text, 'Aufgabe 0-0-2');
  assert.equal(tv.image, 'app://media/spiel/b.png');
  assert.equal(tv.hasAudio, true);
  assert.equal(tv.answer, null);
  const host = hostView(game, state);
  assert.equal(host.answer, 'GEHEIM-0-0-2');
  assert.equal(host.audio, 'app://media/spiel/t.mp3');
  assert.deepEqual(host.canAnswer, [0, 1, 2]);
});

test('ein Einsatz-Feld nennt auf dem Fernseher nur Kategorie und Spieler', () => {
  const game = fullGame({ wagers: [at(0, 0, 0)] });
  const state = run(game, fixedState(game), open(0, 0));
  const tv = tvView(game, state);
  assert.equal(tv.category, 'Kategorie 00');
  assert.equal(tv.playerName, 'Anna');
  assert.ok(!JSON.stringify(tv).includes('Aufgabe'));
  assert.deepEqual(hostView(game, state).stakeLimits, { min: 0, max: 500 });
  assert.equal(tvView(game, run(game, state, stake(250))).value, 250);
});

test('der Host sieht die Einsatz-Felder der laufenden Runde', () => {
  const game = fullGame({ wagers: [at(0, 1, 1), at(1, 0, 0)] });
  assert.deepEqual(hostView(game, fixedState(game)).wagers, [at(0, 1, 1)]);
});

test('am Rundenende weiß der Host, was als Nächstes kommt', () => {
  const game = fullGame();
  let state = run(game, fixedState(game), END_ROUND);
  assert.equal(hostView(game, state).next, 'round');
  state = run(game, state, NEXT_ROUND, END_ROUND);
  assert.equal(hostView(game, state).next, 'ranking');
  assert.equal(hostView(game, run(game, state, setScore(0, 100))).next, 'finale');
});

test('Finale: Teilnehmer, Musik und Auflösung', () => {
  const game = fullGame();
  game.finale.music = 'm.mp3';
  let state = run(game, fixedState(game), setScore(0, 300), setScore(2, 100), END_ROUND, NEXT_ROUND, END_ROUND, NEXT_ROUND);
  assert.deepEqual(tvView(game, state).finalists, ['Cem', 'Anna']);
  assert.ok(!JSON.stringify(tvView(game, state)).includes('Finalaufgabe'));
  assert.ok(tvView(game, state).players.every((p) => !p.chooser), 'im Finale wählt niemand');
  state = run(game, state, SHOW);
  assert.equal(tvView(game, state).text, 'Finalaufgabe');
  assert.equal(hostView(game, state).music, 'app://media/spiel/m.mp3');
  state = run(game, state, REVEAL);
  assert.equal(hostView(game, state).finalePlayer, 2);
  assert.equal(tvView(game, state).playerName, 'Cem');
  state = run(game, state, { type: 'FINALE_JUDGE', amount: 100, correct: false });
  assert.deepEqual(tvView(game, state).results, [{ name: 'Cem', amount: 100, correct: false }]);
  state = run(game, state, { type: 'FINALE_JUDGE', amount: 0, correct: true });
  const end = tvView(game, state);
  assert.equal(end.ranking[0].name, 'Anna');
  assert.equal(end.answer, 'GEHEIM-FINALE');
});

test('ohne Finale zeigt die Rangliste keine Lösung', () => {
  const game = fullGame({ rounds: 1, finale: false });
  const view = tvView(game, run(game, fixedState(game), END_ROUND, NEXT_ROUND));
  assert.equal(view.phase, 'ranking');
  assert.equal(view.answer, null);
});
