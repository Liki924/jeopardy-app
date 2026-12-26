import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { VALUES, clueAt, visibleRefs } from '../../src/shared/game.js';
import { LAPTOP, TV, at, fixture, seedGame, tempDir, until, withApp } from './helpers.js';

const button = (page, name) => page.getByRole('button', { name, exact: true });
const click = (page, name) => button(page, name).click();
const cellName = ({ round, cat, row }) => `Kategorie ${round}${cat} ${VALUES[round][row]}`;
const scoreList = (page) => page.getByRole('list', { name: 'Punktestände' }).locator('strong').allTextContents();
const dispatch = (host, action) => host.evaluate((a) => window.api.play.dispatch(a), action);

async function begin(t, options, { change, tv = true, names = ['Anna', 'Ben', 'Cem'] } = {}) {
  const dataDir = await tempDir(t);
  const seeded = await seedGame(dataDir, options, change);
  const running = await withApp(t, { dataDir, tv });
  await click(running.host, 'Spielen');
  await fillNames(running.host, names);
  await click(running.host, 'Spiel starten');
  await running.host.getByRole('list', { name: 'Punktestände' }).waitFor();
  return { ...running, ...seeded, dataDir };
}

async function fillNames(host, names) {
  for (const [i, name] of names.entries()) {
    if (i > 1) await click(host, 'Spieler hinzufügen');
    await host.getByLabel(`Spieler ${i + 1}`, { exact: true }).fill(name);
  }
}

test('Vorbereitung: Namen, Lücken und Start', async (t) => {
  const dataDir = await tempDir(t);
  await seedGame(dataDir, {}, (game) => { clueAt(game, at(0, 0, 2)).answer = ''; });
  const { host } = await withApp(t, { dataDir });
  await click(host, 'Spielen');
  await host.getByText('Runde 1, Kategorie 00 300: Lösung fehlt').waitFor();
  await host.getByLabel('Spieler 1', { exact: true }).fill('Anna');
  await click(host, 'Spiel starten');
  await host.getByText('Jeder Spieler braucht einen Namen.').waitFor();
  await fillNames(host, ['Anna', 'Ben', 'Cem', 'Dana', 'Emil', 'Finn']);
  assert.equal(await button(host, 'Spieler hinzufügen').isDisabled(), true);
  await click(host, 'Spieler 6 entfernen');
  await click(host, 'Spiel starten');
  await host.getByRole('list', { name: 'Punktestände' }).waitFor();
  assert.equal((await scoreList(host)).length, 5);
  assert.equal(await button(host, 'Kategorie 00 300').isDisabled(), true);
});

test('ein leeres Spiel lässt sich nicht starten', async (t) => {
  const dataDir = await tempDir(t);
  await seedGame(dataDir, { rounds: 1, categories: 3 }, (game) => {
    visibleRefs(game, 0).forEach((ref) => { clueAt(game, ref).answer = ''; });
  });
  const { host } = await withApp(t, { dataDir });
  await click(host, 'Spielen');
  await host.getByText('Fülle zuerst mindestens ein Feld mit Aufgabe und Lösung aus.').waitFor();
  assert.equal(await button(host, 'Spiel starten').isDisabled(), true);
});

/** Spielt alle Felder einer Runde. Es antwortet reihum jeder, jede vierte Antwort ist falsch. */
async function playRound(host, round, categories, wagers, scores, startIndex) {
  let index = startIndex;
  for (const ref of visibleRefs({ settings: { categories } }, round)) {
    const value = VALUES[round][ref.row];
    await click(host, cellName(ref));
    const correct = index % 4 !== 3;
    if (wagers.some((w) => w.round === round && w.cat === ref.cat && w.row === ref.row)) {
      const name = (await host.getByTestId('wager-player').textContent());
      const player = ['Anna', 'Ben', 'Cem'].indexOf(name);
      await host.getByLabel('Einsatz').fill('350');
      await click(host, 'Einsatz festlegen');
      await click(host, correct ? 'Richtig' : 'Falsch');
      scores[player] += correct ? 350 : -350;
    } else {
      const player = index % 3;
      await click(host, ['Anna', 'Ben', 'Cem'][player]);
      await click(host, correct ? 'Richtig' : 'Falsch');
      scores[player] += correct ? value : -value;
      if (!correct) await click(host, 'Keiner wusste es');
    }
    await click(host, 'Weiter');
    index += 1;
  }
  return index;
}

const shown = (scores) => scores.map((s) => `${s < 0 ? '−' : ''}${Math.abs(s).toLocaleString('de-DE')}`);

test('ein volles Spiel mit zwei Runden, Einsatz-Feldern und Finale', { timeout: 100_000 }, async (t) => {
  const wagers = [at(0, 2, 1), at(1, 0, 4), at(1, 5, 0)];
  const { host, tv, errors } = await begin(t, { wagers });
  const screen = await tv();
  const scores = [0, 0, 0];
  const index = await playRound(host, 0, 6, wagers, scores, 0);
  assert.deepEqual(await scoreList(host), shown(scores));
  await screen.getByText('Runde 1 ist vorbei').waitFor();
  await click(host, 'Runde 2 starten');
  await playRound(host, 1, 6, wagers, scores, index);
  assert.deepEqual(await scoreList(host), shown(scores));
  assert.ok(scores.every((s) => s > 0), 'Testdaten: alle sollen ins Finale kommen');

  await click(host, 'Finale starten');
  await screen.getByText('Finalkategorie').waitFor();
  assert.equal(await screen.getByText('Finalaufgabe').count(), 0);
  await click(host, 'Aufgabe zeigen');
  await screen.getByText('Finalaufgabe').waitFor();
  await click(host, 'Auflösen');
  const order = [0, 1, 2].sort((a, b) => scores[a] - scores[b]);
  for (const [i, player] of order.entries()) {
    await host.getByTestId('finale-player').filter({ hasText: ['Anna', 'Ben', 'Cem'][player] }).waitFor();
    await host.getByLabel('Einsatz').fill(String(100 * (i + 1)));
    await click(host, i === 1 ? 'Falsch' : 'Richtig');
    scores[player] += (i === 1 ? -1 : 1) * 100 * (i + 1);
  }
  const winner = ['Anna', 'Ben', 'Cem'][scores.indexOf(Math.max(...scores))];
  await screen.getByText('GEHEIM-FINALE').waitFor();
  assert.match(await screen.locator('.tv-ranking li').first().innerText(), new RegExp(winner));
  assert.deepEqual(await scoreList(host), shown(scores));
  await click(host, 'Spiel beenden');
  await button(host, 'Spielen').waitFor();
  assert.deepEqual(errors, []);
});

test('ein kleines Spiel mit einer Runde und vier Kategorien ohne Finale', { timeout: 60_000 }, async (t) => {
  const { host, tv } = await begin(t, { rounds: 1, categories: 4, finale: false });
  const scores = [0, 0, 0];
  await playRound(host, 0, 4, [], scores, 0);
  await click(host, 'Rangliste zeigen');
  await (await tv()).locator('.tv-ranking').waitFor();
  assert.deepEqual(await scoreList(host), shown(scores));
});

test('die Lösung steht auf dem Laptop, aber nicht auf dem Fernseher', async (t) => {
  const { host, tv } = await begin(t);
  const screen = await tv();
  await click(host, 'Kategorie 00 100');
  await host.getByText('GEHEIM-0-0-0').waitFor();
  await screen.getByText('Aufgabe 0-0-0').waitFor();
  assert.ok(!(await screen.content()).includes('GEHEIM'));
  await click(host, 'Keiner wusste es');
  await screen.getByText('GEHEIM-0-0-0').waitFor();
});

test('mit nur einem Bildschirm bleibt die Lösung verdeckt, bis man klickt', async (t) => {
  const { host, unplugTv, connectTv } = await begin(t, { wagers: [at(0, 1, 1)] });
  const visible = () => host.evaluate(() => document.body.innerText);
  assert.match(await visible(), /Einsatz-Feld/);
  await click(host, 'Kategorie 00 100');
  await host.getByText('GEHEIM-0-0-0').waitFor();

  await unplugTv();
  await button(host, 'Lösung zeigen').waitFor();
  assert.doesNotMatch(await visible(), /GEHEIM/);
  assert.match(await visible(), /Windows-Taste \+ P/);
  assert.match(await visible(), /Erweitern/);
  await click(host, 'Lösung zeigen');
  await host.getByText('GEHEIM-0-0-0').waitFor();
  await click(host, 'Anna');
  await click(host, 'Falsch');
  await host.getByText('GEHEIM-0-0-0').waitFor();
  await click(host, 'Keiner wusste es');
  await click(host, 'Weiter');
  assert.doesNotMatch(await visible(), /Einsatz-Feld\b(?!er)/);
  await click(host, 'Einsatz-Felder zeigen');
  assert.match(await visible(), /Einsatz-Feld\b(?!er)/);

  await click(host, 'Kategorie 00 200');
  await button(host, 'Lösung zeigen').waitFor();
  assert.doesNotMatch(await visible(), /GEHEIM/);
  await connectTv();
  await host.getByText('GEHEIM-0-0-1').waitFor();
  await click(host, 'Brett auf dem Fernseher zeigen');
  await until(async () => await button(host, 'Brett auf dem Fernseher zeigen').count() === 0);
});

test('ohne Fernseher lässt sich das Brett als Fenster öffnen', async (t) => {
  const { host, tv } = await begin(t, {}, { tv: false });
  await click(host, 'Brett als Fenster öffnen');
  await (await tv()).getByText('Kategorie 00').waitFor();
});

test('bei drei Bildschirmen wählt der Host', async (t) => {
  const dataDir = await tempDir(t);
  await seedGame(dataDir);
  const { app, host, tv } = await withApp(t, { dataDir });
  await app.evaluate(({ screen }) => {
    const [a, b] = screen.getAllDisplays();
    screen.getAllDisplays = () => [a, b, { ...b, id: 3, label: 'Beamer' }];
    screen.emit('display-added', {}, b);
  });
  await click(host, 'Spielen');
  await fillNames(host, ['Anna', 'Ben']);
  await click(host, 'Spiel starten');
  await host.getByRole('button', { name: 'Brett zeigen auf: Beamer' }).click();
  await tv();
  await click(host, 'Anderer Bildschirm');
  await host.getByRole('button', { name: 'Brett zeigen auf: Fernseher' }).click();
  await tv();
});

test('Rückgängig, Punkte ändern, anderer wählt, Runde beenden', async (t) => {
  const { host, tv } = await begin(t);
  const screen = await tv();
  assert.equal(await button(host, 'Rückgängig').isDisabled(), true);
  await click(host, 'Kategorie 00 500');
  await click(host, 'Ben');
  const colors = await button(host, 'Ben').evaluate((b) => [getComputedStyle(b).color, getComputedStyle(b).backgroundColor]);
  assert.deepEqual(colors, ['rgb(255, 255, 255)', 'rgb(18, 38, 170)'], 'ausgewählt auch unter dem Mauszeiger lesbar');
  await click(host, 'Falsch');
  assert.deepEqual(await scoreList(host), ['0', '−500', '0']);
  assert.equal(await button(host, 'Ben').isDisabled(), true);
  await host.keyboard.press('Control+z');
  await until(async () => (await scoreList(host))[1] === '0');
  await click(host, 'Rückgängig');
  await button(host, 'Kategorie 00 500').waitFor();

  await click(host, 'Cem bearbeiten');
  await host.getByLabel('Punktestand').fill('-1200');
  await click(host, 'Punkte übernehmen');
  await until(async () => (await scoreList(host))[2] === '−1.200');
  await click(host, 'Cem bearbeiten');
  await click(host, 'Cem wählt das nächste Feld');
  await host.getByText('Cem wählt', { exact: true }).waitFor();
  assert.match(await screen.locator('.tv-players .chooser').innerText(), /Cem/);

  await click(host, 'Runde beenden');
  await click(host.getByRole('dialog'), 'Abbrechen');
  await button(host, 'Kategorie 00 500').waitFor();
  await click(host, 'Runde beenden');
  await click(host.getByRole('dialog'), 'Runde beenden');
  await button(host, 'Runde 2 starten').waitFor();
});

test('ein Doppelklick auf Richtig überspringt die Lösung nicht', async (t) => {
  const { host } = await begin(t);
  await click(host, 'Kategorie 00 100');
  await click(host, 'Anna');
  await button(host, 'Richtig').dblclick();
  await button(host, 'Weiter').waitFor();
  assert.deepEqual(await scoreList(host), ['100', '0', '0']);
});

test('Tasten: Zahl, R, F und K', async (t) => {
  const { host } = await begin(t);
  await click(host, 'Kategorie 00 100');
  assert.equal(await button(host, 'Richtig').isDisabled(), true);
  await host.keyboard.press('r');
  await host.keyboard.press('2');
  await host.keyboard.press('f');
  await until(async () => (await scoreList(host))[1] === '−100');
  await host.keyboard.press('1');
  await host.keyboard.press('r');
  await until(async () => (await scoreList(host))[0] === '100');
  await click(host, 'Weiter');
  await click(host, 'Kategorie 00 200');
  await host.keyboard.press('k');
  await button(host, 'Weiter').waitFor();
});

test('mitten im Feld schließen und weiterspielen', async (t) => {
  const { host, close, dataDir } = await begin(t);
  await click(host, 'Kategorie 01 300');
  await click(host, 'Ben');
  await click(host, 'Falsch');
  await until(async () => (await scoreList(host))[1] === '−300');
  await close();

  const again = await withApp(t, { dataDir });
  await click(again.host, 'Weiterspielen');
  await again.host.getByText('GEHEIM-0-1-2').waitFor();
  assert.deepEqual(await scoreList(again.host), ['0', '−300', '0']);
  await click(again.host, 'Zur Startseite');
  await until(() => !again.hasTv());
});

test('auch über den Editor ersetzt nur eine Rückfrage das unterbrochene Spiel', async (t) => {
  const { host } = await begin(t);
  await dispatch(host, { type: 'SET_SCORE', player: 0, score: 4711 });
  await click(host, 'Zur Startseite');
  await click(host, 'Bearbeiten');
  await click(host, 'Spielen');
  await host.getByText('Dieses Spiel ist noch nicht zu Ende.').waitFor();
  await fillNames(host, ['Xaver', 'Yvonne']);
  await click(host, 'Spiel starten');
  await click(host.getByRole('dialog'), 'Abbrechen');
  await click(host, 'Weiterspielen');
  await until(async () => (await scoreList(host))[0] === '4.711');
  await click(host, 'Zur Startseite');
  await click(host, 'Neu starten');
  await fillNames(host, ['Xaver', 'Yvonne']);
  await click(host, 'Spiel starten');
  await click(host.getByRole('dialog'), 'Von vorn anfangen');
  await until(async () => (await scoreList(host)).join() === '0,0');
});

test('ein Doppelklick auf Rangliste zeigen beendet das Spiel nicht', async (t) => {
  const { host } = await begin(t, { rounds: 1, finale: false });
  await dispatch(host, { type: 'END_ROUND' });
  await button(host, 'Rangliste zeigen').dblclick({ delay: 60 });
  await button(host, 'Spiel beenden').waitFor();
  await host.waitForTimeout(300);
  assert.equal(await button(host, 'Spiel beenden').isVisible(), true);
});

test('ein Doppelklick auf Weiter öffnet keinen Dialog', async (t) => {
  const { host } = await begin(t);
  await click(host, 'Kategorie 00 100');
  await click(host, 'Keiner wusste es');
  await button(host, 'Weiter').dblclick({ delay: 60 });
  await button(host, 'Runde beenden').waitFor();
  await host.waitForTimeout(200);
  assert.equal(await host.getByRole('dialog').count(), 0);
});

test('schnelles Klicken auf Rückgängig nimmt jeden Schritt zurück', async (t) => {
  const { host } = await begin(t);
  for (const score of [100, 200, 300]) await dispatch(host, { type: 'SET_SCORE', player: 0, score });
  await button(host, 'Rückgängig').click({ clickCount: 3, delay: 40 });
  await until(async () => (await scoreList(host))[0] === '0');
});

test('ein ungespeicherter Spielstand geht nicht unbemerkt verloren', async (t) => {
  const { host, dataDir, id } = await begin(t);
  const blocker = path.join(dataDir, 'spiele', id, 'sitzung.json.tmp');
  await fs.mkdir(blocker);
  await dispatch(host, { type: 'SET_SCORE', player: 0, score: 999 });
  await host.getByText('Der Spielstand lässt sich gerade nicht speichern.').waitFor();
  await click(host, 'Zur Startseite');
  await click(host.getByRole('dialog'), 'Abbrechen');
  assert.equal((await scoreList(host))[0], '999');
  await fs.rmdir(blocker);
  await click(host, 'Zur Startseite');
  await click(host, 'Weiterspielen');
  await until(async () => (await scoreList(host))[0] === '999');
});

test('liegt die Steuerung auf dem Fernseher, sind Lösungen verdeckt', async (t) => {
  const { host, moveHostTo, setDisplays } = await begin(t);
  await setDisplays([{ ...LAPTOP, internal: true }, TV]);
  await click(host, 'Kategorie 00 100');
  await host.getByText('GEHEIM-0-0-0').waitFor();
  await moveHostTo(2);
  await host.getByText('Dieses Fenster liegt gerade auf dem Fernseher.').waitFor();
  assert.doesNotMatch(await host.evaluate(() => document.body.innerText), /GEHEIM/);
  await moveHostTo(1);
  await host.getByText('GEHEIM-0-0-0').waitFor();
});

test('ein Ton startet erst auf Klick und stoppt beim Verlassen des Feldes', async (t) => {
  const { host } = await begin(t, {}, {
    change: async (game, add) => { clueAt(game, at(0, 0, 0)).audio = await add(fixture('ton.wav')); },
  });
  await host.evaluate(() => {
    window.sounds = [];
    const play = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function remember() { window.sounds.push(this); return play.call(this); };
  });
  const paused = () => host.evaluate(() => window.sounds.map((a) => a.paused));
  await click(host, 'Kategorie 00 100');
  await button(host, 'Ton abspielen').waitFor();
  assert.deepEqual(await paused(), []);
  await click(host, 'Ton abspielen');
  await button(host, 'Ton anhalten').waitFor();
  assert.deepEqual(await paused(), [false]);
  await click(host, 'Anna');
  assert.deepEqual(await paused(), [false]);
  await until(() => host.evaluate(() => window.sounds[0].currentTime > 0.3));
  await click(host, 'Ton von vorn');
  assert.ok(await host.evaluate(() => window.sounds[0].currentTime) < 0.3);
  await click(host, 'Falsch');
  assert.ok((await paused()).every((p) => p === false));
  await click(host, 'Keiner wusste es');
  await click(host, 'Weiter');
  assert.ok((await paused()).every((p) => p === true));
});

test('ein zu hoher Einsatz wird erklärt', async (t) => {
  const { host, tv } = await begin(t, { wagers: [at(0, 0, 0)] });
  await click(host, 'Kategorie 00 100');
  await (await tv()).getByText('Einsatz-Feld').waitFor();
  await host.getByLabel('Einsatz').fill('501');
  await click(host, 'Einsatz festlegen');
  await host.getByText('Der Einsatz muss zwischen 0 und 500 liegen.').waitFor();
  await host.getByLabel('Einsatz').fill('');
  await click(host, 'Einsatz festlegen');
  await host.getByText('Der Einsatz muss zwischen 0 und 500 liegen.').waitFor();
  await click(host, 'Alles setzen');
  assert.equal(await host.getByLabel('Einsatz').inputValue(), '500');
  await host.getByLabel('Einsatz').press('Enter');
  await host.getByText('GEHEIM-0-0-0').waitFor();
  assert.equal(await button(host, 'Keiner wusste es').count(), 0);
});

test('Hintergrundmusik läuft im Finale nur bis zur Auflösung', async (t) => {
  const { host } = await begin(t, { rounds: 1 }, {
    change: async (game, add) => { game.finale.music = await add(fixture('ton.wav')); },
  });
  await dispatch(host, { type: 'SET_SCORE', player: 0, score: 500 });
  for (const type of ['END_ROUND', 'NEXT_ROUND', 'SHOW_FINALE_CLUE']) await dispatch(host, { type });
  await click(host, 'Musik abspielen');
  await button(host, 'Musik anhalten').waitFor();
  await click(host, 'Auflösen');
  await until(async () => await button(host, 'Musik anhalten').count() === 0);
});
