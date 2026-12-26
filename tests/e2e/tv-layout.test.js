import test from 'node:test';
import assert from 'node:assert/strict';
import { clueAt } from '../../src/shared/game.js';
import { at, fixture, seedGame, tempDir, withApp } from './helpers.js';

const LONG_NAME = 'Donaudampfschifffahrtsgesellschaften';
const LONG_TEXT = 'Diese sehr lange Aufgabe beschreibt ein Ereignis mit vielen Einzelheiten. '.repeat(9).slice(0, 600);
const NAMES = ['Maximiliane-Theresia', 'Bartholomäus Müller1', 'Team Wohnzimmercouch', 'Die drei Fragezeiche', 'Oma und Opa Schröder', 'WWWWWWWWWWWWWWWWWWWW'];
const SIZES = [[1280, 720], [1920, 1080], [3840, 2160], [1024, 768]];

/** Sucht Texte, die aus ihrem Kasten oder dem Bild ragen, und Kästen, die sich überdecken. */
const problems = () => {
  const found = [];
  const screen = document.querySelector('.tv-screen').getBoundingClientRect();
  const boxes = [...document.querySelectorAll('.tv-screen [data-fit], .tv-screen strong, .tv-screen img, .tv-note')];
  const rects = boxes.map((box) => {
    const text = box.querySelector('.fitted');
    const rect = box.getBoundingClientRect();
    if (text) {
      const inner = text.getBoundingClientRect();
      if (inner.height > rect.height + 1 || text.scrollWidth > box.clientWidth + 1) found.push(`ragt heraus: ${box.className}`);
      if (parseFloat(getComputedStyle(text).fontSize) < screen.height * 0.012) found.push(`unlesbar klein: ${box.className}`);
    } else if (box.scrollWidth > box.parentElement.clientWidth + 1) {
      found.push(`zu breit: ${box.textContent}`);
    }
    if (rect.left < -1 || rect.top < -1 || rect.right > screen.right + 1 || rect.bottom > screen.bottom + 1) {
      found.push(`außerhalb: ${box.className || box.textContent} ${JSON.stringify(rect)}`);
    }
    return rect;
  });
  rects.forEach((a, i) => rects.slice(i + 1).forEach((b, j) => {
    const width = Math.min(a.right, b.right) - Math.max(a.left, b.left);
    const height = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
    if (width > 1 && height > 1) found.push(`überdeckt: ${boxes[i].className} / ${boxes[i + 1 + j].className}`);
  }));
  return found;
};

test('auf dem Fernseher wird in keiner Phase etwas abgeschnitten', { timeout: 100_000 }, async (t) => {
  const dataDir = await tempDir(t);
  const { id } = await seedGame(dataDir, { rounds: 1, wagers: [at(0, 1, 0)] }, async (game, add) => {
    game.rounds[0].categories.forEach((c) => { c.name = LONG_NAME; });
    const image = await add(fixture('bild.png'));
    Object.assign(clueAt(game, at(0, 0, 0)), { text: LONG_TEXT, answer: `Was ist ${LONG_NAME}, ${LONG_NAME} und ${LONG_NAME}?`, image });
    Object.assign(clueAt(game, at(0, 0, 1)), { text: '', audio: await add(fixture('ton.wav')) });
    Object.assign(clueAt(game, at(0, 0, 2)), { text: '', image });
    game.finale.category = LONG_NAME;
    Object.assign(game.finale.clue, { text: LONG_TEXT, answer: LONG_TEXT.slice(0, 200), image });
  });
  const { app, host, tv } = await withApp(t, { dataDir });
  await host.evaluate(([g, names]) => window.api.play.start(g, names), [id, NAMES]);
  const screen = await tv();
  await app.evaluate(({ BrowserWindow }) => {
    BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().includes('tv.html')).setFullScreen(false);
  });

  const check = async (phase) => {
    await screen.locator(`.phase-${phase}`).waitFor();
    for (const [width, height] of SIZES) {
      await screen.setViewportSize({ width, height });
      await screen.waitForTimeout(120);
      assert.deepEqual(await screen.evaluate(problems), [], `${phase} bei ${width}×${height}`);
    }
  };
  const go = async (...actions) => {
    for (const action of actions) {
      const answer = await host.evaluate((a) => window.api.play.dispatch(a), action);
      assert.deepEqual(answer, { ok: true }, action.type);
    }
  };

  await go(...NAMES.map((_, player) => ({ type: 'SET_SCORE', player, score: -12800 })));
  await check('board');
  await go({ type: 'OPEN', cat: 0, row: 0 });
  await check('clue');
  await go({ type: 'NOBODY' });
  await check('solution');
  await go({ type: 'CONTINUE' }, { type: 'OPEN', cat: 0, row: 1 });
  await check('clue');
  await go({ type: 'NOBODY' }, { type: 'CONTINUE' }, { type: 'OPEN', cat: 0, row: 2 });
  await check('clue');
  await go({ type: 'NOBODY' }, { type: 'CONTINUE' }, { type: 'SET_CHOOSER', player: 5 }, { type: 'OPEN', cat: 1, row: 0 });
  await check('wagerIntro');
  await go({ type: 'STAKE', amount: 100 }, { type: 'JUDGE', player: 5, correct: false }, { type: 'CONTINUE' }, { type: 'END_ROUND' });
  await check('roundEnd');
  await go(...NAMES.map((_, player) => ({ type: 'SET_SCORE', player, score: 12800 + player })), { type: 'NEXT_ROUND' });
  await check('finaleCategory');
  await go({ type: 'SHOW_FINALE_CLUE' });
  await check('finaleClue');
  await go({ type: 'START_REVEAL' });
  for (let i = 0; i < 5; i++) await go({ type: 'FINALE_JUDGE', amount: 12800, correct: i % 2 === 0 });
  await check('finaleReveal');
  await go({ type: 'FINALE_JUDGE', amount: 0, correct: true });
  await check('ranking');
});

test('schon die erste lange Aufgabe passt, bevor alle Schriften geladen sind', async (t) => {
  const dataDir = await tempDir(t);
  const { id } = await seedGame(dataDir, { rounds: 1 }, (game) => {
    clueAt(game, at(0, 0, 0)).text = LONG_TEXT;
  });
  const { host, tv } = await withApp(t, { dataDir });
  await host.evaluate((g) => window.api.play.start(g, ['Anna', 'Ben']), id);
  const screen = await tv();
  await screen.locator('.phase-board').waitFor();
  await host.evaluate(() => window.api.play.dispatch({ type: 'OPEN', cat: 0, row: 0 }));
  await screen.locator('.phase-clue').waitFor();
  await screen.waitForTimeout(700);
  assert.deepEqual(await screen.evaluate(problems), []);
});
