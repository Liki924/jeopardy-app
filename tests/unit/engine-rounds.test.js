import test from 'node:test';
import assert from 'node:assert/strict';
import { clueAt, visibleRefs, WAGERS_PER_ROUND } from '../../src/shared/game.js';
import { createState, reduce, RuleError, stakeLimits, canAnswer } from '../../src/shared/engine.js';
import {
  at, fullGame, run, fixedState, seededRng, open, judge, stake, setScore,
  NOBODY, CONTINUE, END_ROUND, NEXT_ROUND,
} from './builders.js';

const scores = (state) => state.players.map((p) => p.score);

test('es braucht 2 bis 6 verschiedene Namen', () => {
  const game = fullGame();
  const many = { name: 'RuleError', message: 'Es braucht 2 bis 6 Spieler.' };
  assert.throws(() => createState(game, ['A']), many);
  assert.throws(() => createState(game, [...'ABCDEFG']), many);
  assert.throws(() => createState(game, ['A', ' ']), { message: 'Jeder Spieler braucht einen Namen.' });
  assert.throws(() => createState(game, ['Anna', 'anna ']), { message: 'Jeder Name darf nur einmal vorkommen.' });
  assert.deepEqual(createState(game, [' Anna ', 'Ben']).players, [{ name: 'Anna', score: 0 }, { name: 'Ben', score: 0 }]);
});

test('ohne ein ausgefülltes Feld lässt sich nichts starten', () => {
  const game = fullGame({ rounds: 1, categories: 3 });
  visibleRefs(game, 0).forEach((ref) => { clueAt(game, ref).answer = ''; });
  assert.throws(() => createState(game, ['A', 'B']), RuleError);
});

test('eine richtige Antwort bringt den Feldwert und die nächste Wahl', () => {
  const game = fullGame();
  let state = run(game, fixedState(game), open(2, 2), judge(1, true));
  assert.deepEqual(scores(state), [0, 300, 0]);
  assert.equal(state.chooser, 1);
  assert.equal(state.phase, 'solution');
  state = run(game, state, CONTINUE);
  assert.equal(state.phase, 'board');
  assert.equal(state.current, null);
  assert.throws(() => run(game, state, open(2, 2)), RuleError);
});

test('in Runde 2 gelten doppelte Werte', () => {
  const game = fullGame();
  const state = run(game, fixedState(game), END_ROUND, NEXT_ROUND, open(0, 4), judge(0, true));
  assert.deepEqual(scores(state), [1000, 0, 0]);
});

test('nach einer falschen Antwort dürfen die anderen weiter', () => {
  const game = fullGame();
  let state = run(game, fixedState(game), open(0, 2), judge(1, false));
  assert.deepEqual(scores(state), [0, -300, 0]);
  assert.equal(state.phase, 'clue');
  assert.deepEqual(canAnswer(state), [0, 2]);
  assert.throws(() => run(game, state, judge(1, true)), RuleError);
  state = run(game, state, judge(0, false), judge(2, false));
  assert.equal(state.phase, 'solution');
  assert.deepEqual(scores(state), [-300, -300, -300]);
  assert.equal(state.chooser, 0);
});

test('wusste es keiner, ändern sich keine weiteren Punkte', () => {
  const game = fullGame();
  const state = run(game, fixedState(game), open(0, 0), judge(1, false), NOBODY);
  assert.equal(state.phase, 'solution');
  assert.deepEqual(scores(state), [0, -100, 0]);
  assert.equal(state.chooser, 0);
});

test('ein Doppelklick auf Richtig zählt nur einmal', () => {
  const game = fullGame();
  const state = run(game, fixedState(game), open(0, 0), judge(1, true));
  assert.throws(() => reduce(game, state, judge(1, true)), RuleError);
  assert.deepEqual(scores(state), [0, 100, 0]);
});

test('reduce verändert den alten Zustand nicht', () => {
  const game = fullGame();
  const state = run(game, fixedState(game), open(0, 0));
  const copy = structuredClone(state);
  reduce(game, state, judge(1, false));
  assert.deepEqual(state, copy);
});

test('das Einsatz-Feld spielt allein, wer gewählt hat', () => {
  const game = fullGame({ wagers: [at(0, 0, 0)] });
  let state = run(game, fixedState(game), open(0, 0));
  assert.equal(state.phase, 'wagerIntro');
  assert.equal(state.current.player, 0);
  assert.throws(() => run(game, state, judge(0, true)), RuleError);
  state = run(game, state, stake(400));
  assert.equal(state.phase, 'clue');
  assert.deepEqual(canAnswer(state), [0]);
  assert.throws(() => run(game, state, judge(1, true)), RuleError);
  const right = run(game, state, judge(0, true));
  assert.deepEqual(scores(right), [400, 0, 0]);
  const wrong = run(game, state, judge(0, false));
  assert.deepEqual(scores(wrong), [-400, 0, 0]);
  assert.equal(wrong.phase, 'solution');
  assert.equal(wrong.chooser, 0);
  assert.throws(() => run(game, state, NOBODY), RuleError);
});

test('Grenzen für den Einsatz', () => {
  const game = fullGame({ wagers: [at(0, 0, 0), at(1, 0, 0)] });
  const base = fixedState(game);
  const limit = (score, ...before) => stakeLimits(run(game, base, setScore(0, score), ...before, open(0, 0)));
  assert.deepEqual(limit(300), { min: 0, max: 500 });
  assert.deepEqual(limit(1400), { min: 0, max: 1400 });
  assert.deepEqual(limit(-200, END_ROUND, NEXT_ROUND), { min: 0, max: 1000 });
  const intro = run(game, base, open(0, 0));
  for (const bad of [501, -1, 2.5, NaN, '100', undefined]) {
    assert.throws(() => run(game, intro, stake(bad)), RuleError);
  }
  assert.equal(run(game, intro, stake(0)).phase, 'clue');
});

test('SET_CHOOSER beim Einsatz ändert, wer spielt', () => {
  const game = fullGame({ wagers: [at(0, 0, 0)] });
  const state = run(game, fixedState(game), open(0, 0), { type: 'SET_CHOOSER', player: 2 });
  assert.equal(state.current.player, 2);
  assert.equal(state.chooser, 2);
  assert.throws(() => run(game, state, { type: 'SET_CHOOSER', player: 3 }), RuleError);
});

test('zufällige Einsatz-Felder liegen richtig', () => {
  const game = fullGame({ categories: 4 });
  game.settings.wagerMode = 'random';
  clueAt(game, at(0, 1, 3)).answer = '';
  const seen = new Set();
  for (let seed = 0; seed < 200; seed++) {
    const { wagers } = createState(game, ['A', 'B'], seededRng(seed));
    for (const round of [0, 1]) {
      const mine = wagers.filter((w) => w.round === round);
      assert.equal(mine.length, WAGERS_PER_ROUND[round]);
      assert.equal(new Set(mine.map((w) => w.cat)).size, mine.length);
      assert.ok(mine.every((w) => w.cat < 4));
    }
    assert.ok(!wagers.some((w) => w.round === 0 && w.cat === 1 && w.row === 3));
    seen.add(JSON.stringify(wagers));
  }
  assert.ok(seen.size > 100);
});

test('bei nur einer geeigneten Kategorie gibt es in Runde 2 nur ein Einsatz-Feld', () => {
  const game = fullGame({ categories: 3 });
  game.settings.wagerMode = 'random';
  visibleRefs(game, 1).filter((r) => r.cat > 0).forEach((ref) => { clueAt(game, ref).text = ''; });
  const { wagers } = createState(game, ['A', 'B'], seededRng(1));
  assert.equal(wagers.filter((w) => w.round === 1).length, 1);
});

test('unausgefüllte und ausgeblendete Einsatz-Felder entfallen', () => {
  const game = fullGame({ categories: 3, wagers: [at(0, 0, 0), at(1, 5, 0), at(1, 1, 1)] });
  clueAt(game, at(0, 0, 0)).answer = '';
  assert.deepEqual(fixedState(game).wagers, [at(1, 1, 1)]);
});

test('leere Felder sind schon weg, eine leere Runde wird übersprungen', () => {
  const game = fullGame({ categories: 3 });
  clueAt(game, at(0, 0, 0)).answer = '';
  let state = fixedState(game);
  assert.equal(state.used[0][0][0], true);
  assert.throws(() => run(game, state, open(0, 0)), RuleError);
  visibleRefs(game, 0).forEach((ref) => { clueAt(game, ref).answer = ''; });
  state = fixedState(game);
  assert.equal(state.round, 1);
  assert.equal(state.phase, 'board');
});

test('eine leere zweite Runde wird übersprungen', () => {
  const game = fullGame({ categories: 3, finale: false });
  visibleRefs(game, 1).forEach((ref) => { clueAt(game, ref).answer = ''; });
  assert.equal(run(game, fixedState(game), END_ROUND, NEXT_ROUND).phase, 'ranking');
});

test('ausgeblendete Kategorien lassen sich nicht öffnen', () => {
  const game = fullGame({ categories: 3 });
  assert.throws(() => run(game, fixedState(game), open(3, 0)), RuleError);
  assert.throws(() => run(game, fixedState(game), open(0, 5)), RuleError);
});

test('nach dem letzten Feld endet die Runde von selbst', () => {
  const game = fullGame({ rounds: 1, categories: 3, finale: false });
  let state = fixedState(game);
  for (const { cat, row } of visibleRefs(game, 0)) {
    assert.equal(state.phase, 'board');
    state = run(game, state, open(cat, row), NOBODY, CONTINUE);
  }
  assert.equal(state.phase, 'roundEnd');
});

test('vorzeitig enden kann eine Runde nur vom Brett aus', () => {
  const game = fullGame();
  assert.equal(run(game, fixedState(game), END_ROUND).phase, 'roundEnd');
  assert.throws(() => run(game, fixedState(game), open(0, 0), END_ROUND), RuleError);
  assert.throws(() => run(game, fixedState(game), NEXT_ROUND), RuleError);
});

test('Runde 2 beginnt, wer die wenigsten Punkte hat', () => {
  const game = fullGame();
  const base = fixedState(game);
  const next = run(game, base, setScore(0, 500), setScore(1, 100), setScore(2, 300), END_ROUND, NEXT_ROUND);
  assert.equal(next.round, 1);
  assert.equal(next.phase, 'board');
  assert.equal(next.chooser, 1);
  const tie = run(game, { ...base, tieOrder: [2, 1, 0] }, setScore(0, 500), END_ROUND, NEXT_ROUND);
  assert.equal(tie.chooser, 2);
});

test('Punkte lassen sich jederzeit auf eine ganze Zahl setzen', () => {
  const game = fullGame();
  const state = run(game, fixedState(game), open(0, 0), setScore(1, -750));
  assert.deepEqual(scores(state), [0, -750, 0]);
  assert.equal(state.phase, 'clue');
  for (const bad of [1.5, NaN, '5', Infinity]) assert.throws(() => run(game, state, setScore(0, bad)), RuleError);
  assert.throws(() => run(game, state, setScore(9, 1)), RuleError);
});

test('unbekannte Aktionen werden abgelehnt', () => {
  const game = fullGame();
  assert.throws(() => reduce(game, fixedState(game), { type: 'QUATSCH' }), RuleError);
  assert.throws(() => reduce(game, fixedState(game), null), RuleError);
});
