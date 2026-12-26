import { randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createGame, mediaNames, normalizeGame, progress } from '../shared/game.js';
import { GameSession } from './session.js';

export const IMAGE_TYPES = ['jpg', 'jpeg', 'png', 'webp', 'gif'];
export const AUDIO_TYPES = ['mp3', 'wav', 'ogg', 'm4a'];

const UUID = '[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}';
const GAME_ID = new RegExp(`^${UUID}$`);
const MEDIA_NAME = new RegExp(`^${UUID}\\.(?:${[...IMAGE_TYPES, ...AUDIO_TYPES].join('|')})$`);

const GAME_FILE = 'spiel.json';
const SESSION_FILE = 'sitzung.json';
const MEDIA_DIR = 'medien';

export const isMediaName = (name) => MEDIA_NAME.test(name);

export function newMediaName(fileName) {
  const name = `${randomUUID()}${path.extname(fileName).toLowerCase()}`;
  if (!isMediaName(name)) throw new Error('Dieses Dateiformat wird nicht unterstützt.');
  return name;
}

// Unter Windows hält ein Virenscanner frisch geschriebene Dateien manchmal kurz fest.
async function patiently(operation) {
  for (let attempt = 1; ; attempt++) {
    try {
      return await operation();
    } catch (error) {
      if (attempt === 5 || !['EPERM', 'EBUSY', 'EACCES'].includes(error.code)) throw error;
      await new Promise((resolve) => setTimeout(resolve, 50 * attempt));
    }
  }
}

async function readJson(file) {
  return JSON.parse(await fs.readFile(file, 'utf8'));
}

async function readWithBackup(file, parse) {
  try {
    return parse(await readJson(file));
  } catch (error) {
    try {
      return parse(await readJson(`${file}.bak`));
    } catch {
      throw error;
    }
  }
}

async function writeSafely(file, text) {
  const temporary = `${file}.tmp`;
  const handle = await fs.open(temporary, 'w');
  try {
    await handle.writeFile(text);
    await handle.sync();
  } finally {
    await handle.close();
  }
  const currentIsGood = await readJson(file).then(() => true, () => false);
  if (currentIsGood) await patiently(() => fs.copyFile(file, `${file}.bak`));
  await patiently(() => fs.rename(temporary, file));
}

export class GameStore {
  #dir;
  #queues = new Map();

  constructor(dir) {
    this.#dir = dir;
  }

  #path(id, ...rest) {
    if (!GAME_ID.test(id)) throw new Error('Dieses Spiel gibt es nicht.');
    return path.join(this.#dir, id, ...rest);
  }

  /** Arbeiten an einem Spiel laufen nacheinander, damit keine halben Dateien entstehen. */
  #enqueue(id, work) {
    const next = (this.#queues.get(id) ?? Promise.resolve()).then(work);
    this.#queues.set(id, next.catch(() => {}));
    return next;
  }

  async list() {
    const entries = await fs.readdir(this.#dir, { withFileTypes: true }).catch(() => []);
    const games = await Promise.all(entries
      .filter((entry) => entry.isDirectory() && GAME_ID.test(entry.name))
      .map((entry) => this.#describe(entry.name)));
    return games.sort((a, b) => b.updatedAt - a.updatedAt);
  }

  async #describe(id) {
    try {
      const game = await this.load(id);
      return { id, title: game.title, ...progress(game), hasSession: await this.hasSession(id), updatedAt: game.updatedAt, broken: false };
    } catch {
      return { id, title: 'Beschädigtes Spiel', filled: 0, total: 0, hasSession: false, updatedAt: 0, broken: true };
    }
  }

  async create(title) {
    const game = createGame(randomUUID(), title);
    await this.save(game);
    return this.load(game.id);
  }

  async load(id) {
    const file = this.#path(id, GAME_FILE);
    return this.#enqueue(id, async () => ({ ...await readWithBackup(file, normalizeGame), id }));
  }

  async save(game) {
    const folder = this.#path(game.id);
    const text = JSON.stringify({ ...normalizeGame(game), updatedAt: Date.now() });
    return this.#enqueue(game.id, async () => {
      await fs.mkdir(folder, { recursive: true });
      await writeSafely(path.join(folder, GAME_FILE), text);
    });
  }

  async copy(id) {
    const game = await this.load(id);
    const copy = { ...game, id: randomUUID(), title: `${game.title} (Kopie)` };
    await fs.mkdir(this.#path(copy.id, MEDIA_DIR), { recursive: true });
    for (const name of mediaNames(game).filter(isMediaName)) {
      await fs.copyFile(this.mediaPath(id, name), this.mediaPath(copy.id, name)).catch(() => {});
    }
    await this.save(copy);
    return this.load(copy.id);
  }

  async remove(id) {
    const folder = this.#path(id);
    return this.#enqueue(id, () => fs.rm(folder, { recursive: true, force: true, maxRetries: 5 }));
  }

  mediaPath(id, name) {
    if (!isMediaName(name)) throw new Error('Diese Datei gibt es nicht.');
    return this.#path(id, MEDIA_DIR, name);
  }

  async addMedia(id, sourcePath) {
    const name = newMediaName(sourcePath);
    await fs.mkdir(this.#path(id, MEDIA_DIR), { recursive: true });
    await fs.copyFile(sourcePath, this.mediaPath(id, name));
    return name;
  }

  async cleanMedia(id) {
    const folder = this.#path(id, MEDIA_DIR);
    return this.#enqueue(id, async () => {
      const files = await fs.readdir(folder).catch(() => []);
      if (!files.length) return;
      const current = await readJson(this.#path(id, GAME_FILE)).then(normalizeGame);
      const inSession = await readWithBackup(this.#path(id, SESSION_FILE), (data) => normalizeGame(data.game))
        .then(mediaNames, () => []);
      const needed = new Set([...mediaNames(current), ...inSession]);
      await Promise.all(files.filter((name) => !needed.has(name))
        .map((name) => fs.rm(path.join(folder, name), { force: true })));
    });
  }

  hasSession(id) {
    return fs.access(this.#path(id, SESSION_FILE)).then(() => true, () => false);
  }

  async saveSession(id, session) {
    const file = this.#path(id, SESSION_FILE);
    const text = JSON.stringify(session);
    return this.#enqueue(id, () => writeSafely(file, text));
  }

  async loadSession(id) {
    const file = this.#path(id, SESSION_FILE);
    return this.#enqueue(id, () => readWithBackup(file, (data) => GameSession.fromJSON(data)).catch(() => null));
  }

  async removeSession(id) {
    const file = this.#path(id, SESSION_FILE);
    return this.#enqueue(id, async () => {
      await fs.rm(file, { force: true });
      await fs.rm(`${file}.bak`, { force: true });
    });
  }
}
