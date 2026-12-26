import test from 'node:test';
import assert from 'node:assert/strict';
import { GameSession } from '../../src/main/session.js';
import { fullGame, open, judge, CONTINUE } from './builders.js';

const names = ['Anna', 'Ben'];
const roundtrip = (session) => GameSession.fromJSON(JSON.parse(JSON.stringify(session)));

function played() {
  const session = GameSession.start(fullGame(), names);
  [open(0, 0), judge(0, false), judge(1, true), CONTINUE, open(1, 1)].forEach((a) => session.dispatch(a));
  return session;
}

test('Rückgängig führt Schritt für Schritt bis zum Anfang', () => {
  const session = GameSession.start(fullGame(), names);
  const initial = structuredClone(session.state);
  assert.equal(session.canUndo, false);
  const states = [];
  for (const action of [open(0, 0), judge(0, false), judge(1, true), CONTINUE, open(1, 1)]) {
    states.push(session.state);
    session.dispatch(action);
  }
  while (session.canUndo) {
    session.undo();
    assert.deepEqual(session.state, states.pop());
  }
  assert.deepEqual(session.state, initial);
  session.undo();
  assert.deepEqual(session.state, initial);
});

test('eine unerlaubte Aktion ändert nichts', () => {
  const session = played();
  const before = JSON.stringify(session);
  assert.throws(() => session.dispatch(CONTINUE), { name: 'RuleError' });
  assert.equal(JSON.stringify(session), before);
});

test('ein gespeichertes Spiel geht an derselben Stelle weiter', () => {
  const session = played();
  const loaded = roundtrip(session);
  assert.deepEqual(loaded.state, session.state);
  loaded.undo();
  session.undo();
  assert.deepEqual(loaded.state, session.state);
});

test('Änderungen im Editor wirken nicht auf ein laufendes Spiel', () => {
  const game = fullGame();
  const session = GameSession.start(game, names);
  game.rounds[0].categories[0].clues[0].text = 'geändert';
  assert.equal(session.game.rounds[0].categories[0].clues[0].text, 'Aufgabe 0-0-0');
});

test('eine unlesbare Aktion verwirft nur sich und alles danach', () => {
  const data = JSON.parse(JSON.stringify(played()));
  data.actions.splice(3, 0, { type: 'QUATSCH' });
  const loaded = GameSession.fromJSON(data);
  assert.equal(loaded.state.phase, 'solution');
  assert.equal(loaded.toJSON().actions.length, 3);
});

test('ein Spielstand ohne Anfangszustand wird abgelehnt', () => {
  const data = JSON.parse(JSON.stringify(played()));
  delete data.initial;
  assert.throws(() => GameSession.fromJSON(data));
});
