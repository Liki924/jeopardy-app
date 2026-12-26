import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fixture, seedGame, tempDir, until, withApp } from './helpers.js';

const pickFile = (app, name) => app.evaluate(({ dialog }, file) => {
  dialog.showOpenDialog = async () => ({ canceled: !file, filePaths: file ? [file] : [] });
}, name && fixture(name));

const button = (page, name) => page.getByRole('button', { name, exact: true });
const tab = (page, name) => page.getByRole('tab', { name });
const row = (page, title) => page.getByRole('listitem').filter({ hasText: title });

test('Startseite: anlegen, umbenennen, kopieren, löschen', async (t) => {
  const { host, errors } = await withApp(t);
  await host.getByText('Noch kein Spiel angelegt').waitFor();
  await button(host, 'Neues Spiel anlegen').click();
  const title = host.getByLabel('Name des Spiels');
  await title.fill('Silvester 2026');
  await button(host, 'Alle Spiele').click();
  await row(host, 'Silvester 2026').getByText('0 von 61 ausgefüllt').waitFor();

  await button(row(host, 'Silvester 2026'), 'Kopieren').click();
  await row(host, 'Silvester 2026 (Kopie)').waitFor();
  assert.equal(await host.getByRole('listitem').count(), 2);

  await button(row(host, '(Kopie)'), 'Löschen').click();
  await button(host.getByRole('dialog'), 'Abbrechen').click();
  assert.equal(await host.getByRole('listitem').count(), 2);
  await button(row(host, '(Kopie)'), 'Löschen').click();
  await button(host.getByRole('dialog'), 'Endgültig löschen').click();
  await until(async () => await host.getByRole('listitem').count() === 1);
  assert.deepEqual(errors, []);
});

test('ein Feld mit Text, Lösung, Bild und Ton übersteht den Neustart', async (t) => {
  const dataDir = await tempDir(t);
  const first = await withApp(t, { dataDir });
  await button(first.host, 'Neues Spiel anlegen').click();
  await first.host.getByLabel('Name der Kategorie 2').fill('Musik');
  await button(first.host, 'Musik 300').click();
  await first.host.getByLabel('Aufgabe').fill('Dieses Lied läuft jedes Jahr.');
  await first.host.getByLabel('Lösung').fill('Was ist Last Christmas?');
  await pickFile(first.app, 'bild.png');
  await button(first.host, 'Bild auswählen').click();
  await first.host.getByRole('img', { name: 'Bild zur Aufgabe' }).waitFor();
  await pickFile(first.app, 'ton.wav');
  await button(first.host, 'Ton auswählen').click();
  await button(first.host, 'Ton anhören').waitFor();
  await first.host.getByText('1 von 61 ausgefüllt').waitFor();
  await first.close();

  const { host, errors } = await withApp(t, { dataDir });
  await host.getByText('1 von 61 ausgefüllt').waitFor();
  await button(host, 'Bearbeiten').click();
  await button(host, 'Musik 300').click();
  assert.equal(await host.getByLabel('Aufgabe').inputValue(), 'Dieses Lied läuft jedes Jahr.');
  assert.equal(await host.getByLabel('Lösung').inputValue(), 'Was ist Last Christmas?');
  await host.getByRole('img', { name: 'Bild zur Aufgabe' }).waitFor();
  await button(host, 'Ton entfernen').click();
  await button(host, 'Ton auswählen').waitFor();
  assert.deepEqual(errors, []);
});

test('Tippen und sofort schließen verliert nichts', async (t) => {
  const dataDir = await tempDir(t);
  const { app, host } = await withApp(t, { dataDir });
  await button(host, 'Neues Spiel anlegen').click();
  await host.getByLabel('Aufgabe').fill('gerade noch getippt');
  const closed = new Promise((resolve) => { app.on('close', resolve); });
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].close());
  await closed;
  const again = await withApp(t, { dataDir });
  await button(again.host, 'Bearbeiten').click();
  assert.equal(await again.host.getByLabel('Aufgabe').inputValue(), 'gerade noch getippt');
});

test('die Spielgröße blendet Teile aus und wieder ein', async (t) => {
  const dataDir = await tempDir(t);
  await seedGame(dataDir);
  const { host } = await withApp(t, { dataDir });
  await button(host, 'Bearbeiten').click();
  await host.getByLabel('Runden').selectOption('1');
  await host.getByLabel('Kategorien').selectOption('4');
  await host.getByLabel('Mit Finale').uncheck();
  await host.getByText('20 von 20 ausgefüllt').waitFor();
  assert.equal(await tab(host, 'Runde 2').count(), 0);
  assert.equal(await tab(host, 'Finale').count(), 0);
  assert.equal(await host.getByLabel('Name der Kategorie 5').count(), 0);
  await host.getByLabel('Runden').selectOption('2');
  await host.getByLabel('Kategorien').selectOption('6');
  await host.getByLabel('Mit Finale').check();
  await host.getByText('61 von 61 ausgefüllt').waitFor();
  await tab(host, 'Runde 2').click();
  assert.equal(await host.getByLabel('Name der Kategorie 6').inputValue(), 'Kategorie 15');
});

test('ein Bild oder Ton, der nicht funktioniert, fällt sofort auf', async (t) => {
  const { app, host } = await withApp(t);
  await button(host, 'Neues Spiel anlegen').click();
  await pickFile(app, 'kaputt.jpg');
  await button(host, 'Bild auswählen').click();
  await host.getByText('Das Bild lässt sich nicht anzeigen. Speichere es als JPG oder PNG und versuche es noch mal.').waitFor();
  assert.equal(await host.getByRole('img', { name: 'Bild zur Aufgabe' }).count(), 0);
  await pickFile(app, 'kaputt.mp3');
  await button(host, 'Ton auswählen').click();
  await host.getByText('Der Ton lässt sich nicht abspielen. Speichere ihn als MP3 und versuche es noch mal.').waitFor();
  await button(host, 'Ton auswählen').waitFor();
  await pickFile(app, null);
  await button(host, 'Bild auswählen').click();
  await button(host, 'Bild auswählen').waitFor();
});

test('Vorschau zeigt die Aufgabe wie auf dem Fernseher', async (t) => {
  const dataDir = await tempDir(t);
  await seedGame(dataDir, {}, async (game, add) => {
    game.rounds[0].categories[0].clues[0].image = await add(fixture('bild.png'));
  });
  const { host } = await withApp(t, { dataDir });
  await button(host, 'Bearbeiten').click();
  await button(host, 'Vorschau').click();
  const dialog = host.getByRole('dialog');
  await dialog.getByText('Aufgabe 0-0-0').waitFor();
  assert.equal(await dialog.locator('img').evaluate((img) => img.decode().then(() => img.naturalWidth)), 640);
  assert.equal(await dialog.getByText('GEHEIM-0-0-0').count(), 0);
  await button(dialog, 'Lösung zeigen').click();
  await dialog.getByText('GEHEIM-0-0-0').waitFor();
  await button(dialog, 'Schließen').click();
  await until(async () => await dialog.count() === 0);
});

test('Einsatz-Felder lassen sich nur selbst setzen, wenn das eingestellt ist', async (t) => {
  const dataDir = await tempDir(t);
  await seedGame(dataDir);
  const { host } = await withApp(t, { dataDir });
  await button(host, 'Bearbeiten').click();
  await host.getByLabel('Einsatz-Felder').selectOption('random');
  assert.equal(await host.getByLabel('Einsatz-Feld', { exact: true }).count(), 0);
  await host.getByLabel('Einsatz-Felder').selectOption('manual');
  await tab(host, 'Runde 2').click();
  for (const name of ['Kategorie 10 200', 'Kategorie 11 200']) {
    await button(host, name).click();
    await host.getByLabel('Einsatz-Feld', { exact: true }).check();
  }
  await button(host, 'Kategorie 12 200').click();
  await host.getByLabel('Einsatz-Feld', { exact: true }).click();
  await host.getByText('In Runde 2 gibt es höchstens zwei Einsatz-Felder.').waitFor();
  assert.equal(await host.getByLabel('Einsatz-Feld', { exact: true }).isChecked(), false);
});

test('das Finale hat eigenen Ton und getrennte Hintergrundmusik', async (t) => {
  const dataDir = await tempDir(t);
  const { id, store } = await seedGame(dataDir);
  const { app, host } = await withApp(t, { dataDir });
  await button(host, 'Bearbeiten').click();
  await tab(host, 'Finale').click();
  await host.getByLabel('Kategorie des Finales').fill('Weltall');
  await pickFile(app, 'ton.wav');
  await button(host, 'Musik auswählen').click();
  await button(host, 'Musik anhören').waitFor();
  await button(host, 'Ton auswählen').waitFor();
  await button(host, 'Alle Spiele').click();
  await host.getByText('Testspiel').waitFor();
  const game = await store.load(id);
  assert.equal(game.finale.category, 'Weltall');
  assert.match(game.finale.music, /\.wav$/);
  assert.equal(game.finale.clue.audio, null);
});

test('ein beschädigtes Spiel lässt sich nur löschen', async (t) => {
  const dataDir = await tempDir(t);
  const { store } = await seedGame(dataDir, { title: 'Heil' });
  const { id } = await store.create('Kaputt');
  await fs.writeFile(path.join(dataDir, 'spiele', id, 'spiel.json'), 'x');
  const { host } = await withApp(t, { dataDir });
  await row(host, 'Heil').waitFor();
  const broken = row(host, 'Beschädigtes Spiel');
  assert.deepEqual(await broken.getByRole('button').allTextContents(), ['Löschen']);
});

test('schlägt das Speichern fehl, bleibt ein Hinweis stehen', async (t) => {
  const dataDir = await tempDir(t);
  const { id } = await seedGame(dataDir);
  const { host } = await withApp(t, { dataDir });
  await button(host, 'Bearbeiten').click();
  const folder = path.join(dataDir, 'spiele', id);
  await fs.mkdir(path.join(folder, 'spiel.json.tmp'));
  await host.getByLabel('Aufgabe').fill('neu');
  await host.getByText('Deine letzten Änderungen sind noch nicht gespeichert.').waitFor();
  await fs.rmdir(path.join(folder, 'spiel.json.tmp'));
  await host.getByLabel('Aufgabe').fill('neuer');
  await host.getByText('Deine letzten Änderungen sind noch nicht gespeichert.').waitFor({ state: 'hidden' });
});

test('ungespeicherte Änderungen gehen nur nach Rückfrage verloren', async (t) => {
  const dataDir = await tempDir(t);
  const { id, store } = await seedGame(dataDir);
  const { app, host } = await withApp(t, { dataDir });
  await button(host, 'Bearbeiten').click();
  const blocker = path.join(dataDir, 'spiele', id, 'spiel.json.tmp');
  await fs.mkdir(blocker);
  await host.getByLabel('Aufgabe').fill('wichtig');
  await button(host, 'Alle Spiele').click();
  await button(host.getByRole('dialog'), 'Abbrechen').click();
  assert.equal(await host.getByLabel('Aufgabe').inputValue(), 'wichtig');

  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].close());
  await button(host.getByRole('dialog'), 'Abbrechen').click();
  await host.waitForTimeout(2300);
  assert.equal(await host.getByLabel('Aufgabe').inputValue(), 'wichtig');

  await fs.rmdir(blocker);
  const closed = new Promise((resolve) => { app.on('close', resolve); });
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].close());
  await closed;
  assert.equal((await store.load(id)).rounds[0].categories[0].clues[0].text, 'wichtig');
});

test('ein Doppelklick legt nur ein Spiel an, auch wenn der Laptop langsam ist', async (t) => {
  const dataDir = await tempDir(t);
  const { app, host } = await withApp(t, { dataDir });
  await app.evaluate(({ ipcMain }) => {
    const handler = ipcMain._invokeHandlers.get('call');
    ipcMain.removeHandler('call');
    ipcMain.handle('call', async (...args) => { await new Promise((r) => setTimeout(r, 150)); return handler(...args); });
  });
  await button(host, 'Neues Spiel anlegen').dblclick({ delay: 40 });
  await host.getByLabel('Name des Spiels').first().waitFor();
  await host.waitForTimeout(600);
  assert.equal(await host.getByLabel('Name des Spiels').count(), 1);
  assert.equal((await fs.readdir(path.join(dataDir, 'spiele'))).length, 1);
});
