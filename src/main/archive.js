import { randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { mediaNames, normalizeGame } from '../shared/game.js';
import { isMediaName, newMediaName } from './store.js';

const GAME_ENTRY = 'spiel.json';
const MEDIA_PREFIX = 'medien/';
const MAX_UNPACKED = 1024 ** 3;

export async function exportGame(store, id, targetPath) {
  const game = await store.load(id);
  const entries = { [GAME_ENTRY]: strToU8(JSON.stringify(game)) };
  for (const name of new Set(mediaNames(game).filter(isMediaName))) {
    const data = await fs.readFile(store.mediaPath(id, name)).catch(() => null);
    if (data) entries[MEDIA_PREFIX + name] = [data, { level: 0 }];
  }
  await fs.writeFile(targetPath, zipSync(entries));
}

function unpack(data, maxUnpacked) {
  let total = 0;
  let entries;
  try {
    entries = unzipSync(data, {
      filter({ name, originalSize }) {
        total += originalSize;
        return total <= maxUnpacked
          && (name === GAME_ENTRY || (name.startsWith(MEDIA_PREFIX) && isMediaName(name.slice(MEDIA_PREFIX.length))));
      },
    });
  } catch {
    entries = {};
  }
  if (total > maxUnpacked) throw new Error('Diese Datei ist zu groß.');
  return entries;
}

function parseGame(entry) {
  let raw = null;
  try {
    raw = JSON.parse(strFromU8(entry));
  } catch {
    // normalizeGame meldet den Fehler verständlich.
  }
  return normalizeGame(raw);
}

export async function importGame(store, sourcePath, maxUnpacked = MAX_UNPACKED) {
  const entries = unpack(await fs.readFile(sourcePath), maxUnpacked);
  const game = { ...parseGame(entries[GAME_ENTRY]), id: randomUUID() };

  const renamed = new Map();
  for (const name of mediaNames(game)) {
    if (entries[MEDIA_PREFIX + name] && !renamed.has(name)) renamed.set(name, newMediaName(name));
  }
  const rename = (name) => renamed.get(name) ?? null;
  const clues = game.rounds.flatMap((r) => r.categories.flatMap((c) => c.clues)).concat(game.finale.clue);
  for (const clue of clues) {
    clue.image = rename(clue.image);
    clue.audio = rename(clue.audio);
  }
  game.finale.music = rename(game.finale.music);

  try {
    await store.save(game);
    for (const [from, to] of renamed) {
      const target = store.mediaPath(game.id, to);
      await fs.mkdir(path.dirname(target), { recursive: true });
      await fs.writeFile(target, entries[MEDIA_PREFIX + from]);
    }
  } catch (error) {
    await store.remove(game.id).catch(() => {});
    throw error;
  }
  return game.id;
}
