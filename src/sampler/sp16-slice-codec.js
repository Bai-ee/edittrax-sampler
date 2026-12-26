// SP-16 slice-trigger codec. EXPERIMENTAL: the encoding is INFERRED from the
// device saves and has not been played on hardware.
//
// Observed: a 152-byte step record is int32 track, int32 step, then uint32
// parameter slots w2..w37. On SAMPLE tracks whose SliceData.nGrids > 1, slots
// w4/w5/w6 hold (payload << 8) | slotIdx with slotIdx 1/2/3 (the low byte of the
// plain-trigger default 0x3f800001/2/3) and payload = frame offset (start,
// start, length) into the pad's sample. Every other slot is copied untouched
// from the supplied plain trigger record: we never invent unknown slots.
//
// Long samples (device saves): a frame position past 32 s is split. The low
// part stays in w4/w5/w6, the high part sits in w19/w20/w21 (ids 0x10/0x11/0x12,
// value << 8 | id, 22-bit signed) and counts units of 32 s at 44.1 kHz
// (1411200 frames). Evidence: device-saved slice steps whose low part + 1411200
// lands exactly on the pad's own SliceData grid points (9 of 9 checked).
// Every slot is a parameter word (22-bit signed value, 2 flag bits), so the low
// part must stay below 2^21. Our encoder writes a position below 2^21 unsplit
// (as it always has) and splits one at 2^21 or more into low = position mod
// 1411200, high = whole units. The device saves seen split from 32 s (1411200)
// with a high part of 1; high parts of 2 or more are extrapolated.
//
// Writing anything here needs the caller to pass sliceMode: 'experimental'.

import { STEP_RECORD_BYTES } from './sp16-format/constants.js';
import { SLICE_DEFAULT_WORDS, SLICE_HIGH_IDS, SLICE_HIGH_OFFSETS, SLICE_LOW_OFFSETS } from './sp16-format/enums.js';
import { defaultParamWord, packParam } from './ember/pattern/step-word.mjs';

export const SP16_SLICE_MODE = 'experimental';
export const SP16_SLICE_MAX_PAYLOAD = 0xffffff; // largest frame position the encoder accepts (about 380 s at 44.1 kHz)
const SLOT = SLICE_LOW_OFFSETS; // byte offsets inside the 152-byte record
const DEFAULT_SLOTS = SLICE_DEFAULT_WORDS;
const HIGH_SLOT = SLICE_HIGH_OFFSETS; // w19/w20/w21, ids 0x10/0x11/0x12
const [HIGH_ID_START, HIGH_ID_START_COPY, HIGH_ID_LENGTH] = SLICE_HIGH_IDS;
export const SP16_SLICE_HIGH_UNIT = 1411200; // frames per high-part unit: 32 s at 44.1 kHz (a position past 32 s is split into a high part)
const LOW_LIMIT = 1 << 21; // a low part must stay a positive 22-bit signed value

export class Sp16SliceError extends Error {
  constructor(code, message) { super(`${code}: ${message}`); this.name = 'Sp16SliceError'; this.code = code; }
}

/** Throws 'slice-encoding-unverified' unless the explicit experimental flag is set. */
export function assertSliceModeEnabled(sliceMode) {
  if (sliceMode !== SP16_SLICE_MODE) {
    throw new Sp16SliceError('slice-encoding-unverified',
      'per-step slice start/length encoding is inferred from device saves and unproven; pass sliceMode: "experimental" to write it');
  }
}

const viewOf = (record) => new DataView(record.buffer, record.byteOffset, record.byteLength);

/** True when w4..w6 are the plain-trigger default sentinels (no slice selection). */
export function isPlainSliceSlots(record) {
  const v = viewOf(record);
  return [SLOT.start, SLOT.startCopy, SLOT.length].every((o, i) => v.getUint32(o, true) === DEFAULT_SLOTS[i]);
}

/**
 * Return a COPY of a plain trigger record with start/length written. The
 * template record must carry the default slice slots (otherwise it is not a
 * plain trigger and nothing is guessed).
 */
export function encodeSliceTrigger(record, { startFrame, lengthFrames } = {}, { sliceMode } = {}) {
  assertSliceModeEnabled(sliceMode);
  if (!(record instanceof Uint8Array) || record.length !== STEP_RECORD_BYTES) throw new TypeError('slice record must be a 152-byte Uint8Array');
  for (const [label, value] of [['startFrame', startFrame], ['lengthFrames', lengthFrames]]) {
    if (!Number.isInteger(value) || value < 0 || value > SP16_SLICE_MAX_PAYLOAD) throw new RangeError(
      `${label} must be an integer from 0 to ${SP16_SLICE_MAX_PAYLOAD}`);
  }
  if (lengthFrames < 1) throw new RangeError('lengthFrames must be at least 1');
  if (!isPlainSliceSlots(record)) throw new Sp16SliceError('slice-template-not-plain',
    'the trigger template does not carry the default slice slots; refusing to overwrite unknown parameters');
  const out = new Uint8Array(record);
  const v = viewOf(out);
  const writes = [[SLOT.start, 1, HIGH_SLOT.start, HIGH_ID_START, startFrame], [SLOT.startCopy, 2, HIGH_SLOT.startCopy, HIGH_ID_START_COPY,
    startFrame], [SLOT.length, 3, HIGH_SLOT.length, HIGH_ID_LENGTH, lengthFrames]];
  for (const [lowAt, lowId, highAt, highId, frames] of writes) {
    const high = frames < LOW_LIMIT ? 0 : Math.floor(frames / SP16_SLICE_HIGH_UNIT);
    v.setInt32(lowAt, packParam(lowId, frames - high * SP16_SLICE_HIGH_UNIT), true);
    if (!high) continue;
    if (v.getInt32(highAt, true) !== defaultParamWord(highId)) throw new Sp16SliceError('slice-template-not-plain',
      'the trigger template does not carry the default high-part slots; refusing to overwrite unknown parameters');
    v.setInt32(highAt, packParam(highId, high), true);
  }
  return out;
}

/** Low part of a slot word (bits 8..28), or null when its 22-bit value is negative (bit 29) or it carries flag bits (30..31). */
const lowPart = (w) => (w >>> 29 ? null : w >>> 8);

/** High part of a split frame position: 0 when the slot holds its default word, null when it is not a high-part word. */
function highPart(v, offset, id) {
  if (offset + 4 > v.byteLength) return 0;
  const w = v.getUint32(offset, true);
  if (w === ((0x3f800000 | id) >>> 0)) return 0;
  if ((w & 0xff) !== id) return null;
  const value = (w >>> 8) & 0x3fffff;
  return value & 0x200000 ? value - 0x400000 : value; // 22-bit signed, like every parameter word
}

/** Decode the slice window of a record, or null for a plain (whole-sample) trigger. Frames = low part + high part x SP16_SLICE_HIGH_UNIT. */
export function decodeSliceTrigger(record) {
  const v = viewOf(record);
  const a = v.getUint32(SLOT.start, true); const b = v.getUint32(SLOT.startCopy, true); const c = v.getUint32(SLOT.length, true);
  if (isPlainSliceSlots(record)) return null;
  if ((a & 0xff) !== 1 || (b & 0xff) !== 2 || (c & 0xff) !== 3) return undefined; // unrecognized
  const ha = highPart(v, HIGH_SLOT.start, HIGH_ID_START); const hb = highPart(v, HIGH_SLOT.startCopy,
    HIGH_ID_START_COPY); const hc = highPart(v, HIGH_SLOT.length, HIGH_ID_LENGTH);
  if (ha === null || hb === null || hc === null) return undefined;
  const la = lowPart(a); const lb = lowPart(b); const lc = lowPart(c);
  if (la === null || lb === null || lc === null) return undefined;
  const startFrame = la + ha * SP16_SLICE_HIGH_UNIT;
  if (startFrame !== lb + hb * SP16_SLICE_HIGH_UNIT || startFrame < 0) return undefined;
  const lengthFrames = lc + hc * SP16_SLICE_HIGH_UNIT;
  return { startFrame, lengthFrames };
}

/** nGrids must give an integer cell size; grids are uniform over the pad's sample. */
export function validateSliceGrid({ frames, nGrids }) {
  if (!Number.isInteger(nGrids) || nGrids < 2 || nGrids > 64) throw new RangeError('nGrids must be an integer from 2 to 64');
  if (!Number.isInteger(frames) || frames % nGrids !== 0) throw new RangeError(`pad has ${frames} frames, not a whole multiple of ${nGrids} grids`);
  return frames / nGrids;
}

/** Frame window of slice `sliceIndex` on a uniform grid. */
export function sliceWindow({ sliceIndex, frames, nGrids }) {
  const cell = validateSliceGrid({ frames, nGrids });
  if (!Number.isInteger(sliceIndex) || sliceIndex < 0 || sliceIndex >= nGrids) throw new RangeError(`sliceIndex ${sliceIndex} outside 0..${nGrids - 1}`);
  return { startFrame: sliceIndex * cell, lengthFrames: cell };
}
