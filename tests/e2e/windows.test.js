import http from 'node:http';
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import fs from 'node:fs/promises';
import { TV, fixture, seedGame, tempDir, until, withApp } from './helpers.js';

const start = (host, id) => host.evaluate((gameId) => window.api.play.start(gameId, ['Anna', 'Ben']), id);
const dispatch = (host, action) => host.evaluate((a) => window.api.play.dispatch(a), action);
const watch = (host) => host.evaluate(() => {
  window.seen = {};
  window.api.onDisplays((d) => { window.seen.displays = d; });
  window.api.onPlay((p) => { window.seen.play = p; });
});
const seen = (host) => host.evaluate(() => window.seen);

test('das Spiel öffnet das Brett auf dem zweiten Bildschirm und überlebt ein gezogenes Kabel', async (t) => {
  const dataDir = await tempDir(t);
  const { id } = await seedGame(dataDir);
  const { app, host, tv, hasTv, unplugTv, connectTv } = await withApp(t, { dataDir });
  assert.equal(app.windows().length, 1);
  await watch(host);
  assert.deepEqual(await start(host, id), { ok: true });
  await tv();
  await until(async () => (await seen(host)).displays?.boardOn === 2);
  await until(async () => (await seen(host)).displays?.tvOpen);

  await unplugTv();
  await until(() => !hasTv(), 'Fernseh-Fenster blieb offen');
  await until(async () => !(await seen(host)).displays.tvOpen);
  assert.equal((await seen(host)).displays.count, 1);
  assert.deepEqual(await dispatch(host, { type: 'OPEN', cat: 0, row: 0 }), { ok: true });

  await connectTv();
  await host.evaluate(() => window.api.tv.open());
  const again = await tv();
  await again.evaluate(() => new Promise((resolve) => { window.tv.onView(resolve); }))
    .then((view) => assert.equal(view.phase, 'clue'));
});

test('unerlaubte Aktionen kommen als Meldung zurück, Rückgängig geht', async (t) => {
  const dataDir = await tempDir(t);
  const { id } = await seedGame(dataDir);
  const { host } = await withApp(t, { dataDir });
  await watch(host);
  assert.deepEqual(await host.evaluate((g) => window.api.play.start(g, ['Anna']), id),
    { ok: false, message: 'Es braucht 2 bis 6 Spieler.' });
  await start(host, id);
  assert.deepEqual(await dispatch(host, { type: 'CONTINUE' }), { ok: false, message: 'Das geht gerade nicht.' });
  await dispatch(host, { type: 'OPEN', cat: 0, row: 0 });
  assert.equal((await seen(host)).play.view.phase, 'clue');
  assert.equal((await seen(host)).play.canUndo, true);
  await host.evaluate(() => window.api.play.undo());
  assert.equal((await seen(host)).play.view.phase, 'board');
  assert.equal((await seen(host)).play.canUndo, false);
});

test('nach einem Neustart geht das Spiel weiter, nach der Rangliste ist es abgeschlossen', async (t) => {
  const dataDir = await tempDir(t);
  const { id, store } = await seedGame(dataDir, { rounds: 1, finale: false });
  const first = await withApp(t, { dataDir });
  await start(first.host, id);
  await dispatch(first.host, { type: 'OPEN', cat: 0, row: 0 });
  await first.close();
  assert.equal((await store.list())[0].hasSession, true);

  const { host } = await withApp(t, { dataDir });
  await watch(host);
  assert.deepEqual(await host.evaluate((g) => window.api.play.resume(g), id), { ok: true });
  assert.equal((await seen(host)).play.view.phase, 'clue');
  for (const type of ['NOBODY', 'CONTINUE', 'END_ROUND', 'NEXT_ROUND']) await dispatch(host, { type });
  assert.equal((await seen(host)).play.view.phase, 'ranking');
  await host.evaluate(() => window.api.play.leave());
  assert.equal((await store.list())[0].hasSession, false);
  assert.equal((await host.evaluate((g) => window.api.play.resume(g), id)).ok, false);
});

test('Schließen der Steuerung beendet alles', async (t) => {
  const dataDir = await tempDir(t);
  const { id } = await seedGame(dataDir);
  const { app, host, tv } = await withApp(t, { dataDir });
  await start(host, id);
  await tv();
  const closed = new Promise((resolve) => { app.on('close', resolve); });
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()
    .find((w) => w.webContents.getURL().includes('host.html')).close());
  await closed;
});

test('Medien kommen nur aus dem Spielordner, auch in Teilstücken', async (t) => {
  const dataDir = await tempDir(t);
  let name;
  const { id } = await seedGame(dataDir, {}, async (game, add) => {
    name = await add(fixture('ton.wav'));
    game.rounds[0].categories[0].clues[0].audio = name;
  });
  const { app } = await withApp(t, { dataDir });
  const get = (url, headers = {}) => app.evaluate(async ({ net }, a) => {
    const response = await net.fetch(a.url, { headers: a.headers });
    return { status: response.status, length: (await response.arrayBuffer()).byteLength, range: response.headers.get('content-range') };
  }, { url, headers });
  const size = (await fs.stat(fixture('ton.wav'))).size;
  assert.deepEqual(await get(`app://media/${id}/${name}`), { status: 200, length: size, range: null });
  assert.deepEqual(await get(`app://media/${id}/${name}`, { Range: 'bytes=10-19' }),
    { status: 206, length: 10, range: `bytes 10-19/${size}` });
  assert.deepEqual(await get(`app://media/${id}/${name}`, { Range: 'bytes=10-' }),
    { status: 206, length: size - 10, range: `bytes 10-${size - 1}/${size}` });
  assert.equal((await get(`app://media/${id}/${name}`, { Range: `bytes=${size}-` })).status, 416);
  for (const bad of [`app://media/${id}/spiel.json`, `app://media/${id}/%2e%2e%2fspiel.json`,
    'app://media/x/../../', 'app://src/main/main.js', 'app://src/ui/%2e%2e/main/main.js', 'app://src/', 'app://anderes/']) {
    assert.equal((await get(bad)).status, 404, bad);
  }
});

test('das Fenster verlässt die App nie', async (t) => {
  const { app, host } = await withApp(t);
  await host.evaluate(() => { window.open('https://example.com'); window.location.href = 'https://example.com'; });
  await new Promise((r) => setTimeout(r, 300));
  assert.equal(app.windows().length, 1);
  assert.match(host.url(), /^app:\/\/src\/ui\/host\.html/);
  assert.equal(await host.evaluate(() => typeof window.require), 'undefined');
});

test('Exportieren und Importieren über den Dateidialog', async (t) => {
  const dataDir = await tempDir(t);
  const { id } = await seedGame(dataDir, { title: 'Quiz: 1/2?' });
  const { app, host } = await withApp(t, { dataDir });
  const target = path.join(dataDir, 'x.jeopardy');
  await app.evaluate(({ dialog }, file) => {
    dialog.showSaveDialog = async (_w, options) => { globalThis.offered = options.defaultPath; return { canceled: false, filePath: file }; };
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [file] });
  }, target);
  assert.equal(await host.evaluate((g) => window.api.games.export(g), id), true);
  assert.equal(await app.evaluate(() => globalThis.offered), 'Quiz 12.jeopardy');
  const newId = await host.evaluate(() => window.api.games.import());
  assert.notEqual(newId, id);
  assert.equal((await host.evaluate(() => window.api.games.list())).length, 2);
  await fs.writeFile(target, 'kaputt');
  assert.equal(await host.evaluate(() => window.api.games.import().catch((e) => e.message)), 'Das ist kein gültiges Jeopardy-Spiel.');
  await app.evaluate(({ dialog }) => { dialog.showOpenDialog = async () => ({ canceled: true, filePaths: [] }); });
  assert.equal(await host.evaluate(() => window.api.games.import()), null);
});

test('die App stellt keine Verbindungen her', async (t) => {
  let requests = 0;
  const server = http.createServer((_request, response) => { requests += 1; response.end('x'); });
  await new Promise((resolve) => { server.listen(0, '127.0.0.1', resolve); });
  t.after(() => server.close());
  const { app } = await withApp(t);
  const result = await app.evaluate(({ net }, port) => net.fetch(`http://127.0.0.1:${port}/`).then(() => 'verbunden', () => 'getrennt'), server.address().port);
  assert.equal(result, 'getrennt');
  assert.equal(requests, 0);
});

test('bleibt nur der Fernseher an, verdeckt das Brett die Steuerung nicht', async (t) => {
  const dataDir = await tempDir(t);
  const { id } = await seedGame(dataDir);
  const { host, tv, hasTv, setDisplays } = await withApp(t, { dataDir });
  await start(host, id);
  await tv();
  await setDisplays([TV]);
  await until(() => !hasTv(), 'Das Brett verdeckt die Steuerung');
});

test('das Brett weicht aus, wenn die Steuerung auf seinen Bildschirm kommt', async (t) => {
  const dataDir = await tempDir(t);
  const { id } = await seedGame(dataDir);
  const { host, tv, moveHostTo } = await withApp(t, { dataDir });
  await watch(host);
  await moveHostTo(2);
  await start(host, id);
  await tv();
  await until(async () => (await seen(host)).displays.boardOn === 1);
  await moveHostTo(1);
  await until(async () => (await seen(host)).displays.boardOn === 2, 'Das Brett blieb auf dem Laptop');
});

test('ein unterbrochenes Spiel wird nie stillschweigend ersetzt', async (t) => {
  const dataDir = await tempDir(t);
  const { id } = await seedGame(dataDir);
  const { host } = await withApp(t, { dataDir });
  await start(host, id);
  await dispatch(host, { type: 'SET_SCORE', player: 0, score: 4711 });
  await host.evaluate(() => window.api.play.leave());
  assert.equal((await start(host, id)).ok, false);
  await watch(host);
  await host.evaluate((g) => window.api.play.resume(g), id);
  assert.equal((await seen(host)).play.view.players[0].score, 4711);
  await host.evaluate(() => window.api.play.leave());
  assert.equal((await host.evaluate((g) => window.api.play.start(g, ['Anna', 'Ben'], true), id)).ok, true);
});
