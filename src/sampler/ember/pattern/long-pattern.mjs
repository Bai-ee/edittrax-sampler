// From pair (commit 889c7bf). Copyright (C) 2026 Bai-ee. SPDX-License-Identifier: AGPL-3.0-only
// PAIR long-pattern helpers (up to 16 bars = 256 steps). Pure ESM.
// Source: docs/P0-SPEC.md 3.2 only. Compression (zlib) is the integrator's job:
// this module packs/unpacks the RAW (inflated) sp16appSteps bytes.
import { STEP_WORDS, STEP_BYTES, emptyStepWords, stepFromBytes, stepToBytes, isSet, setStep } from './step-word.mjs';

export const TRACKS = 16;
export const STOCK_STEPS = 64;
export const MAX_STEPS = 256;
export const EXT_BLOCK = 64;
export const MAX_EXT_STEPS = 192; // n per track, multiple of 64

// VERIFIED-CORPUS: minimum pattern Length seen in 46k stock patterns is 4 (one pattern; next is 16).
export const MIN_LENGTH = 4;

function int(n, lo, hi, label) {
  if (!Number.isInteger(n) || n < lo || n > hi) throw new RangeError(`${label} must be an integer in ${lo}..${hi}, got ${n}`);
  return n;
}

/** Fields to write for a real length. `sp16appPatternLength` is null when not needed. */
export function lengthFields(realLength) {
  int(realLength, MIN_LENGTH, MAX_STEPS, 'pattern length');
  return realLength > STOCK_STEPS
    ? { Length: STOCK_STEPS, sp16appPatternLength: realLength }
    : { Length: realLength, sp16appPatternLength: null };
}

/**
 * Real length a reader applies: sp16appPatternLength only when Length === 64
 * and it is 65..256 (else Length). Stock then plays bars 1-4 only.
 */
export function effectiveLength(Length, sp16appPatternLength) {
  if (Length === STOCK_STEPS && Number.isInteger(sp16appPatternLength)
      && sp16appPatternLength > STOCK_STEPS && sp16appPatternLength <= MAX_STEPS) return sp16appPatternLength;
  return Length;
}

/** Number of bars (16ths /16, rounded up) for a length. */
export function barsFor(length) { return Math.ceil(length / 16); }

/** Extension steps per track needed for a length and highest used step: multiple of 64, 0..192. */
export function extensionSize(length, maxStepIndex = -1) {
  const top = Math.max(length, maxStepIndex + 1);
  if (top <= STOCK_STEPS) return 0;
  return Math.ceil((top - STOCK_STEPS) / EXT_BLOCK) * EXT_BLOCK;
}

/**
 * Validate the Length coupling. Returns an array of error strings (empty = ok).
 * Rules: Length <= 64; sp16appPatternLength only with Length === 64 and 65..256
 * (otherwise it is silently ignored by the reader, an invisible failure);
 * a long pattern (sp16appPatternLength set) must have Length 64.
 */
export function validateCoupling({ Length, sp16appPatternLength = null, extensionSteps = 0 }) {
  const errs = [];
  if (!Number.isInteger(Length) || Length < MIN_LENGTH || Length > STOCK_STEPS) errs.push(`Length must be ${MIN_LENGTH}..64, got ${Length}`);
  if (sp16appPatternLength !== null && sp16appPatternLength !== undefined) {
    if (!Number.isInteger(sp16appPatternLength) || sp16appPatternLength <= STOCK_STEPS || sp16appPatternLength > MAX_STEPS) {
      errs.push(`sp16appPatternLength must be 65..256, got ${sp16appPatternLength}`);
    }
    if (Length !== STOCK_STEPS) errs.push(`sp16appPatternLength is ignored unless Length is 64 (Length=${Length})`);
    else if (Number.isInteger(sp16appPatternLength) && extensionSteps > 0 && extensionSteps < extensionSize(sp16appPatternLength)) {
      errs.push(`extension holds ${extensionSteps} steps per track, length ${sp16appPatternLength} needs ${extensionSize(sp16appPatternLength)}`);
    }
  } else if (extensionSteps > 0 && Length === STOCK_STEPS) {
    // An extension without a long length is legal (steps/locks held past bar 4), just flag nothing.
  }
  if (extensionSteps !== 0) {
    if (extensionSteps % EXT_BLOCK !== 0 || extensionSteps < 0 || extensionSteps > MAX_EXT_STEPS) errs.push(`extension steps per track must be 0, 64, 128 or 192, got ${extensionSteps}`);
  }
  return errs;
}

/**
 * Pack extension steps. `tracks` = array of 16 entries, each an array of n step
 * word arrays (n the same for all, multiple of 64, <= 192). Missing tracks/steps
 * become empty steps. Returns raw Uint8Array of n*16*38*4 bytes.
 */
export function packExtension(tracks, n) {
  int(n, EXT_BLOCK, MAX_EXT_STEPS, 'n');
  if (n % EXT_BLOCK) throw new RangeError('n must be a multiple of 64');
  if (!Array.isArray(tracks) || tracks.length > TRACKS) throw new RangeError('tracks must be an array of up to 16');
  const out = new Uint8Array(n * TRACKS * STEP_BYTES);
  const blank = emptyStepWords();
  for (let t = 0; t < TRACKS; t += 1) {
    for (let k = 0; k < n; k += 1) {
      const w = tracks[t]?.[k] ?? blank;
      if (w.length !== STEP_WORDS) throw new RangeError(`track ${t} step ${k}: need ${STEP_WORDS} words`);
      stepToBytes(w, out, (t * n + k) * STEP_BYTES);
    }
  }
  return out;
}

/**
 * Unpack raw extension bytes. n is derived from the size: total must equal
 * n*16*38*4 for n a multiple of 64 and <= 192, else null (a reader ignores it).
 * Returns {n, tracks[16][n] Int32Array}.
 */
export function unpackExtension(bytes) {
  if (!(bytes instanceof Uint8Array)) throw new TypeError('bytes must be a Uint8Array');
  const per = TRACKS * STEP_BYTES; // bytes per extension step across all tracks
  if (bytes.length === 0 || bytes.length % per !== 0) return null;
  const n = bytes.length / per;
  if (n % EXT_BLOCK !== 0 || n > MAX_EXT_STEPS) return null;
  const tracks = [];
  for (let t = 0; t < TRACKS; t += 1) {
    const row = [];
    for (let k = 0; k < n; k += 1) row.push(stepFromBytes(bytes, (t * n + k) * STEP_BYTES));
    tracks.push(row);
  }
  return { n, tracks };
}

/** Throwing variant for validators. */
export function assertExtensionBytes(bytes) {
  const r = unpackExtension(bytes);
  if (!r) throw new RangeError('sp16appSteps size is not n*16*38*4 for n in {64,128,192}');
  return r;
}

/** True when any step in the unpacked extension is set. */
export function extensionHasSteps(ext) {
  return ext.tracks.some((row) => row.some((w) => isSet(w)));
}

/**
 * Split flat steps into the stock block and the extension.
 * `steps` = array of {track, step, words?} where step is 0..255.
 * Returns {stock: Map(`${track}:${step}` -> words) for step < 64,
 *          ext: {n, tracks} | null}.
 * The step goes to the extension at index step-64 (spec: step k >= 64 stored at k-64).
 */
export function splitSteps(steps, length) {
  int(length, MIN_LENGTH, MAX_STEPS, 'length');
  const stock = new Map();
  let top = -1;
  for (const s of steps) {
    int(s.track, 0, TRACKS - 1, 'track');
    int(s.step, 0, length - 1, 'step');
    if (s.step > top) top = s.step;
  }
  const n = extensionSize(length, top);
  const tracks = n ? Array.from({ length: TRACKS }, () => new Array(n).fill(null)) : null;
  for (const s of steps) {
    const w = setStep(s.track, s.step, { base: s.words });
    if (s.step < STOCK_STEPS) stock.set(`${s.track}:${s.step}`, w);
    else tracks[s.track][s.step - STOCK_STEPS] = w;
  }
  return { stock, ext: n ? { n, tracks } : null };
}

/** Inverse of splitSteps for the extension half: list of {track, step, words}. */
export function extensionSteps(ext) {
  const out = [];
  for (let t = 0; t < ext.tracks.length; t += 1) {
    for (let k = 0; k < ext.n; k += 1) {
      if (isSet(ext.tracks[t][k])) out.push({ track: t, step: k + STOCK_STEPS, words: ext.tracks[t][k] });
    }
  }
  return out;
}
