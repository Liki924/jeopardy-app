import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { GameStore } from '../../src/main/store.js';
import { GameSession } from '../../src/main/session.js';
import { clueAt } from '../../src/shared/game.js';
import { at, fullGame, open } from './builders.js';

async function setup(t) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'jeopardy-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const source = path.join(dir, 'quelle.PNG');
  await fs.writeFile(source, 'bilddaten');
  return { dir: path.join(dir, 'spiele'), source, store: new GameStore(path.join(dir, 'spiele')) };
}

const exists = (file) => fs.access(file).then(() => true, () => false);

async function filledGame(store) {
  const { id } = await store.create('Silvester');
  const game = { ...fullGame(), id, title: 'Silvester' };
  await store.save(game);
  return game;
}

test('ohne Spiele ist die Liste leer', async (t) => {
  const { store } = await setup(t);
  assert.deepEqual(await store.list(), []);
});

test('anlegen, speichern, wiederfinden', async (t) => {
  const { store, dir } = await setup(t);
  const game = await filledGame(store);
  const again = new GameStore(dir);
  const [entry] = await again.list();
  assert.equal(entry.title, 'Silvester');
  assert.deepEqual([entry.filled, entry.total, entry.hasSession, entry.broken], [61, 61, false, false]);
  assert.ok(entry.updatedAt > 0);
  assert.equal((await again.load(game.id)).rounds[0].categories[0].name, 'Kategorie 00');
});

test('zuletzt bearbeitete Spiele stehen oben', async (t) => {
  const { store } = await setup(t);
  const a = await store.create('A');
  await new Promise((r) => setTimeout(r, 5));
  await store.create('B');
  await new Promise((r) => setTimeout(r, 5));
  await store.save(a);
  assert.deepEqual((await store.list()).map((g) => g.title), ['A', 'B']);
});

test('kopieren nimmt Bilder mit, aber keinen Spielstand', async (t) => {
  const { store, source } = await setup(t);
  const game = await filledGame(store);
  const name = await store.addMedia(game.id, source);
  assert.match(name, /^[0-9a-f-]{36}\.png$/);
  clueAt(game, at(0, 0, 0)).image = name;
  await store.save(game);
  await store.saveSession(game.id, GameSession.start(game, ['A', 'B']));
  const copy = await store.copy(game.id);
  assert.equal(copy.title, 'Silvester (Kopie)');
  assert.notEqual(copy.id, game.id);
  assert.equal(await fs.readFile(store.mediaPath(copy.id, name), 'utf8'), 'bilddaten');
  assert.equal(await store.loadSession(copy.id), null);
  await store.remove(game.id);
  assert.deepEqual((await store.list()).map((g) => g.id), [copy.id]);
});

test('ein Spielstand übersteht den Neustart', async (t) => {
  const { store, dir } = await setup(t);
  const game = await filledGame(store);
  const session = GameSession.start(game, ['A', 'B']);
  session.dispatch(open(0, 0));
  await store.saveSession(game.id, session);
  const again = new GameStore(dir);
  assert.equal((await again.list())[0].hasSession, true);
  assert.deepEqual((await again.loadSession(game.id)).state, session.state);
  await again.removeSession(game.id);
  assert.equal((await again.list())[0].hasSession, false);
  assert.equal(await again.loadSession(game.id), null);
});

test('ein ersetztes Bild bleibt, solange der Spielstand es braucht', async (t) => {
  const { store, source } = await setup(t);
  const game = await filledGame(store);
  const old = await store.addMedia(game.id, source);
  clueAt(game, at(0, 0, 0)).image = old;
  await store.save(game);
  await store.saveSession(game.id, GameSession.start(game, ['A', 'B']));
  const fresh = await store.addMedia(game.id, source);
  clueAt(game, at(0, 0, 0)).image = fresh;
  await store.save(game);
  await store.save(game);
  await store.cleanMedia(game.id);
  assert.equal(await exists(store.mediaPath(game.id, old)), true);
  await store.removeSession(game.id);
  await store.cleanMedia(game.id);
  assert.equal(await exists(store.mediaPath(game.id, old)), false);
  assert.equal(await exists(store.mediaPath(game.id, fresh)), true);
});

test('schnell aufeinander gespeichert gewinnt der letzte Stand', async (t) => {
  const { store } = await setup(t);
  const game = await filledGame(store);
  await Promise.all(Array.from({ length: 20 }, (_, i) => store.save({ ...game, title: `T${i}` })));
  assert.equal((await store.load(game.id)).title, 'T19');
});

test('save merkt sich den Stand zum Zeitpunkt des Aufrufs', async (t) => {
  const { store } = await setup(t);
  const game = await filledGame(store);
  const saving = store.save(game);
  game.title = 'später';
  await saving;
  assert.equal((await store.load(game.id)).title, 'Silvester');
});

test('eine beschädigte Datei wird aus der Sicherung gelesen', async (t) => {
  const { store, dir } = await setup(t);
  const game = await filledGame(store);
  await store.save({ ...game, title: 'neuer' });
  const file = path.join(dir, game.id, 'spiel.json');
  await fs.writeFile(file, '{"version":1,"tit');
  assert.equal((await store.load(game.id)).title, 'Silvester');
  // Die kaputte Datei darf die gute Sicherung nicht überschreiben.
  await store.save({ ...game, title: 'repariert' });
  await fs.writeFile(file, '');
  assert.equal((await store.load(game.id)).title, 'Silvester');
});

test('ein unlesbares Spiel verdeckt die anderen nicht', async (t) => {
  const { store, dir } = await setup(t);
  const broken = await store.create('kaputt');
  await filledGame(store);
  await fs.writeFile(path.join(dir, broken.id, 'spiel.json'), 'x');
  await fs.rm(path.join(dir, broken.id, 'spiel.json.bak'), { force: true });
  await fs.writeFile(path.join(dir, 'fremd.txt'), 'x');
  const list = await store.list();
  assert.equal(list.length, 2);
  assert.equal(list.find((g) => g.id === broken.id).broken, true);
  assert.equal(list.find((g) => g.id !== broken.id).broken, false);
  await store.remove(broken.id);
  assert.equal((await store.list()).length, 1);
});

test('Pfade führen nie aus dem Spieleordner heraus', async (t) => {
  const { store, source } = await setup(t);
  const { id } = await store.create('T');
  assert.throws(() => store.mediaPath(id, '../../x.png'));
  assert.throws(() => store.mediaPath(id, 'spiel.json'));
  assert.throws(() => store.mediaPath('..', '00000000-0000-0000-0000-000000000000.png'));
  await assert.rejects(store.remove('..'));
  await assert.rejects(store.load('../x'));
  const exe = source.replace('.PNG', '.exe');
  await fs.writeFile(exe, 'x');
  await assert.rejects(store.addMedia(id, exe), { message: 'Dieses Dateiformat wird nicht unterstützt.' });
});
