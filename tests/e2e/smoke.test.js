import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { tempDir } from './helpers.js';

test('der Selbsttest meldet sich nach dem Laden und beendet das Programm', { timeout: 20_000 }, async (t) => {
  const dir = await tempDir(t);
  const file = path.join(dir, 'ergebnis.txt');
  const env = { ...process.env, JEOPARDY_DATA_DIR: dir, JEOPARDY_SMOKE: file };
  delete env.NODE_OPTIONS;
  const child = spawn(createRequire(import.meta.url)('electron'), [
    ...(process.platform === 'linux' ? ['--no-sandbox', '--disable-gpu'] : []),
    fileURLToPath(new URL('../../', import.meta.url)),
  ], { env, stdio: 'ignore' });
  t.after(() => child.kill());
  const code = await new Promise((resolve) => { child.on('exit', resolve); });
  assert.equal(code, 0);
  assert.equal(await fs.readFile(file, 'utf8'), 'ok');
});
