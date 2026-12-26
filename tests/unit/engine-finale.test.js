import test from 'node:test';
import assert from 'node:assert/strict';
import { ranking, RuleError, stakeLimits } from '../../src/shared/engine.js';
import { fullGame, run, fixedState, setScore, END_ROUND, NEXT_ROUND } from './builders.js';

const SHOW = { type: 'SHOW_FINALE_CLUE' };
const REVEAL = { type: 'START_REVEAL' };
const finaleJudge = (amount, correct) => ({ type: 'FINALE_JUDGE', amount, correct });
const names = ['Anna', 'Ben', 'Cem', 'Dana'];

function beforeFinale(game, scores) {
  const state = scores.reduce((s, score, i) => run(game, s, setScore(i, score)), fixedState(game, names));
  return run(game, state, END_ROUND, NEXT_ROUND, END_ROUND);
}

test('nach der letzten Runde kommt das Finale, wenn jemand Punkte hat', () => {
  const game = fullGame();
  assert.equal(run(game, beforeFinale(game, [500, -100, 0, 200]), NEXT_ROUND).phase, 'finaleCategory');
  assert.equal(run(game, beforeFinale(game, [0, -100, 0, -5]), NEXT_ROUND).phase, 'ranking');
});

test('ein unvollständiges Finale entfällt', () => {
  const game = fullGame();
  game.finale.clue.answer = '';
  assert.equal(run(game, beforeFinale(game, [500, 1, 1, 1]), NEXT_ROUND).phase, 'ranking');
});

test('aufgelöst wird vom niedrigsten zum höchsten Stand, ohne Spieler ohne Punkte', () => {
  const game = fullGame();
  const state = run(game, beforeFinale(game, [500, -100, 0, 200]), NEXT_ROUND);
  assert.deepEqual(state.finale.order, [3, 0]);
});

test('Punkte ändern lässt nur vor der Aufgabe noch jemanden ins Finale', () => {
  const game = fullGame();
  let state = run(game, beforeFinale(game, [500, -100, 0, 200]), NEXT_ROUND, setScore(1, 50));
  assert.deepEqual(state.finale.order, [1, 3, 0]);
  state = run(game, state, SHOW, setScore(2, 10));
  assert.deepEqual(state.finale.order, [1, 3, 0]);
});

test('hat vor der Aufgabe niemand mehr Punkte, folgt die Rangliste', () => {
  const game = fullGame();
  const state = run(game, beforeFinale(game, [500, 0, 0, 0]), NEXT_ROUND, setScore(0, 0), SHOW);
  assert.equal(state.phase, 'ranking');
});

test('das Finale rechnet die Einsätze ab', () => {
  const game = fullGame();
  let state = run(game, beforeFinale(game, [500, -100, 0, 200]), NEXT_ROUND, SHOW);
  assert.equal(state.phase, 'finaleClue');
  assert.throws(() => run(game, state, finaleJudge(10, true)), RuleError);
  state = run(game, state, REVEAL);
  assert.deepEqual(stakeLimits(state), { min: 0, max: 200 });
  assert.throws(() => run(game, state, finaleJudge(201, true)), RuleError);
  state = run(game, state, finaleJudge(200, true));
  assert.equal(state.phase, 'finaleReveal');
  assert.deepEqual(stakeLimits(state), { min: 0, max: 500 });
  state = run(game, state, finaleJudge(150, false));
  assert.equal(state.phase, 'ranking');
  assert.deepEqual(state.players.map((p) => p.score), [350, -100, 0, 400]);
  assert.deepEqual(state.finale.results, [
    { player: 3, amount: 200, correct: true },
    { player: 0, amount: 150, correct: false },
  ]);
  assert.throws(() => run(game, state, finaleJudge(0, true)), RuleError);
});

test('Gleichstand teilt sich den Platz', () => {
  const game = fullGame();
  const state = beforeFinale(game, [700, 100, 700, -50]);
  assert.deepEqual(ranking(state), [
    { name: 'Anna', score: 700, place: 1 },
    { name: 'Cem', score: 700, place: 1 },
    { name: 'Ben', score: 100, place: 3 },
    { name: 'Dana', score: -50, place: 4 },
  ]);
});
