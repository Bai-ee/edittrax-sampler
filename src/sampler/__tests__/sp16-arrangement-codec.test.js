import test from 'node:test';
import assert from 'node:assert/strict';
import zlib from 'node:zlib';
import { parseTlv } from '../sp16-scn-writer.js';
import { buildProject, templateScene } from './fixtures/ember-project-builder.js';
import { syntheticProjectTemplate } from './fixtures/synthetic-template.js';
import {
  SP16_ARRANGEMENT_CAPACITY, SP16_ARRANGEMENT_ROW_BYTES, SP16_ARRANGEMENT_BYTES,
  decodeArrangementSections, encodeArrangementSections, patchArrangement,
} from '../sp16-arrangement-codec.js';

const row = (overrides = {}) => ({ sceneIndex: 0, patternIndex: 0, repeats: 1, bpm: 0, ...overrides });
// A synthetic 51-row arrangement: row 0 sets 125 BPM, a few rows repeat or change scene/tempo; every other row is scene 0 pattern 0.
const ROWS_51 = Array.from({ length: 51 }, () => row());
Object.assign(ROWS_51[0], { bpm: 125 });
Object.assign(ROWS_51[2], { patternIndex: 2, repeats: 2 });
Object.assign(ROWS_51[14], { patternIndex: 12, repeats: 4 });
Object.assign(ROWS_51[18], { sceneIndex: 1, patternIndex: 15, bpm: 128 });
Object.assign(ROWS_51[50], { sceneIndex: 2, patternIndex: 15 });
const FACTORY = zlib.inflateSync((await syntheticProjectTemplate({ arrangement: ROWS_51 })).subarray(8));
const SCENE = zlib.inflateSync((await buildProject({ scenes: [templateScene(0, { blank: true })] })).subarray(8));
const nativeRoot = parseTlv(FACTORY);
const nativeArrangement = nativeRoot.containerByKey.get('ArrangementData0');
const nativeSectionsLeaf = nativeArrangement.leafByKey.get('Sections');
const nativeSections = zlib.inflateSync(FACTORY.subarray(nativeSectionsLeaf.valueStart, nativeSectionsLeaf.end));

test('populated arranger decodes to its 51 rows and tempo changes', () => {
  assert.equal(nativeSections.length, 7992);
  assert.equal(SP16_ARRANGEMENT_CAPACITY, 999);
  assert.equal(SP16_ARRANGEMENT_ROW_BYTES, 8);
  assert.equal(SP16_ARRANGEMENT_BYTES, 7992);
  const length = nativeArrangement.leafByKey.get('length').value;
  assert.equal(length, 51);
  const rows = decodeArrangementSections(nativeSections, { length });
  assert.equal(rows.length, 51);
  assert.deepEqual(rows[0], row({ bpm: 125 }));
  assert.deepEqual(rows[2], row({ patternIndex: 2, repeats: 2 }));
  assert.deepEqual(rows[14], row({ patternIndex: 12, repeats: 4 }));
  assert.deepEqual(rows[18], row({ sceneIndex: 1, patternIndex: 15, bpm: 128 }));
  assert.deepEqual(rows[50], row({ sceneIndex: 2, patternIndex: 15 }));
});

test('Sections payload survives decode/re-encode byte for byte', () => {
  const rows = decodeArrangementSections(nativeSections);
  assert.equal(rows.length, 999);
  assert.deepEqual(rows[51], row());
  assert.deepEqual(Buffer.from(encodeArrangementSections(rows)), nativeSections);
});

test('encoder emits native little-endian row bytes and native unused defaults', () => {
  const bytes = encodeArrangementSections([row({ bpm: 125 }), row({ sceneIndex: 1, patternIndex: 15, repeats: 4, bpm: 128 })]);
  assert.equal(Buffer.from(bytes.subarray(0, 16)).toString('hex'), '000001000000fa42010f040000000043');
  assert.deepEqual(decodeArrangementSections(bytes, { length: 3 }), [row({ bpm: 125 }), row({ sceneIndex: 1, patternIndex: 15, repeats: 4, bpm: 128 }), row()]);
  assert.deepEqual(Buffer.from(bytes.subarray(16, 24)), nativeSections.subarray(51 * 8, 52 * 8));
});

test('empty arrangement retains native storage defaults and decodes with length zero', () => {
  const bytes = encodeArrangementSections([]);
  assert.deepEqual(decodeArrangementSections(bytes, { length: 0 }), []);
  assert.deepEqual(decodeArrangementSections(bytes), Array.from({ length: 999 }, () => row()));
});

test('decoder honors a subarray byte offset and supports ArrayBuffer inputs', () => {
  const bytes = encodeArrangementSections([row({ sceneIndex: 15, patternIndex: 15, bpm: 123.456 })]);
  const padded = new Uint8Array(bytes.length + 20);
  padded.set(bytes, 11);
  const expected = [row({ sceneIndex: 15, patternIndex: 15, bpm: Math.fround(123.456) })];
  assert.deepEqual(decodeArrangementSections(padded.subarray(11, 11 + bytes.length), { length: 1 }), expected);
  assert.deepEqual(decodeArrangementSections(bytes.buffer, { length: 1 }), expected);
});

test('encoder defaults to observed repeats while decoder reads native uint16 values', () => {
  assert.throws(() => encodeArrangementSections([row({ repeats: 5 })]), /repeats/);
  const bytes = encodeArrangementSections([row({ repeats: 65535 })], { maxRepeats: 65535 });
  assert.deepEqual(decodeArrangementSections(bytes, { length: 1 }), [row({ repeats: 65535 })]);
  for (const maxRepeats of [0, -1, 65536, 4.5, '4', NaN]) {
    assert.throws(() => encodeArrangementSections([], { maxRepeats }), /maxRepeats/);
  }
});

test('invalid row fields cannot silently wrap, truncate, or change BPM into inheritance', () => {
  const invalid = [
    { sceneIndex: -1 }, { sceneIndex: 16 }, { sceneIndex: '1' },
    { patternIndex: -1 }, { patternIndex: 16 }, { patternIndex: 1.1 },
    { repeats: 0 }, { repeats: -1 }, { repeats: 1.1 }, { repeats: '1' },
    { bpm: -1 }, { bpm: NaN }, { bpm: Infinity }, { bpm: '124' },
    { bpm: 1e100 }, { bpm: 1e-100 },
  ];
  for (const fields of invalid) assert.throws(() => encodeArrangementSections([row(fields)]));
  for (const rows of [null, {}, 'song', [null], new Array(1)]) assert.throws(() => encodeArrangementSections(rows));
  assert.throws(() => encodeArrangementSections(Array.from({ length: 1000 }, () => row())), /row count/);
});

test('decoder rejects invalid fixed extents, active counts, or unsafe native values', () => {
  for (const bytes of [new Uint8Array(), new Uint8Array(7991), new Uint8Array(7993), [], null]) {
    assert.throws(() => decodeArrangementSections(bytes));
  }
  const bytes = encodeArrangementSections([row()]);
  for (const length of [-1, 1000, 1.5, '1', NaN]) assert.throws(() => decodeArrangementSections(bytes, { length }));
  const corrupt = bytes.slice();
  corrupt[0] = 16;
  assert.throws(() => decodeArrangementSections(corrupt, { length: 1 }), /sceneIndex/);
  const view = new DataView(bytes.buffer);
  view.setFloat32(4, Infinity, true);
  assert.throws(() => decodeArrangementSections(bytes, { length: 1 }), /bpm/);
});

test('patching a full project changes only arrangement length and compressed Sections', async () => {
  const original = FACTORY.slice();
  const rows = [row({ sceneIndex: 1, patternIndex: 3, repeats: 2, bpm: 124 }), row({ sceneIndex: 2, patternIndex: 4, bpm: 0 })];
  const result = await patchArrangement(FACTORY, { rows });
  assert.deepEqual(FACTORY, original, 'input remains untouched');
  const parsed = parseTlv(result);
  const target = parsed.containerByKey.get('ArrangementData0');
  assert.equal(target.leafByKey.get('length').value, 2);
  const field = target.leafByKey.get('Sections');
  assert.equal(field.type, 8);
  assert.equal(field.end - field.valueStart, new DataView(result.buffer).getUint16(field.fieldStart + 1, true) - 1);
  const inflated = zlib.inflateSync(result.subarray(field.valueStart, field.end));
  assert.deepEqual(decodeArrangementSections(inflated, { length: 2 }), rows);
  assert.deepEqual(Array.from(result.subarray(0, target.keyStart)), Array.from(FACTORY.subarray(0, nativeArrangement.keyStart)));
  assert.deepEqual(Array.from(result.subarray(target.end)), Array.from(FACTORY.subarray(nativeArrangement.end)));
  assert.equal(parsed.leafByKey.get('bPlayArrangement').value, nativeRoot.leafByKey.get('bPlayArrangement').value, 'does not imply song-mode persistence');
});

test('patch rejects a scene-only blob and does not invent project arrangement state', async () => {
  await assert.rejects(patchArrangement(SCENE, { rows: [row()] }), /ArrangementData0/);
  await assert.rejects(patchArrangement(FACTORY, { rows: [row({ repeats: 5 })] }), /repeats/);
});
