// SP-16 slice codec boundaries (T9): encode / decode at 0, 2^21 - 1, 2^21, 32 s, 0xffffff and with flag bits set, and the vendored ember
// parameter codec (unpackParam / packParam) read against the same words. Synthetic records only.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SP16_SLICE_MAX_PAYLOAD, SP16_SLICE_HIGH_UNIT, Sp16SliceError, decodeSliceTrigger, encodeSliceTrigger, isPlainSliceSlots, sliceWindow, validateSliceGrid,
} from '../sp16-slice-codec.js';
import { wordsWithLock, eventWithLock, cleanLockOp } from '../sp16-step-lock-edit.js';
import { decodePatternEvents, SP16_PATTERN_BYTES } from '../sp16-pattern-codec.js';
import {
  emptyStepWords, setStep, stepToBytes, stepFromBytes, packParam, unpackParam, defaultParamWord, STEP_BYTES,
} from '../ember/pattern/step-word.mjs';

const EXP = { sliceMode: 'experimental' };
const SECONDS_32 = 32 * 44100;
const view = (rec) => new DataView(rec.buffer, rec.byteOffset, rec.byteLength);
const plain = () => stepToBytes(setStep(3, 7), new Uint8Array(STEP_BYTES)); // a set step: w4/w5/w6 hold the default 0x3f800001/2/3
const word = (rec, i) => view(rec).getUint32(i * 4, true);
/** The slot word the codec writes for `payload` in the upper 24 bits and `id` in the low byte (independent arithmetic, no codec call). */
const slotWord = (payload, id) => payload * 256 + id;
/** The [low, high] parts the encoder writes for a frame position: unsplit below 2^21, else low = position mod 32 s, high = whole 32 s units. */
const split = (frames) => (frames < 2 ** 21 ? [frames, 0] : [frames % SECONDS_32, Math.floor(frames / SECONDS_32)]);

/** The boundary payloads: both ends of the codec's range plus the edges where the vendored 22-bit signed read changes meaning. */
const PAYLOADS = [
  ['0', 0],
  ['1', 1],
  ['2^21 - 1', 2 ** 21 - 1],
  ['2^21', 2 ** 21],
  ['32 s less one frame', SECONDS_32 - 1],
  ['32 s', SECONDS_32],
  ['2^22 - 1', 2 ** 22 - 1],
  ['2^22', 2 ** 22],
  ['0xffffff', SP16_SLICE_MAX_PAYLOAD],
];

test('constants: 24-bit payload ceiling and the 32 s unit at 44.1 kHz', () => {
  assert.equal(SP16_SLICE_MAX_PAYLOAD, 0xffffff);
  assert.equal(SP16_SLICE_HIGH_UNIT, 1411200);
});

for (const [name, payload] of PAYLOADS) {
  test(`encode / decode at ${name}`, () => {
    const length = Math.max(1, payload);
    const rec = encodeSliceTrigger(plain(), { startFrame: payload, lengthFrames: length }, EXP);
    // written words: start, start copy and length, id in the low byte, the low part above it; a high part (2^21 and up) in w19 / w20 / w21
    const template = plain();
    const [lowS, highS] = split(payload); const [lowL, highL] = split(length);
    assert.equal(word(rec, 4), slotWord(lowS, 1));
    assert.equal(word(rec, 5), slotWord(lowS, 2));
    assert.equal(word(rec, 6), slotWord(lowL, 3));
    assert.equal(word(rec, 19), highS ? slotWord(highS, 0x10) : word(template, 19));
    assert.equal(word(rec, 20), highS ? slotWord(highS, 0x11) : word(template, 20));
    assert.equal(word(rec, 21), highL ? slotWord(highL, 0x12) : word(template, 21));
    assert.deepEqual(decodeSliceTrigger(rec), { startFrame: payload, lengthFrames: length });
    // every other byte of the template is copied untouched, and the template itself is not mutated
    assert.deepEqual([...rec.subarray(0, 16)], [...template.subarray(0, 16)]);
    assert.deepEqual([...rec.subarray(28, 76)], [...template.subarray(28, 76)]);
    assert.deepEqual([...rec.subarray(88)], [...template.subarray(88)]);
    assert.equal(isPlainSliceSlots(template), true);
    assert.equal(isPlainSliceSlots(rec), false);
  });
}

test('the high part is written only from 2^21: a smaller position leaves w19 / w20 / w21 untouched', () => {
  const template = plain();
  for (const [, payload] of PAYLOADS) {
    const rec = encodeSliceTrigger(template, { startFrame: payload, lengthFrames: Math.max(1, payload) }, EXP);
    for (const i of [19, 20, 21]) assert.equal(word(rec, i) === word(template, i), payload < 2 ** 21, `${payload}: word ${i}`);
  }
  // a template whose high slots are not the defaults is refused once a high part is needed
  const odd = plain();
  view(odd).setInt32(76, packParam(0x10, 7), true);
  assert.doesNotThrow(() => encodeSliceTrigger(odd, { startFrame: 2 ** 21 - 1, lengthFrames: 1 }, EXP));
  assert.throws(() => encodeSliceTrigger(odd, { startFrame: 2 ** 21, lengthFrames: 1 }, EXP), (e) => e.code === 'slice-template-not-plain');
});

test('decode past 32 s: the high part adds whole units to the low part', () => {
  for (const high of [1, 2, 5]) {
    const rec = plain();
    const v = view(rec);
    v.setUint32(16, slotWord(1000, 1), true); v.setUint32(20, slotWord(1000, 2), true); v.setUint32(24, slotWord(500, 3), true);
    v.setInt32(76, packParam(0x10, high), true); v.setInt32(80, packParam(0x11, high), true);
    assert.deepEqual(decodeSliceTrigger(rec), { startFrame: 1000 + high * SECONDS_32, lengthFrames: 500 });
  }
  // the low part at its 22-bit signed ceiling plus a high part still adds (no wrap)
  const rec = plain();
  const v = view(rec);
  v.setUint32(16, slotWord(2 ** 21 - 1, 1), true); v.setUint32(20, slotWord(2 ** 21 - 1, 2), true); v.setUint32(24, slotWord(1, 3), true);
  v.setInt32(76, packParam(0x10, 1), true); v.setInt32(80, packParam(0x11, 1), true);
  assert.deepEqual(decodeSliceTrigger(rec), { startFrame: 2 ** 21 - 1 + SECONDS_32, lengthFrames: 1 });
});

test('decode: a negative high part that drives the start below zero is unrecognized; a high part on the length alone is read', () => {
  const rec = plain();
  const v = view(rec);
  v.setUint32(16, slotWord(10, 1), true); v.setUint32(20, slotWord(10, 2), true); v.setUint32(24, slotWord(10, 3), true);
  v.setInt32(76, packParam(0x10, -1), true); v.setInt32(80, packParam(0x11, -1), true);
  assert.equal(decodeSliceTrigger(rec), undefined);
  const lenOnly = plain();
  const w = view(lenOnly);
  w.setUint32(16, slotWord(10, 1), true); w.setUint32(20, slotWord(10, 2), true); w.setUint32(24, slotWord(10, 3), true);
  w.setInt32(84, packParam(0x12, 3), true);
  assert.deepEqual(decodeSliceTrigger(lenOnly), { startFrame: 10, lengthFrames: 10 + 3 * SECONDS_32 });
});

test('decode with flag bits set on the low slot words: unrecognized (a frame offset never carries flags)', () => {
  // a parameter word carries two flag bits at 30..31; the old reading folded them into a 24-bit offset
  for (const flags of [1, 2, 3]) {
    const rec = plain();
    const v = view(rec);
    v.setInt32(16, packParam(1, 1234, flags), true); v.setInt32(20, packParam(2, 1234, flags), true); v.setInt32(24, packParam(3, 99, flags), true);
    assert.equal(decodeSliceTrigger(rec), undefined, `flags ${flags}`);
  }
  // flags on the high part words are ignored (the 22-bit value is read, bits 30..31 dropped)
  const rec = plain();
  const v = view(rec);
  v.setUint32(16, slotWord(500, 1), true); v.setUint32(20, slotWord(500, 2), true); v.setUint32(24, slotWord(500, 3), true);
  v.setInt32(76, packParam(0x10, 1, 3), true); v.setInt32(80, packParam(0x11, 1, 2), true);
  assert.deepEqual(decodeSliceTrigger(rec), { startFrame: 500 + SECONDS_32, lengthFrames: 500 });
});

test('decode: unrecognized shapes return undefined, a plain record returns null', () => {
  const rec = plain();
  assert.equal(decodeSliceTrigger(rec), null);
  const bad = plain();
  view(bad).setUint32(16, slotWord(100, 1), true); // start only: the copy and length are still defaults
  assert.equal(decodeSliceTrigger(bad), undefined);
  const mismatch = encodeSliceTrigger(plain(), { startFrame: 100, lengthFrames: 50 }, EXP);
  view(mismatch).setUint32(20, slotWord(101, 2), true);
  assert.equal(decodeSliceTrigger(mismatch), undefined, 'start and its copy disagree');
  const wrongId = encodeSliceTrigger(plain(), { startFrame: 100, lengthFrames: 50 }, EXP);
  view(wrongId).setUint32(24, slotWord(50, 4), true);
  assert.equal(decodeSliceTrigger(wrongId), undefined, 'length slot id');
});

test('encode refuses: no experimental flag, out of range, fractional, zero length, a non-plain template, a wrong-size record', () => {
  const t = plain();
  assert.throws(() => encodeSliceTrigger(t, { startFrame: 0, lengthFrames: 1 }, {}), (e) => e instanceof Sp16SliceError && e.code === 'slice-encoding-unverified');
  assert.throws(() => encodeSliceTrigger(t, { startFrame: 0, lengthFrames: 1 }, { sliceMode: 'on' }), (e) => e.code === 'slice-encoding-unverified');
  for (const [s, l] of [[-1, 1], [0xffffff + 1, 1], [0, 0xffffff + 1], [1.5, 1], [0, 1.5], [Number.NaN, 1], [0, Number.POSITIVE_INFINITY]]) {
    assert.throws(() => encodeSliceTrigger(t, { startFrame: s, lengthFrames: l }, EXP), RangeError, `${s} / ${l}`);
  }
  assert.throws(() => encodeSliceTrigger(t, { startFrame: 0, lengthFrames: 0 }, EXP), /at least 1/);
  assert.throws(() => encodeSliceTrigger(t, { startFrame: '5', lengthFrames: 1 }, EXP), RangeError);
  assert.throws(() => encodeSliceTrigger(t, undefined, EXP), RangeError);
  const sliced = encodeSliceTrigger(t, { startFrame: 5, lengthFrames: 5 }, EXP);
  assert.throws(() => encodeSliceTrigger(sliced, { startFrame: 6, lengthFrames: 6 }, EXP), (e) => e.code === 'slice-template-not-plain');
  assert.throws(() => encodeSliceTrigger(new Uint8Array(151), { startFrame: 0, lengthFrames: 1 }, EXP), TypeError);
  assert.throws(() => encodeSliceTrigger([...t], { startFrame: 0, lengthFrames: 1 }, EXP), TypeError);
});

// ── ember parameter codec vs the slice codec (the same 32-bit word read two ways) ──

test('ember unpackParam vs slice codec: the low word reads the same both ways at every position', () => {
  for (const [name, payload] of PAYLOADS) {
    const rec = encodeSliceTrigger(plain(), { startFrame: payload, lengthFrames: Math.max(1, payload) }, EXP);
    const w = word(rec, 4) | 0;
    const p = unpackParam(w);
    assert.equal(p.id, 1, name);
    // ember: 22-bit signed value in bits 8..29, flags in bits 30..31
    assert.equal(p.value, split(payload)[0], `${name}: ember value`);
    assert.equal(p.flags, 0, `${name}: ember flags`);
    // the slice codec's own read of the same word
    assert.equal(decodeSliceTrigger(rec).startFrame, payload, `${name}: slice start`);
    // ember packParam rebuilds the identical word from what unpackParam saw
    assert.equal(packParam(p.id, p.value, p.flags), w, `${name}: packParam round trip`);
  }
  // below 2^21 both readings agree on the number
  for (const payload of [0, 1, 4410, 2 ** 21 - 1]) {
    const p = unpackParam(word(encodeSliceTrigger(plain(), { startFrame: payload, lengthFrames: 1 }, EXP), 4) | 0);
    assert.equal(p.value, payload);
    assert.equal(p.flags, 0);
  }
});

test('ember reads an unsplit offset of 2^21 or more as a negative value, 2^22 or more as flags (why the encoder splits from 2^21)', () => {
  const read = (payload) => unpackParam((payload * 256 + 1) | 0);
  assert.deepEqual(read(2 ** 21 - 1), { id: 1, value: 2 ** 21 - 1, flags: 0 });
  assert.deepEqual(read(2 ** 21), { id: 1, value: -(2 ** 21), flags: 0 });
  assert.deepEqual(read(SECONDS_32), { id: 1, value: SECONDS_32, flags: 0 }, '32 s is still below 2^21');
  assert.deepEqual(read(2 ** 22), { id: 1, value: 0, flags: 1 });
  assert.deepEqual(read(0xffffff), { id: 1, value: -1, flags: 3 });
});

test('the plain defaults are default parameter words of ids 1 / 2 / 3, and ember reads them as a large negative value (pinned)', () => {
  const rec = plain();
  for (const [i, id] of [[4, 1], [5, 2], [6, 3]]) {
    assert.equal(word(rec, i), defaultParamWord(id) >>> 0);
    assert.deepEqual(unpackParam(word(rec, i) | 0), { id, value: 0x3f8000 - 0x400000, flags: 0 });
  }
});

// ── the lock op path (cleanLockOp -> wordsWithLock -> pattern decode) at the boundaries ──

const sliceLock = (value) => ({ op: 'lock', scene: 0, pattern: 0, track: 3, step: 7, kind: 'slice', value });

test('slice lock op: accepts 0..0xffffff start and 1..0xffffff length, refuses the rest', () => {
  for (const [, payload] of PAYLOADS) assert.deepEqual(cleanLockOp(sliceLock({ start: payload, length: Math.max(1, payload) })).value, { start: payload, length: Math.max(1, payload) });
  for (const value of [{ start: -1, length: 1 }, { start: 0, length: 0 }, { start: 0xffffff + 1, length: 1 }, { start: 0, length: 0xffffff + 1 }, { start: 1.5, length: 1 }, {}, 5, 'x']) {
    assert.throws(() => cleanLockOp(sliceLock(value)), (e) => e.code === 'BAD_EDIT', JSON.stringify(value));
  }
  assert.equal(cleanLockOp(sliceLock(null)).value, null);
});

test('slice lock op writes the codec words, the pattern decoder reads the same window back, null returns to the plain defaults', () => {
  for (const [name, payload] of PAYLOADS) {
    const length = Math.max(1, payload);
    const op = cleanLockOp(sliceLock({ start: payload, length }));
    const words = wordsWithLock(setStep(3, 7), op);
    const steps = new Uint8Array(SP16_PATTERN_BYTES);
    for (let i = 0; i < 16 * 64; i += 1) stepToBytes(emptyStepWords(), steps, i * STEP_BYTES);
    stepToBytes(words, steps, (3 * 64 + 7) * STEP_BYTES);
    const [ev] = decodePatternEvents(steps);
    assert.deepEqual(ev.slice, { startFrame: payload, lengthFrames: length }, name);
    assert.equal(ev.sliceUnrecognized, undefined, name);
    // view layer shows the same window
    assert.deepEqual(eventWithLock({ trackIndex: 3, stepIndex: 7 }, op).slice, { startFrame: payload, lengthFrames: length }, name);
    // clearing restores the plain trigger words exactly
    const cleared = wordsWithLock(words, cleanLockOp(sliceLock(null)));
    assert.deepEqual([...cleared], [...setStep(3, 7)], name);
  }
});

test('slice lock over a step that already holds a slice: the old window is replaced, not merged', () => {
  const first = wordsWithLock(setStep(3, 7), cleanLockOp(sliceLock({ start: 5000, length: 700 })));
  const second = wordsWithLock(first, cleanLockOp(sliceLock({ start: 9, length: 3 })));
  assert.deepEqual(decodeSliceTrigger(stepToBytes(second, new Uint8Array(STEP_BYTES))), { startFrame: 9, lengthFrames: 3 });
  assert.deepEqual([...stepFromBytes(stepToBytes(second, new Uint8Array(STEP_BYTES)))].slice(0, 4), [3, 7, 0xf, defaultParamWord(0)]);
});

// ── grids ──

test('validateSliceGrid / sliceWindow: nGrids 2..64, whole-frame cells, the window of every slice tiles the sample', () => {
  assert.equal(validateSliceGrid({ frames: 64, nGrids: 2 }), 32);
  assert.equal(validateSliceGrid({ frames: 64 * 5, nGrids: 64 }), 5);
  for (const g of [{ frames: 64, nGrids: 1 }, { frames: 64, nGrids: 65 }, { frames: 65, nGrids: 2 }, { frames: 64.5, nGrids: 2 }, { frames: 64, nGrids: 2.5 }]) {
    assert.throws(() => validateSliceGrid(g), RangeError, JSON.stringify(g));
  }
  const frames = SECONDS_32 * 2; // a sample past the 32 s boundary
  const windows = Array.from({ length: 16 }, (_, i) => sliceWindow({ sliceIndex: i, frames, nGrids: 16 }));
  assert.equal(windows[0].startFrame, 0);
  assert.equal(windows[15].startFrame + windows[15].lengthFrames, frames);
  windows.forEach((w, i) => i && assert.equal(w.startFrame, windows[i - 1].startFrame + windows[i - 1].lengthFrames));
  assert.throws(() => sliceWindow({ sliceIndex: 16, frames, nGrids: 16 }), RangeError);
  assert.throws(() => sliceWindow({ sliceIndex: -1, frames, nGrids: 16 }), RangeError);
});

// ── bug 12: every slot word must read right as a 22-bit signed parameter (flags 0), so a position past 2^21 is split ──

test('round trip at 2^21 - 1, 2^21 and the max: every slot word reads back through ember unpackParam as a non-negative value with flags 0', () => {
  for (const frames of [2 ** 21 - 1, 2 ** 21, SP16_SLICE_MAX_PAYLOAD]) {
    const rec = encodeSliceTrigger(plain(), { startFrame: frames, lengthFrames: frames }, EXP);
    const part = (i) => unpackParam(word(rec, i) | 0);
    const isDefault = (i) => word(rec, i) === (defaultParamWord(part(i).id) >>> 0); // an unused high slot keeps its no-lock default
    for (const i of [4, 5, 6, 19, 20, 21]) {
      assert.equal(part(i).flags, 0, `${frames}: word ${i} flags`);
      assert.ok(isDefault(i) || part(i).value >= 0, `${frames}: word ${i} value ${part(i).value}`);
    }
    const high = (i) => (isDefault(i) ? 0 : part(i).value);
    assert.equal(part(4).value + high(19) * SECONDS_32, frames, `${frames}: start = low + high x 32 s`);
    assert.equal(part(5).value + high(20) * SECONDS_32, frames, `${frames}: start copy`);
    assert.equal(part(6).value + high(21) * SECONDS_32, frames, `${frames}: length`);
    assert.deepEqual(decodeSliceTrigger(rec), { startFrame: frames, lengthFrames: frames });
  }
});

test('below 2^21 the written bytes are unchanged (no high part); from 2^21 the split matches the device (low < 32 s, high in units of 32 s)', () => {
  const t = plain();
  const low = encodeSliceTrigger(t, { startFrame: 2 ** 21 - 1, lengthFrames: 5 }, EXP);
  assert.equal(word(low, 4), slotWord(2 ** 21 - 1, 1));
  for (const i of [19, 20, 21]) assert.equal(word(low, i), word(t, i), `word ${i}`);
  const hi = encodeSliceTrigger(t, { startFrame: 2 ** 21, lengthFrames: 5 }, EXP);
  assert.equal(word(hi, 4), slotWord(2 ** 21 - SECONDS_32, 1));
  assert.equal(word(hi, 5), slotWord(2 ** 21 - SECONDS_32, 2));
  assert.equal(word(hi, 19) | 0, packParam(0x10, 1));
  assert.equal(word(hi, 20) | 0, packParam(0x11, 1));
  assert.equal(word(hi, 6), slotWord(5, 3), 'a short length stays unsplit');
  assert.equal(word(hi, 21), word(t, 21));
});

test('decode: a low slot word with a negative 22-bit value or flag bits set is unrecognized, not read as a huge offset', () => {
  for (const payload of [2 ** 21, 2 ** 22, 0xffffff]) { // what the old encoder wrote unsplit
    const rec = plain();
    const v = view(rec);
    v.setUint32(16, slotWord(payload, 1), true); v.setUint32(20, slotWord(payload, 2), true); v.setUint32(24, slotWord(10, 3), true);
    assert.equal(decodeSliceTrigger(rec), undefined, String(payload));
  }
});
