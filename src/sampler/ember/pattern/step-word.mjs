// From pair (commit 889c7bf). Copyright (C) 2026 Bai-ee. SPDX-License-Identifier: AGPL-3.0-only
// PAIR step-word codec. Pure ESM, no dependencies.
// Source: docs/P0-SPEC.md 3.2 and 3.8 only.
//
// A step = 38 little-endian int32 words (152 bytes).
//   word 0 = track index (empty -127)
//   word 1 = step position (empty -126)
//   word 2 = trigger flags (new steps use 0xF)
//   words 3..37 = parameter words: low byte = parameter id, bits 8..29 =
//     22-bit signed value, bits 30..31 = flags. Id k lives in word k+3.
//     "No lock" value = -0x8000; empty default word = 0x3F800000 | id.
//
// INFERRED markers: encodings the spec marks INFERRED or does not state.
// Each is isolated in a constant or table below so an ORACLE fix is a table change.

export const STEP_WORDS = 38;
export const STEP_BYTES = STEP_WORDS * 4;
export const EMPTY_TRACK = -127;
export const EMPTY_STEP = -126;
export const DEFAULT_TRIGGER_FLAGS = 0xf; // VERIFIED-CORPUS: 99.9% of set steps and all empty steps
export const NO_LOCK = -0x8000;
export const PARAM_WORD_BASE = 3;

export const PARAM_ID_VELOCITY = 4;
export const PARAM_ID_PROB = 0x16;
export const WORD_PROB = PARAM_ID_PROB + PARAM_WORD_BASE; // 25
// VERIFIED-CORPUS: stock files only ever hold the default no-lock word 0x3F800016 here (no values 0..45).

// VERIFIED-CORPUS (266 stock files, 40.6M empty steps): the velocity lane with no lock is the
// generic default word 0x3F800004 (id 4, value -0x8000, flags 0), NOT a plain 127. A value of
// 127 on a set step is an explicit lock (940k such steps). So no id needs a special no-lock word.
export const NO_LOCK_BY_ID = {};

// VERIFIED-CORPUS (5.42M set steps in stock files): a SET step carries word 0 = track and
// word 1 = its own step index, always (0 exceptions). For extension steps (index >= 64) whether word 1 holds the
// absolute index or index-64 is NOT in the spec: INFERRED 'absolute'. Change this
// one constant ('absolute' | 'relative') when the ORACLE says otherwise.
export const EXT_STEP_WORD1_MODE = 'absolute';

const VALUE_BITS = 22;
const VALUE_MASK = (1 << VALUE_BITS) - 1;
const SIGN = 1 << (VALUE_BITS - 1);

function int(n, lo, hi, label) {
  if (!Number.isInteger(n) || n < lo || n > hi) throw new RangeError(`${label} must be an integer in ${lo}..${hi}, got ${n}`);
  return n;
}

/** Build a parameter word from id, signed 22-bit value and flags (0..3). */
export function packParam(id, value, flags = 0) {
  int(id, 0, 255, 'param id');
  int(value, -SIGN, SIGN - 1, 'param value');
  int(flags, 0, 3, 'param flags');
  return (((flags << 30) | ((value & VALUE_MASK) << 8) | id) | 0);
}

/** Split a parameter word. */
export function unpackParam(word) {
  const w = word | 0;
  let value = (w >>> 8) & VALUE_MASK;
  if (value & SIGN) value -= 1 << VALUE_BITS;
  return { id: w & 0xff, value, flags: (w >>> 30) & 3 };
}

/** Default word for parameter id: 0x3F800000 | id (no-lock, flags 0), except per NO_LOCK_BY_ID. */
export function defaultParamWord(id) {
  if (id in NO_LOCK_BY_ID) return packParam(id, NO_LOCK_BY_ID[id], 0);
  return (0x3f800000 | id) | 0;
}

/** A new empty step: coordinates empty, every parameter word at its default. */
export function emptyStepWords() {
  const w = new Int32Array(STEP_WORDS);
  w[0] = EMPTY_TRACK;
  w[1] = EMPTY_STEP;
  w[2] = DEFAULT_TRIGGER_FLAGS; // VERIFIED-CORPUS: every empty stock step has flags word 0xF
  for (let i = PARAM_WORD_BASE; i < STEP_WORDS; i += 1) w[i] = defaultParamWord(i - PARAM_WORD_BASE);
  return w;
}

function check(words) {
  if (!words || words.length !== STEP_WORDS) throw new RangeError(`step needs ${STEP_WORDS} words`);
}

/** Read a step from bytes (little-endian) at offset. Returns a fresh Int32Array. */
export function stepFromBytes(bytes, offset = 0) {
  if (!(bytes instanceof Uint8Array)) throw new TypeError('bytes must be a Uint8Array');
  if (offset < 0 || offset + STEP_BYTES > bytes.length) throw new RangeError('step out of range');
  const dv = new DataView(bytes.buffer, bytes.byteOffset + offset, STEP_BYTES);
  const w = new Int32Array(STEP_WORDS);
  for (let i = 0; i < STEP_WORDS; i += 1) w[i] = dv.getInt32(i * 4, true);
  return w;
}

/** Write a step into bytes (little-endian) at offset. */
export function stepToBytes(words, bytes, offset = 0) {
  check(words);
  if (!(bytes instanceof Uint8Array)) throw new TypeError('bytes must be a Uint8Array');
  if (offset < 0 || offset + STEP_BYTES > bytes.length) throw new RangeError('step out of range');
  const dv = new DataView(bytes.buffer, bytes.byteOffset + offset, STEP_BYTES);
  for (let i = 0; i < STEP_WORDS; i += 1) dv.setInt32(i * 4, words[i] | 0, true);
  return bytes;
}

/** True when the step is set (word 0 is a track 0..15 and word 1 is a step position >= 0). */
export function isSet(words) {
  check(words);
  return words[0] >= 0 && words[0] <= 15 && words[1] >= 0 && !(words[0] === EMPTY_TRACK && words[1] === EMPTY_STEP);
}

/**
 * Return a NEW step marked set at (track, step). `base` (optional) is a template
 * step whose parameter words are kept; otherwise defaults are used.
 * Only words 0, 1, 2 (and 25 when `value` given) are touched.
 * @param {{base?: ArrayLike<number>, flags?: number, value?: number}} [opts]
 */
export function setStep(track, step, opts = {}) {
  int(track, 0, 15, 'track');
  int(step, 0, 255, 'step');
  const w = opts.base ? Int32Array.from(opts.base) : emptyStepWords();
  check(w);
  w[0] = track;
  w[1] = step >= 64 && EXT_STEP_WORD1_MODE === 'relative' ? step - 64 : step;
  w[2] = int(opts.flags ?? DEFAULT_TRIGGER_FLAGS, 0, 0x7fffffff, 'trigger flags');
  if (opts.value !== undefined) writeProbability(w, opts.value);
  return w;
}

/** Return a NEW empty step (coordinates and params reset). */
export function clearStep() {
  return emptyStepWords();
}

/** Split the parameter word at `index` (3..37) into { id, value, flags }. Any word is split as is; no id check. */
export function decodeWord(words, index) {
  check(words);
  int(index, 0, STEP_WORDS - 1, 'word index');
  return unpackParam(words[index]);
}

// ---- Probability / condition table (spec 3.8, VERIFIED unless marked) ----
export const PROB_PERCENTS = [10, 25, 33, 50, 66, 75, 90]; // values 1..7
export const VALUE_NONE = 0;
export const VALUE_FIRST = 8;
export const VALUE_NOT_FIRST = 9;
export const VALUE_COND_BASE = 10; // 10..44, B = 2..8, A = 1..B
export const VALUE_ALWAYS = 45;
export const VALUE_MAX = 45;

/** Build the full value table 0..45. Edit here if the ORACLE disagrees. */
function buildTable() {
  const t = [{ value: 0, kind: 'none', label: '', percent: null, a: null, b: null }];
  PROB_PERCENTS.forEach((p, i) => t.push({ value: i + 1, kind: 'percent', label: `${p}%`, percent: p, a: null, b: null }));
  t.push({ value: 8, kind: 'first', label: '1ST', percent: null, a: null, b: null });
  t.push({ value: 9, kind: 'notFirst', label: 'NOT 1ST', percent: null, a: null, b: null });
  let v = VALUE_COND_BASE;
  for (let b = 2; b <= 8; b += 1) {
    for (let a = 1; a <= b; a += 1) {
      t.push({ value: v, kind: 'cond', label: `${a}:${b}`, percent: null, a, b });
      v += 1;
    }
  }
  t.push({ value: 45, kind: 'always', label: '--', percent: null, a: null, b: null });
  return t;
}
export const PROB_TABLE = Object.freeze(buildTable().map((e) => Object.freeze(e)));

/** Describe a stored value. Anything not 0..45 (including NO_LOCK) = none, as the spec says. */
export function describeValue(value) {
  return Number.isInteger(value) && value >= 0 && value <= VALUE_MAX ? PROB_TABLE[value] : PROB_TABLE[0];
}

/** Table value for a label ('50%', '1ST', 'NOT 1ST', '2:3', '--'), or -1. */
export function valueForLabel(label) {
  const e = PROB_TABLE.find((x) => x.label === label && x.value !== 0);
  return e ? e.value : -1;
}

/** Table value for A:B (1 <= A <= B, 2 <= B <= 8). */
export function conditionValue(a, b) {
  int(b, 2, 8, 'B');
  int(a, 1, b, 'A');
  return VALUE_COND_BASE + ((b - 2) * (b + 1)) / 2 + (a - 1);
}

/** Read probability/condition from a step. Missing, no-lock or out-of-range = value 0 (none). */
export function readProbability(words) {
  check(words);
  const p = unpackParam(words[WORD_PROB]);
  // INFERRED: a word whose id byte is not 0x16 holds no lock (treated as none).
  const value = p.id === PARAM_ID_PROB && p.value >= 0 && p.value <= VALUE_MAX ? p.value : 0;
  return { ...describeValue(value), raw: p };
}

/** Write value 0..45 into word 25 in place (keeps flags bits 30..31 and the id byte). Rejects out of range. */
export function writeProbability(words, value) {
  check(words);
  int(value, 0, VALUE_MAX, 'probability value (0..45)');
  const flags = unpackParam(words[WORD_PROB]).flags;
  // value 0 is "none": stored as an explicit 0 (INFERRED; the no-lock word is equivalent on read).
  words[WORD_PROB] = packParam(PARAM_ID_PROB, value, flags);
  return words;
}

/** Remove the lock: word 25 back to its default no-lock word. */
export function clearProbability(words) {
  check(words);
  words[WORD_PROB] = defaultParamWord(PARAM_ID_PROB);
  return words;
}
