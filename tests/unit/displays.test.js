import test from 'node:test';
import assert from 'node:assert/strict';
import { pickDisplay } from '../../src/main/displays.js';

const d = (...ids) => ids.map((id) => ({ id }));

test('das Brett geht auf den Bildschirm, auf dem die Steuerung nicht ist', () => {
  assert.deepEqual(pickDisplay(d(1), 1), { mode: 'single' });
  assert.deepEqual(pickDisplay(d(1, 2), 1), { mode: 'auto', id: 2 });
  assert.deepEqual(pickDisplay(d(1, 2), 2), { mode: 'auto', id: 1 });
  assert.deepEqual(pickDisplay(d(1, 2, 3), 2), { mode: 'choose', ids: [1, 3] });
});
