import test from 'node:test';
import assert from 'node:assert/strict';
import {
  VALUES, WAGERS_PER_ROUND, createGame, clueAt, isFilled, progress, missing,
  isPlayable, finaleReady, toggleWager, mediaNames, normalizeGame,
} from '../../src/shared/game.js';

const fill = (game, round, cat, row, extra = {}) =>
  Object.assign(clueAt(game, { round, cat, row }), { text: 'Aufgabe', answer: 'Lösung' }, extra);

test('ein neues Spiel hat 61 leere Aufgaben', () => {
  const game = createGame('a', 'T');
  assert.deepEqual(progress(game), { filled: 0, total: 61 });
  assert.deepEqual(VALUES, [[100, 200, 300, 400, 500], [200, 400, 600, 800, 1000]]);
  assert.deepEqual(WAGERS_PER_ROUND, [1, 2]);
  assert.equal(game.settings.wagerMode, 'random');
});

test('ein kleines Spiel hat nur 20 Aufgaben', () => {
  const game = createGame('a', 'T');
  game.settings = { ...game.settings, rounds: 1, categories: 4, finale: false };
  assert.equal(progress(game).total, 20);
});

test('ausgefüllt heißt Lösung und mindestens Text, Bild oder Ton', () => {
  const clue = { text: '', answer: '', image: null, audio: null, wager: false };
  assert.equal(isFilled({ ...clue, answer: 'L' }), false);
  assert.equal(isFilled({ ...clue, text: 'T' }), false);
  assert.equal(isFilled({ ...clue, answer: 'L', audio: 'x.mp3' }), true);
  assert.equal(isFilled({ ...clue, answer: 'L', image: 'x.png' }), true);
  assert.equal(isFilled({ ...clue, answer: '  ', text: 'T' }), false);
  assert.equal(isFilled({ ...clue, answer: 'L', text: ' \n ' }), false);
});

test('Verkleinern blendet Einträge aus, ohne sie zu löschen', () => {
  const game = createGame('a', 'T');
  fill(game, 0, 4, 0);
  assert.equal(progress(game).filled, 1);
  game.settings.categories = 3;
  assert.equal(progress(game).filled, 0);
  assert.equal(isPlayable(game), false);
  game.settings.categories = 6;
  assert.equal(progress(game).filled, 1);
  assert.equal(isPlayable(game), true);
});

test('missing nennt jede Lücke mit ihrem Platz', () => {
  const game = createGame('a', 'T');
  game.settings.wagerMode = 'manual';
  game.rounds[0].categories[0].name = 'MUSIK';
  fill(game, 0, 0, 2, { answer: '' });
  fill(game, 0, 0, 3, { text: '' });
  const list = missing(game);
  assert.ok(list.includes('Runde 1, MUSIK 300: Lösung fehlt'));
  assert.ok(list.includes('Runde 1, MUSIK 400: Aufgabe fehlt'));
  assert.ok(list.includes('Runde 1, MUSIK 100: noch leer'));
  assert.ok(list.includes('Runde 1: Kategorie 3 hat keinen Namen'));
  assert.ok(list.includes('Runde 2: 0 von 2 Einsatz-Feldern festgelegt'));
  assert.ok(list.includes('Finale: Kategorie fehlt'));
  assert.ok(list.includes('Finale: noch leer'));
});

test('ein vollständiges Spiel hat keine Lücken', () => {
  const game = createGame('a', 'T');
  game.settings = { rounds: 1, categories: 3, finale: true, wagerMode: 'random' };
  for (let cat = 0; cat < 3; cat++) {
    game.rounds[0].categories[cat].name = `K${cat}`;
    for (let row = 0; row < 5; row++) fill(game, 0, cat, row);
  }
  game.finale.category = 'F';
  Object.assign(game.finale.clue, { text: 'T', answer: 'L' });
  assert.deepEqual(missing(game), []);
  assert.deepEqual(progress(game), { filled: 16, total: 16 });
});

test('Hintergrundmusik allein macht das Finale nicht vollständig', () => {
  const game = createGame('a', 'T');
  game.finale.category = 'F';
  game.finale.clue.answer = 'L';
  game.finale.music = 'm.mp3';
  assert.equal(finaleReady(game), false);
  assert.equal(progress(game).filled, 0);
  game.finale.clue.audio = 'a.mp3';
  assert.equal(finaleReady(game), true);
  game.finale.category = ' ';
  assert.equal(finaleReady(game), false);
  game.finale.category = 'F';
  game.settings.finale = false;
  assert.equal(finaleReady(game), false);
});

const marked = (game, round) => game.rounds[round].categories
  .flatMap((c, cat) => c.clues.map((clue, row) => clue.wager && `${cat}/${row}`)).filter(Boolean);

test('in Runde 1 wandert das Einsatz-Feld', () => {
  const start = createGame('a', 'T');
  let game = toggleWager(start, { round: 0, cat: 0, row: 0 });
  game = toggleWager(game, { round: 0, cat: 2, row: 3 });
  assert.deepEqual(marked(game, 0), ['2/3']);
  game = toggleWager(game, { round: 0, cat: 2, row: 3 });
  assert.deepEqual(marked(game, 0), []);
  assert.deepEqual(marked(start, 0), []);
});

test('in Runde 2 gibt es zwei Einsatz-Felder in verschiedenen Kategorien', () => {
  let game = createGame('a', 'T');
  game = toggleWager(game, { round: 1, cat: 0, row: 0 });
  game = toggleWager(game, { round: 1, cat: 0, row: 4 });
  assert.deepEqual(marked(game, 1), ['0/4']);
  game = toggleWager(game, { round: 1, cat: 1, row: 1 });
  assert.deepEqual(marked(game, 1), ['0/4', '1/1']);
  assert.throws(() => toggleWager(game, { round: 1, cat: 2, row: 1 }),
    { message: 'In Runde 2 gibt es höchstens zwei Einsatz-Felder.' });
});

test('ausgeblendete Einsatz-Felder blockieren keine sichtbaren', () => {
  let game = createGame('a', 'T');
  game = toggleWager(game, { round: 1, cat: 4, row: 0 });
  game = toggleWager(game, { round: 1, cat: 5, row: 0 });
  game.settings.categories = 3;
  game = toggleWager(game, { round: 1, cat: 0, row: 0 });
  assert.deepEqual(marked(game, 1).includes('0/0'), true);
  assert.equal(marked(game, 1).length, 2);
});

test('mediaNames sammelt alle Dateien, auch aus ausgeblendeten Feldern', () => {
  const game = createGame('a', 'T');
  game.settings.categories = 3;
  clueAt(game, { round: 1, cat: 5, row: 4 }).image = 'a.png';
  game.finale.clue.audio = 'b.mp3';
  game.finale.music = 'c.mp3';
  assert.deepEqual(mediaNames(game).sort(), ['a.png', 'b.mp3', 'c.mp3']);
});

test('normalizeGame lehnt fremde Daten ab', () => {
  for (const raw of [null, {}, [], 'x', { version: 1, id: 'a', title: 'T' }, { ...createGame('a', 'T'), version: 2 }]) {
    assert.throws(() => normalizeGame(raw), { message: 'Das ist kein gültiges Jeopardy-Spiel.' });
  }
});

test('normalizeGame ergänzt Lücken und verwirft unbekannte Werte', () => {
  const raw = JSON.parse(JSON.stringify(createGame('a', 'T')));
  delete raw.finale.music;
  raw.settings.categories = 99;
  raw.settings.rounds = 'zwei';
  raw.rounds[0].categories.length = 2;
  raw.rounds[0].categories[0].clues[0] = { text: 5, answer: 'L', image: 7, boese: true };
  const game = normalizeGame(raw);
  assert.equal(game.finale.music, null);
  assert.equal(game.settings.categories, 6);
  assert.equal(game.settings.rounds, 2);
  assert.equal(game.rounds[0].categories.length, 6);
  assert.deepEqual(game.rounds[0].categories[0].clues[0],
    { text: '', answer: 'L', image: null, audio: null, wager: false });
  const full = createGame('b', 'U');
  assert.deepEqual(normalizeGame(full), full);
});
