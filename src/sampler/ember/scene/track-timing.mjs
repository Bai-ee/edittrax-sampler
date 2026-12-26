// From pair (commit 889c7bf). Copyright (C) 2026 Bai-ee. SPDX-License-Identifier: AGPL-3.0-only
// Per-track length / start / rate lists, pattern reset, and the grid-time table.
// Spec: docs/P0-SPEC.md 3.2 (VERIFIED there unless marked).
//
//   sp16appLength  string, 16 comma-separated ints, loop length in steps 0..256, 0 = pattern length
//   sp16appStart   string, 16 ints, loop start step 0..255
//   sp16appRate    string, 16 ints, index 0..5 into ticks-per-step at 96 PPQ
//   sp16appReset   (pattern) int 0 FREE, 1 PATTERN, 2..6 = every 1,2,4,8,16 bars
// Lists are written only when any entry differs from default. Shorter lists leave the rest default.
//
// INFERRED: whitespace around commas is tolerated on read; we write no spaces.
// INFERRED: when packing we always write all 16 entries (spec allows shorter on read only).
// INFERRED: out-of-range or non-numeric entries on read are clamped / replaced by the default.
// INFERRED: rate index > 5 is clamped to 5 (spec lists only 0..5).

export const TRACKS = 16;
export const RATE_TICKS = Object.freeze([12, 16, 24, 32, 48, 96]);
export const RATE_LABELS = Object.freeze(['1/32', '1/16T', '1/16', '1/8T', '1/8', '1/4']);
export const DEFAULT_RATE = 2;
export const PPQ = 96;
export const RESET_BARS = Object.freeze([null, null, 1, 2, 4, 8, 16]); // index -> bars; 0 FREE, 1 PATTERN
export const RESET_LABELS = Object.freeze(['FREE', 'PATTERN', '1 BAR', '2 BARS', '4 BARS', '8 BARS', '16 BARS']);

const RANGES = {
  length: { key: 'sp16appLength', lo: 0, hi: 256, def: 0 },
  start: { key: 'sp16appStart', lo: 0, hi: 255, def: 0 },
  rate: { key: 'sp16appRate', lo: 0, hi: 5, def: DEFAULT_RATE },
};

function packList(kind, values) {
  const { lo, hi, def } = RANGES[kind];
  const arr = [];
  let differs = false;
  for (let t = 0; t < TRACKS; t++) {
    let v = Number(values?.[t]);
    v = Number.isFinite(v) ? Math.min(hi, Math.max(lo, Math.trunc(v))) : def;
    if (v !== def) differs = true;
    arr.push(v);
  }
  return differs ? arr.join(',') : null; // null = do not write the property
}

function unpackList(kind, s) {
  const { lo, hi, def } = RANGES[kind];
  const out = new Array(TRACKS).fill(def);
  if (typeof s !== 'string' || !s.trim()) return out;
  const parts = s.split(',');
  for (let t = 0; t < TRACKS && t < parts.length; t++) {
    const n = Number(parts[t].trim());
    out[t] = parts[t].trim() !== '' && Number.isFinite(n) ? Math.min(hi, Math.max(lo, Math.trunc(n))) : def;
  }
  return out;
}

export const packLengths = (v) => packList('length', v);
export const unpackLengths = (s) => unpackList('length', s);
export const packStarts = (v) => packList('start', v);
export const unpackStarts = (s) => unpackList('start', s);
export const packRates = (v) => packList('rate', v);
export const unpackRates = (s) => unpackList('rate', s);

/** All three lists at once -> { sp16appLength?, sp16appStart?, sp16appRate? } (only those that differ). */
export function packTrackTiming({ lengths, starts, rates } = {}) {
  const out = {};
  const l = packLengths(lengths), s = packStarts(starts), r = packRates(rates);
  if (l !== null) out.sp16appLength = l;
  if (s !== null) out.sp16appStart = s;
  if (r !== null) out.sp16appRate = r;
  return out;
}

export function unpackTrackTiming(props = {}) {
  return {
    lengths: unpackLengths(props.sp16appLength),
    starts: unpackStarts(props.sp16appStart),
    rates: unpackRates(props.sp16appRate),
  };
}

/** Reset mode helpers. mode: 0..6 (spec). Returns null/number of bars the grid restarts on. */
export function resetToBars(mode) {
  if (!Number.isInteger(mode) || mode < 0 || mode > 6) throw new RangeError('reset mode 0..6');
  return RESET_BARS[mode];
}

/**
 * Grid-time table: step duration at a bpm for each rate.
 * One beat = quarter note = 96 ticks. Step seconds = ticks/96 * 60/bpm.
 * Returns [{ rate, label, ticks, beats, seconds, ms }] for rate 0..5.
 */
export function gridTimeTable(bpm) {
  if (!(bpm > 0)) throw new RangeError('bpm must be > 0');
  const beat = 60 / bpm;
  return RATE_TICKS.map((ticks, rate) => {
    const beats = ticks / PPQ;
    const seconds = beats * beat;
    return { rate, label: RATE_LABELS[rate], ticks, beats, seconds, ms: seconds * 1000 };
  });
}

export function stepSeconds(bpm, rate = DEFAULT_RATE) {
  if (!(bpm > 0)) throw new RangeError('bpm must be > 0');
  const ticks = RATE_TICKS[Math.min(5, Math.max(0, Math.trunc(rate)))];
  return (ticks / PPQ) * (60 / bpm);
}

/**
 * Which pattern step plays at grid index k for a track: start + (k mod len).
 * len 0 means the pattern length (patternLength required then).
 */
export function trackStepAt(k, { start = 0, length = 0, patternLength = 64 } = {}) {
  const len = length > 0 ? length : patternLength;
  return start + (((k % len) + len) % len);
}

/**
 * Events (grid point -> time and step) of one track over `bars` bars of 4 beats.
 * Time of grid point k = k * ticks/96 beats from the pattern origin (spec).
 * With a reset of R bars the grid restarts at each boundary, and a point at or past the boundary
 * is not played. resetBars null = FREE (never restarts). Reset PATTERN is passed as the
 * pattern length in bars. Swing is not modelled. INFERRED: bar = 4 beats.
 * Returns [{ time (s), beat, grid, step }].
 */
export function trackEvents({ bpm, rate = DEFAULT_RATE, start = 0, length = 0, patternLength = 64, resetBars = null, bars = 8 }) {
  const ticks = RATE_TICKS[rate];
  const beatsPerStep = ticks / PPQ;
  const secPerBeat = 60 / bpm;
  const totalBeats = bars * 4;
  const segBeats = resetBars ? resetBars * 4 : totalBeats;
  const out = [];
  for (let seg = 0; seg * segBeats < totalBeats - 1e-9; seg++) {
    const segStart = seg * segBeats;
    const segEnd = Math.min(totalBeats, segStart + segBeats);
    for (let k = 0; segStart + k * beatsPerStep < segEnd - 1e-9; k++) {
      const beat = segStart + k * beatsPerStep;
      out.push({ time: beat * secPerBeat, beat, grid: k, step: trackStepAt(k, { start, length, patternLength }) });
    }
  }
  return out;
}
