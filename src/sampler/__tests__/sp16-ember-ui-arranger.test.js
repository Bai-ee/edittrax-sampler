import test from 'node:test';
import assert from 'node:assert/strict';
import { patternBars, arrangerTable, focusIndexOf } from '../sp16-ember-arranger.js';

const scenes = new Map([
  [0, { name: 'Alpha', patterns: [{ index: 0, length: 16 }, { index: 1, length: 32 }, { index: 2, length: 16, realLength: 80 }] }],
  [1, { name: 'Beta', patterns: [{ index: 0, length: 48 }] }],
]);

test('pattern bars: 16 steps per bar, real length of a long pattern, 1 when unknown', () => {
  assert.equal(patternBars(scenes.get(0), 0), 1);
  assert.equal(patternBars(scenes.get(0), 1), 2);
  assert.equal(patternBars(scenes.get(0), 2), 5);
  assert.equal(patternBars(scenes.get(1), 0), 3);
  assert.equal(patternBars(scenes.get(1), 9), 1);
  assert.equal(patternBars(undefined, 0), 1);
});

test('table positions run on from row to row and lengths multiply by repeats', () => {
  const t = arrangerTable([
    { row: 0, scene: 0, pattern: 1, repeats: 2, bpm: 120 },
    { row: 1, scene: 1, pattern: 0, repeats: 1, bpm: 0 },
    { row: 2, scene: 0, pattern: 0 },
  ], scenes);
  assert.deepEqual(t.map((r) => r.position), ['001', '005', '008']);
  assert.deepEqual(t.map((r) => r.length), ['4', '3', '1']);
  assert.deepEqual(t.map((r) => r.no), ['01', '02', '03']);
  assert.deepEqual(t.map((r) => r.scene), ['01', '02', '01']);
  assert.equal(t[0].bpm, '120.0');
  assert.equal(t[1].bpm, '--');
  assert.equal(t[0].sceneName, 'Alpha');
  assert.equal(t[2].repeat, '1');
});

test('an empty arrangement gives no rows; a missing scene still gets a row', () => {
  assert.deepEqual(arrangerTable([], scenes), []);
  const t = arrangerTable([{ row: 0, scene: 7, pattern: 0, repeats: 1 }], scenes);
  assert.equal(t[0].sceneName, '');
  assert.equal(t[0].length, '1');
});

test('focus index maps a file row to its shown row', () => {
  const rows = [{ row: 3 }, { row: 5 }];
  assert.equal(focusIndexOf(rows, 5), 1);
  assert.equal(focusIndexOf(rows, 9), -1);
  assert.equal(focusIndexOf(rows, null), -1);
});

import { saveRowLive } from '../sp16-ember-pages.js';
test('PROJECT SAVE row: live only with edits, dim while saving and after saved', () => {
  const base = { canSaveTempo: true, editedAny: true, tempoSaving: false, tempoSaved: false };
  assert.equal(saveRowLive(base), true);
  assert.equal(saveRowLive({ ...base, tempoSaving: true }), false);
  assert.equal(saveRowLive({ ...base, tempoSaved: true }), false);
  assert.equal(saveRowLive({ ...base, editedAny: false }), false);
  assert.equal(saveRowLive({ ...base, canSaveTempo: false }), false);
});
