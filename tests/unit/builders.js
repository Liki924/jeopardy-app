import { createGame, clueAt } from '../../src/shared/game.js';
import { createState, reduce } from '../../src/shared/engine.js';

export const at = (round, cat, row) => ({ round, cat, row });

/** Vollständig ausgefülltes Spiel. Jede Lösung heißt eindeutig GEHEIM-<Runde>-<Kategorie>-<Zeile>. */
export function fullGame({ rounds = 2, categories = 6, finale = true, wagers = [] } = {}) {
  const game = createGame('spiel', 'Testspiel');
  game.settings = { rounds, categories, finale, wagerMode: 'manual' };
  game.rounds.forEach((r, round) => r.categories.forEach((category, cat) => {
    category.name = `Kategorie ${round}${cat}`;
    category.clues.forEach((clue, row) => {
      clue.text = `Aufgabe ${round}-${cat}-${row}`;
      clue.answer = `GEHEIM-${round}-${cat}-${row}`;
    });
  }));
  game.finale.category = 'Finalkategorie';
  Object.assign(game.finale.clue, { text: 'Finalaufgabe', answer: 'GEHEIM-FINALE' });
  for (const ref of wagers) clueAt(game, ref).wager = true;
  return game;
}

/** Führt Aktionen nacheinander aus. */
export const run = (game, state, ...actions) => actions.reduce((s, a) => reduce(game, s, a), state);

/** Zustand mit fester Reihenfolge: Spieler 0 beginnt, Gleichstände gehen an den kleineren Index. */
export function fixedState(game, names = ['Anna', 'Ben', 'Cem']) {
  return { ...createState(game, names, () => 0), chooser: 0, tieOrder: names.map((_, i) => i) };
}

export function seededRng(seed) {
  let a = seed + 1;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const open = (cat, row) => ({ type: 'OPEN', cat, row });
export const judge = (player, correct) => ({ type: 'JUDGE', player, correct });
export const stake = (amount) => ({ type: 'STAKE', amount });
export const setScore = (player, score) => ({ type: 'SET_SCORE', player, score });
export const NOBODY = { type: 'NOBODY' };
export const CONTINUE = { type: 'CONTINUE' };
export const END_ROUND = { type: 'END_ROUND' };
export const NEXT_ROUND = { type: 'NEXT_ROUND' };
