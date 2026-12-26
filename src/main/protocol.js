import { createReadStream } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import { Readable } from 'node:stream';
import { fileURLToPath } from 'node:url';

const SRC = fileURLToPath(new URL('..', import.meta.url));
const PUBLIC_FOLDERS = ['ui', 'shared'];

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.woff2': 'font/woff2',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
  '.m4a': 'audio/mp4',
};

const POLICY = "default-src 'none'; script-src 'self'; style-src 'self'; font-src 'self'; img-src app:; media-src app:";

const notFound = () => new Response(null, { status: 404 });

function sourceFile(pathname) {
  const file = path.normalize(path.join(SRC, decodeURIComponent(pathname)));
  return PUBLIC_FOLDERS.some((folder) => file.startsWith(path.join(SRC, folder) + path.sep)) ? file : null;
}

function mediaFile(store, pathname) {
  const [, id, name] = decodeURIComponent(pathname).split('/');
  return store.mediaPath(id, name);
}

function parseRange(header, size) {
  const match = /^bytes=(\d+)-(\d*)$/.exec(header ?? '');
  if (!match) return null;
  const start = Number(match[1]);
  const end = match[2] ? Math.min(Number(match[2]), size - 1) : size - 1;
  return { start, end, valid: start <= end };
}

/** Beantwortet app://src/... (Oberfläche) und app://media/<Spiel>/<Datei>. */
export function createHandler(store) {
  return async (request) => {
    try {
      const { hostname, pathname } = new URL(request.url);
      const file = { src: () => sourceFile(pathname), media: () => mediaFile(store, pathname) }[hostname]?.();
      if (!file) return notFound();
      const { size } = await fs.stat(file);
      const headers = {
        'content-type': TYPES[path.extname(file)] ?? 'application/octet-stream',
        'content-security-policy': POLICY,
        'accept-ranges': 'bytes',
      };
      if (hostname === 'src') return new Response(await fs.readFile(file), { headers });

      // Ohne Teilstücke könnte Chromium einen Ton nicht von vorn abspielen.
      const range = parseRange(request.headers.get('range'), size);
      if (range && !range.valid) {
        return new Response(null, { status: 416, headers: { 'content-range': `bytes */${size}` } });
      }
      const { start, end } = range ?? { start: 0, end: size - 1 };
      headers['content-length'] = String(end - start + 1);
      if (range) headers['content-range'] = `bytes ${start}-${end}/${size}`;
      const body = size ? Readable.toWeb(createReadStream(file, { start, end })) : null;
      return new Response(body, { status: range ? 206 : 200, headers });
    } catch {
      return notFound();
    }
  };
}
