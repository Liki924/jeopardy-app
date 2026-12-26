import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { strToU8, unzipSync, zipSync } from 'fflate';
import { exportGame, importGame } from '../../src/main/archive.js';
import { GameSession } from '../../src/main/session.js';
import { GameStore } from '../../src/main/store.js';
import { clueAt, mediaNames } from '../../src/shared/game.js';
import { at, fullGame } from './builders.js';

const INVALID = { message: 'Das ist kein gültiges Jeopardy-Spiel.' };
const NAME = '11111111-1111-1111-1111-111111111111';

async function setup(t) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'jeopardy-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const file = async (name, content) => {
    await fs.writeFile(path.join(dir, name), content);
    return path.join(dir, name);
  };
  return { dir, file, store: new GameStore(path.join(dir, 'spiele')) };
}

const pack = (game, media = {}) => zipSync({ 'spiel.json': strToU8(JSON.stringify(game)), ...media });

test('Export und Import erhalten Fragen, Bild, Ton und Musik', async (t) => {
  const { dir, file, store } = await setup(t);
  const { id } = await store.create('Party');
  const game = { ...fullGame(), id, title: 'Party' };
  const add = async (name, content) => store.addMedia(id, await file(name, content));
  const unused = await add('alt.png', 'alt');
  clueAt(game, at(0, 0, 0)).image = await add('b.png', 'bild');
  clueAt(game, at(1, 5, 4)).audio = await add('t.mp3', 'ton');
  game.finale.music = await add('m.ogg', 'musik');
  await store.save(game);
  await store.saveSession(id, GameSession.start(game, ['A', 'B']));

  const target = path.join(dir, 'party.jeopardy');
  await exportGame(store, id, target);
  const names = Object.keys(unzipSync(await fs.readFile(target)));
  assert.equal(names.length, 4);
  assert.ok(!names.some((n) => n.includes(unused) || n.includes('sitzung')));

  const newId = await importGame(store, target);
  assert.notEqual(newId, id);
  const copy = await store.load(newId);
  assert.equal(copy.title, 'Party');
  assert.equal(copy.rounds[1].categories[5].clues[4].answer, 'GEHEIM-1-5-4');
  assert.equal(new Set([...mediaNames(copy), ...mediaNames(game)]).size, 6);
  const read = (name) => fs.readFile(store.mediaPath(newId, name), 'utf8');
  assert.equal(await read(clueAt(copy, at(0, 0, 0)).image), 'bild');
  assert.equal(await read(clueAt(copy, at(1, 5, 4)).audio), 'ton');
  assert.equal(await read(copy.finale.music), 'musik');
});

test('fremde Dateien werden abgelehnt und hinterlassen nichts', async (t) => {
  const { file, store } = await setup(t);
  const cases = {
    text: 'kein zip',
    leer: '',
    ohneSpiel: zipSync({ 'x.txt': strToU8('x') }),
    falschesJson: zipSync({ 'spiel.json': strToU8('{"a":1}') }),
    keinJson: zipSync({ 'spiel.json': strToU8('xx') }),
  };
  for (const [name, content] of Object.entries(cases)) {
    await assert.rejects(importGame(store, await file(name, content)), INVALID, name);
  }
  assert.deepEqual(await store.list(), []);
});

test('ein manipuliertes Archiv schreibt nicht außerhalb des Spiels', async (t) => {
  const { dir, file, store } = await setup(t);
  const game = fullGame();
  clueAt(game, at(0, 0, 0)).image = '../../boese.png';
  clueAt(game, at(0, 0, 1)).image = `${NAME}.exe`;
  const id = await importGame(store, await file('b', pack(game, {
    'medien/../../boese.png': strToU8('x'), [`medien/${NAME}.exe`]: strToU8('x'),
  })));
  const copy = await store.load(id);
  assert.equal(clueAt(copy, at(0, 0, 0)).image, null);
  assert.equal(clueAt(copy, at(0, 0, 1)).image, null);
  const files = await fs.readdir(dir, { recursive: true });
  assert.ok(!files.some((f) => f.includes('boese') || f.endsWith('.exe')));
});

test('fehlt ein Bild im Archiv, verliert das Feld nur das Bild', async (t) => {
  const { file, store } = await setup(t);
  const game = fullGame();
  clueAt(game, at(0, 0, 0)).image = `${NAME}.png`;
  const copy = await store.load(await importGame(store, await file('f', pack(game))));
  assert.equal(clueAt(copy, at(0, 0, 0)).image, null);
  assert.equal(clueAt(copy, at(0, 0, 0)).text, 'Aufgabe 0-0-0');
});

test('zu große Archive werden vor dem Entpacken abgelehnt', async (t) => {
  const { file, store } = await setup(t);
  const archive = await file('g', pack(fullGame(), { [`medien/${NAME}.png`]: new Uint8Array(200_000) }));
  await assert.rejects(importGame(store, archive, 100_000), { message: 'Diese Datei ist zu groß.' });
  assert.deepEqual(await store.list(), []);
});
