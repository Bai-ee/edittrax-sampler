// SP-16 step lock edit: per-step PITCH and SLICE locks as ops in the shared edit list (sp16-pattern-edit.js routes them here).
//
//   { op: 'lock', scene, pattern, track, step, kind: 'pitch', value }   value = cents -2400..2400, null removes the lock (word 3, id 0)
//   { op: 'lock', scene, pattern, track, step, kind: 'slice', value }   value = { start, length } in file frames, null = the pad's own region
//   { op: 'lock', scene, pattern, track, step, kind: <raw>, value }     kind = hold | stepOffset | retrigCount | retrigSpeed | volume | pan | send
//                                                                       (the reader's STEP_LOCK ids), value = the raw stored value, null removes it
//   { op: 'lock', scene, pattern, track, step, kind: 'trig', value }    value = word 2 trigger flags 1..15 (HALF / PARAM), null = FULL (0xF)
//
// The raw kinds and 'trig' exist so a pattern paste carries every lock the reader decodes (sp16-pattern-copy.js); their meaning is the reader's, unverified.
//
// Velocity and probability keep their own ops ('vel', 'prob'). A lock on an empty step is ignored, like those.
// PITCH: id 0 in cents is the spec's name, checked against a real-project corpus (1,019 non-zero locks); UNVERIFIED as a written lock on hardware.
// SLICE: written with the experimental slice codec (sp16-slice-codec.js, inferred from device saves); UNVERIFIED on hardware.
// Both report `unverified: ['step-lock']` through the tree layer. Pure ESM.
import {
  PARAM_WORD_BASE, packParam, unpackParam, defaultParamWord, stepToBytes, stepFromBytes, STEP_BYTES, DEFAULT_TRIGGER_FLAGS, NO_LOCK,
} from './ember/pattern/step-word.mjs';
import { encodeSliceTrigger, SP16_SLICE_MODE, SP16_SLICE_MAX_PAYLOAD } from './sp16-slice-codec.js';
import { bad, isInt } from './sp16-edit-error.js';
import { MAX_SCENES, MAX_PATTERNS } from './sp16-format/constants.js';
import { PITCH_CENTS_MAX, SLICE_SLOT_IDS } from './sp16-format/enums.js';
import { STEP_LOCK, triggerTypeOf } from './sp16-project-reader.js';

export const RAW_LOCK_KINDS = Object.freeze(['hold', 'stepOffset', 'retrigCount', 'retrigSpeed', 'volume', 'pan', 'send']);
export const LOCK_KINDS = Object.freeze(['pitch', 'slice', ...RAW_LOCK_KINDS, 'trig']);
const RAW_MAX = (1 << 21) - 1; // the 22-bit signed value field of a parameter word (step-word.mjs)
export const PITCH_LOCK_MAX = PITCH_CENTS_MAX;
const PITCH_ID = 0;
const SLICE_IDS = SLICE_SLOT_IDS; // low start / start copy / length, then their high parts
const MAX_STEPS = 256;

export const isLockOp = (o) => !!o && o.op === 'lock';

/** Validates and normalises a lock op. Throws BAD_EDIT. */
export function cleanLockOp(raw) {
  if (!isInt(raw.scene, 0, MAX_SCENES - 1)) throw bad(`scene must be 0-${MAX_SCENES - 1}`);
  if (!isInt(raw.pattern, 0, MAX_PATTERNS - 1)) throw bad(`pattern must be 0-${MAX_PATTERNS - 1}`);
  if (!isInt(raw.track, 0, 15)) throw bad('track must be 0-15');
  if (!isInt(raw.step, 0, MAX_STEPS - 1)) throw bad(`step must be 0-${MAX_STEPS - 1}`);
  if (!LOCK_KINDS.includes(raw.kind)) throw bad(`lock kind must be one of ${LOCK_KINDS.join(', ')}`);
  const base = {
    op: 'lock', scene: raw.scene, pattern: raw.pattern, track: raw.track, step: raw.step, kind: raw.kind,
  };
  if (raw.value === null) return { ...base, value: null };
  if (RAW_LOCK_KINDS.includes(raw.kind)) {
    if (!isInt(raw.value, -RAW_MAX - 1, RAW_MAX) || raw.value === NO_LOCK) throw bad(`${raw.kind} must be a stored lock value or null`);
    return { ...base, value: raw.value };
  }
  if (raw.kind === 'trig') {
    if (!isInt(raw.value, 1, 15)) throw bad('trig must be trigger flags 1-15 or null');
    return { ...base, value: raw.value === DEFAULT_TRIGGER_FLAGS ? null : raw.value };
  }
  if (raw.kind === 'pitch') {
    if (!isInt(raw.value, -PITCH_LOCK_MAX, PITCH_LOCK_MAX)) throw bad(`pitch must be -${PITCH_LOCK_MAX}..${PITCH_LOCK_MAX} cents or null`);
    return { ...base, value: raw.value };
  }
  const v = raw.value;
  if (!v || !isInt(v.start, 0, SP16_SLICE_MAX_PAYLOAD) || !isInt(v.length, 1,
    SP16_SLICE_MAX_PAYLOAD)) throw bad('slice must be { start, length } frames or null');
  return { ...base, value: { start: v.start, length: v.length } };
}

/** View layer: `ev` (a reader step event) with the lock applied, as a new object. */
export function eventWithLock(ev, op) {
  const out = { ...ev };
  if (op.kind === 'pitch' || RAW_LOCK_KINDS.includes(op.kind)) {
    if (op.value === null) delete out[op.kind]; else out[op.kind] = op.value;
    return out;
  }
  if (op.kind === 'trig') {
    delete out.trig; delete out.trigFlags;
    const trig = op.value === null ? 'full' : triggerTypeOf(op.value);
    if (trig !== 'full') { out.trig = trig; out.trigFlags = op.value; }
    return out;
  }
  delete out.sliceUnrecognized;
  if (op.value === null) delete out.slice; else out.slice = { startFrame: op.value.start, lengthFrames: op.value.length };
  return out;
}

/** Tree layer: the step's words with the lock written (a new array). */
export function wordsWithLock(words, op) {
  const w = Int32Array.from(words);
  if (op.kind === 'pitch' || RAW_LOCK_KINDS.includes(op.kind)) {
    const id = op.kind === 'pitch' ? PITCH_ID : STEP_LOCK[op.kind];
    const at = id + PARAM_WORD_BASE;
    if (op.value === null) { w[at] = defaultParamWord(id); return w; }
    const cur = unpackParam(w[at]);
    w[at] = packParam(id, op.value, cur.id === id ? cur.flags : 0);
    return w;
  }
  if (op.kind === 'trig') { w[2] = op.value === null ? DEFAULT_TRIGGER_FLAGS : op.value; return w; }
  for (const id of SLICE_IDS) w[id + PARAM_WORD_BASE] = defaultParamWord(id); // back to a plain trigger first
  if (op.value === null) return w;
  const rec = encodeSliceTrigger(stepToBytes(w, new Uint8Array(STEP_BYTES)), { startFrame: op.value.start, lengthFrames: op.value.length },
    { sliceMode: SP16_SLICE_MODE });
  return stepFromBytes(rec);
}

// ── slice grid helpers (the UI turns a slice number into frames) ──

/**
 * Slice windows of a pad, { start, length } file frames:
 *   1. the SET SLICE grid (SliceData `grids`, boundaries in file frames, as SAMPLING/EDIT writes it) when it holds two or more points;
 *   2. else nGrids equal cells over the play region (startSample..+lengthSample; LENGTH 0 = to `total`, the file's frames, when given);
 *   3. else `fallback` equal cells (SLICE mode: 16, as the unit slices an unsliced sample), or null when `fallback` is 0.
 * Equal cells use a whole-frame cell size (floor). null when the region is unknown or shorter than the cell count.
 */
export function padSlices(pad, { total = 0, fallback = 16 } = {}) {
  const g = Array.isArray(pad?.grids) ? pad.grids.filter(Number.isFinite) : [];
  if (g.length >= 2) return g.slice(1).map((end, i) => ({ start: g[i], length: end - g[i] })).filter((s) => s.length > 0);
  const start = Number.isFinite(pad?.startSample) ? Math.max(0, Math.round(pad.startSample)) : 0;
  const len = pad?.lengthSample > 0 ? pad.lengthSample : (total > start ? total - start : 0);
  const n = Number.isInteger(pad?.nGrids) && pad.nGrids >= 2 ? pad.nGrids : fallback;
  if (!n || n < 2 || !(len >= n)) return null;
  const cell = Math.floor(len / n);
  return Array.from({ length: n }, (_, i) => ({ start: start + i * cell, length: cell }));
}

/** Index of the slice an event plays (nearest start), or -1 (no slice lock / not sliced). */
export function sliceIndexOf(ev, slices) {
  if (!slices || !ev?.slice) return -1;
  let best = -1;
  let dist = Infinity;
  slices.forEach((s, i) => { const d = Math.abs(s.start - ev.slice.startFrame); if (d < dist) { dist = d; best = i; } });
  return best;
}
