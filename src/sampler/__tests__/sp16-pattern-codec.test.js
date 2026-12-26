import test from 'node:test';
import assert from 'node:assert/strict';
import zlib from 'node:zlib';
import { parseTlv } from '../sp16-scn-writer.js';
import { buildProject, templateScene } from './fixtures/ember-project-builder.js';
import { syntheticProjectTemplate } from './fixtures/synthetic-template.js';
import {
  SP16_PATTERN_BYTES, SP16_PATTERN_RECORD_BYTES, SP16_PATTERN_STEPS, SP16_PATTERN_TRACKS,
  decodePatternCoordinates, extractPatternRecordTemplates, encodePatternCoordinates, patchExistingPattern,
} from '../sp16-pattern-codec.js';

// Synthetic stand-ins: a modern scene 8 whose pattern 0 carries a six-hit groove with mute/solo flag arrays,
// the synthetic full template (pattern 1 of scene 0 has no mute/solo fields), and a blank scene 8 with no pattern.
const GROOVE = [[0, 0], [0, 4], [0, 8], [0, 12], [3, 4], [3, 12]].map(([track, step]) => ({ track, step }));
const SCENE = zlib.inflateSync((await buildProject({ scenes: [{ slot: 8, patterns: [{ index: 0, length: 16, trackMutes: [], trackSolos: [], steps: GROOVE }] }] })).subarray(8));
const FACTORY = zlib.inflateSync((await syntheticProjectTemplate()).subarray(8));
const BLANK = zlib.inflateSync((await buildProject({ scenes: [templateScene(8, { blank: true })] })).subarray(8));
function patternNode(bytes, sceneIndex, patternIndex) {
  return parseTlv(bytes).containerByKey.get(`SceneData${sceneIndex}`).containerByKey.get(`PatternData${patternIndex}`);
}
function readSteps(bytes, sceneIndex = 8, patternIndex = 0) {
  const leaf = patternNode(bytes, sceneIndex, patternIndex).leafByKey.get('Steps');
  return zlib.inflateSync(bytes.subarray(leaf.valueStart, leaf.end));
}
const nativeSteps = readSteps(SCENE);
const offsetOf = (track, step) => (track * 64 + step) * 152;
const templates = extractPatternRecordTemplates(nativeSteps);
function fakeTemplates() {
  const activeRecord = Uint8Array.from({ length: 152 }, (_, i) => (i * 7) & 0xff);
  const emptyRecord = Uint8Array.from({ length: 152 }, (_, i) => (i * 13) & 0xff);
  const a = new DataView(activeRecord.buffer), e = new DataView(emptyRecord.buffer);
  a.setInt32(0, 5, true); a.setInt32(4, 6, true);
  e.setInt32(0, -127, true); e.setInt32(4, -126, true);
  return { activeRecord, emptyRecord };
}

test('synthetic scene pattern coordinates match the groove it was built from', () => {
  assert.equal(SP16_PATTERN_TRACKS, 16);
  assert.equal(SP16_PATTERN_STEPS, 64);
  assert.equal(SP16_PATTERN_RECORD_BYTES, 152);
  assert.equal(SP16_PATTERN_BYTES, 155648);
  assert.deepEqual(decodePatternCoordinates(nativeSteps), [
    { trackIndex: 0, stepIndex: 0 }, { trackIndex: 0, stepIndex: 4 },
    { trackIndex: 0, stepIndex: 8 }, { trackIndex: 0, stepIndex: 12 },
    { trackIndex: 3, stepIndex: 4 }, { trackIndex: 3, stepIndex: 12 },
  ]);
});

test('native template extraction supports a selected event and owns its bytes', () => {
  const chosen = extractPatternRecordTemplates(nativeSteps, { trackIndex: 3, stepIndex: 4 });
  const original = nativeSteps.slice();
  assert.deepEqual(Buffer.from(chosen.activeRecord), nativeSteps.subarray(offsetOf(3, 4), offsetOf(3, 4) + 152));
  assert.deepEqual(Buffer.from(chosen.emptyRecord), nativeSteps.subarray(152, 304));
  chosen.activeRecord.fill(0); chosen.emptyRecord.fill(0);
  assert.deepEqual(nativeSteps, original);
  assert.throws(() => extractPatternRecordTemplates(nativeSteps, { trackIndex: 3 }), /stepIndex/);
  assert.throws(() => extractPatternRecordTemplates(nativeSteps, { trackIndex: 2, stepIndex: 0 }), /active coordinate/);
});

test('encoding relocates only coordinates while preserving all opaque template bytes', () => {
  const source = fakeTemplates();
  const activeOriginal = source.activeRecord.slice(), emptyOriginal = source.emptyRecord.slice();
  const events = [{ trackIndex: 15, stepIndex: 63 }, { trackIndex: 1, stepIndex: 7 }];
  const bytes = encodePatternCoordinates(events, source);
  assert.deepEqual(decodePatternCoordinates(bytes), [events[1], events[0]]);
  for (const event of events) {
    const offset = offsetOf(event.trackIndex, event.stepIndex);
    assert.deepEqual(bytes.subarray(offset + 8, offset + 152), activeOriginal.subarray(8));
  }
  assert.deepEqual(bytes.subarray(0, 152), emptyOriginal);
  assert.deepEqual(source.activeRecord, activeOriginal);
  assert.deepEqual(source.emptyRecord, emptyOriginal);
});

test('native event and empty tails survive generic coordinate encoding', () => {
  const chosen = extractPatternRecordTemplates(nativeSteps, { trackIndex: 3, stepIndex: 4 });
  const bytes = encodePatternCoordinates([{ trackIndex: 5, stepIndex: 9 }], chosen);
  assert.deepEqual(Buffer.from(bytes.subarray(offsetOf(5, 9) + 8, offsetOf(5, 9) + 152)), nativeSteps.subarray(offsetOf(3, 4) + 8, offsetOf(3, 4) + 152));
  assert.deepEqual(Buffer.from(bytes.subarray(0, 152)), nativeSteps.subarray(152, 304));
});

test('empty and fully populated patterns preserve every storage coordinate', () => {
  const blank = encodePatternCoordinates([], templates);
  assert.deepEqual(decodePatternCoordinates(blank), []);
  assert.throws(() => extractPatternRecordTemplates(blank), /active coordinate/);
  const events = Array.from({ length: 1024 }, (_, i) => ({ trackIndex: Math.floor(i / 64), stepIndex: i % 64 }));
  const full = encodePatternCoordinates(events, templates);
  assert.deepEqual(decodePatternCoordinates(full), events);
  assert.throws(() => extractPatternRecordTemplates(full), /empty coordinate/);
});

test('decoder handles byte offsets and ArrayBuffer inputs', () => {
  const bytes = encodePatternCoordinates([{ trackIndex: 2, stepIndex: 3 }], templates);
  const padded = new Uint8Array(bytes.length + 30);
  padded.set(bytes, 17);
  const expected = [{ trackIndex: 2, stepIndex: 3 }];
  assert.deepEqual(decodePatternCoordinates(padded.subarray(17, 17 + bytes.length)), expected);
  assert.deepEqual(decodePatternCoordinates(bytes.buffer), expected);
});

test('malformed coordinate inputs fail instead of wrapping, duplicating, or guessing', () => {
  const invalid = [null, {}, 'events', [null], new Array(1), [{ trackIndex: -1, stepIndex: 0 }],
    [{ trackIndex: 16, stepIndex: 0 }], [{ trackIndex: '1', stepIndex: 0 }],
    [{ trackIndex: 0, stepIndex: -1 }], [{ trackIndex: 0, stepIndex: 64 }], [{ trackIndex: 0, stepIndex: 1.5 }],
    [{ trackIndex: 0, stepIndex: 0 }, { trackIndex: 0, stepIndex: 0 }],
    Array.from({ length: 1025 }, () => ({ trackIndex: 0, stepIndex: 0 }))];
  for (const events of invalid) assert.throws(() => encodePatternCoordinates(events, templates));
  for (const bytes of [null, [], new Uint8Array(1), new Uint8Array(155649)]) assert.throws(() => decodePatternCoordinates(bytes));
  const wrong = encodePatternCoordinates([], templates);
  new DataView(wrong.buffer).setInt32(0, 0, true);
  assert.throws(() => decodePatternCoordinates(wrong), /unrecognized coordinates/);
});

test('invalid active and empty templates fail without assuming event semantics', () => {
  for (const key of ['activeRecord', 'emptyRecord']) {
    assert.throws(() => encodePatternCoordinates([], { ...templates, [key]: new Uint8Array(151) }), /152 bytes/);
  }
  assert.throws(() => encodePatternCoordinates([], { activeRecord: templates.emptyRecord, emptyRecord: templates.emptyRecord }), /trackIndex/);
  assert.throws(() => encodePatternCoordinates([], { activeRecord: templates.activeRecord, emptyRecord: templates.activeRecord }), /-127\/-126/);
});

test('patch existing modern scene pattern, remove prior coordinates, and clear both flag arrays', async () => {
  const original = SCENE.slice();
  const before = patternNode(SCENE, 8, 0);
  // Prove the writer clears active flags instead of merely preserving defaults.
  const input = SCENE.slice();
  input[before.leafByKey.get('TrackMutes').valueStart + 4] = 0x02;
  input[before.leafByKey.get('TrackSolos').valueStart + 4] = 0x02;
  const events = [{ trackIndex: 10, stepIndex: 31 }];
  const bytes = await patchExistingPattern(input, { sceneIndex: 8, patternIndex: 0, lengthSteps: 32, events, template: templates });
  const after = patternNode(bytes, 8, 0);
  assert.equal(after.leafByKey.get('Length').value, 32);
  assert.deepEqual(decodePatternCoordinates(readSteps(bytes)), events);
  for (const key of ['TrackMutes', 'TrackSolos']) {
    const field = after.leafByKey.get(key);
    const payload = bytes.subarray(field.valueStart, field.end);
    assert.deepEqual(Array.from(payload.subarray(0, 2)), [1, 16]);
    for (let index = 0; index < 16; index += 1) assert.deepEqual(Array.from(payload.subarray(2 + index * 3, 5 + index * 3)), [1, 1, 3]);
  }
  assert.deepEqual(Array.from(bytes.subarray(0, after.keyStart)), Array.from(input.subarray(0, before.keyStart)));
  assert.deepEqual(Array.from(bytes.subarray(after.end)), Array.from(input.subarray(before.end)));
  assert.deepEqual(SCENE, original);
});

test('patch old native pattern without inventing absent mute/solo fields', async () => {
  const bytes = await patchExistingPattern(FACTORY, { sceneIndex: 0, patternIndex: 1, lengthSteps: 4, events: [{ trackIndex: 0, stepIndex: 0 }], template: templates });
  assert.deepEqual(patternNode(bytes, 0, 1).leaves.map((leaf) => leaf.key), ['Steps', 'Length']);
  assert.deepEqual(decodePatternCoordinates(readSteps(bytes, 0, 1)), [{ trackIndex: 0, stepIndex: 0 }]);
});

test('patch rejects missing patterns, mismatched scene suffixes, durations and event ranges', async () => {
  const options = { sceneIndex: 8, patternIndex: 0, lengthSteps: 16, events: [], template: templates };
  await assert.rejects(patchExistingPattern(BLANK, options), /existing PatternData0/);
  await assert.rejects(patchExistingPattern(SCENE, { ...options, sceneIndex: 0 }), /existing SceneData0/);
  await assert.rejects(patchExistingPattern(SCENE, { ...options, patternIndex: 15 }), /existing PatternData15/);
  for (const lengthSteps of [0, 3, 65, '16', 16.5]) await assert.rejects(patchExistingPattern(SCENE, { ...options, lengthSteps }), /lengthSteps/);
  await assert.rejects(patchExistingPattern(SCENE, { ...options, events: [{ trackIndex: 0, stepIndex: 16 }] }), /inside the pattern length/);
});

test('patch refuses an unknown modern boolean-list shape', async () => {
  const input = SCENE.slice();
  const flags = patternNode(input, 8, 0).leafByKey.get('TrackMutes');
  input[flags.valueStart + 1] = 15;
  await assert.rejects(patchExistingPattern(input, { sceneIndex: 8, patternIndex: 0, lengthSteps: 16, events: [], template: templates }), /16 native boolean/);
});
