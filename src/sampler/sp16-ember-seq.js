// SP-16 preview, EMBER view: pure helpers for the sequencing flows. LENGTH and TRACK LENGTH modes, the PATTERN LENGTH pop-up maths and the
// top-line mode text. No React and no project writes: every result is a number or a string that the caller hands to an existing edit op.
import { MIN_LENGTH } from './sp16-pattern-edit.js';
import { rateText } from './sp16-bank-follow-timing-view.js';

export const STEPS_PER_BAR = 16;
const MAX_LENGTH = 256;
export const MAX_BARS = 16;

/** Length modes: 0 off, 1 LENGTH (pattern), 2 TRACK LENGTH (loop of the selected track). SHIFT + PATTERN walks 0, 1, 2, 0. */
export const LEN_OFF = 0;
export const LEN_PATTERN = 1;
export const LEN_TRACK = 2;
export const nextLenMode = (mode) => (((Number.isInteger(mode) ? mode : 0) + 1) % 3);

const clampInt = (v, lo, hi) => Math.min(hi, Math.max(lo, Math.round(Number.isFinite(v) ? v : lo)));
const lenOf = (length) => clampInt(length, MIN_LENGTH, MAX_LENGTH);

/** A pattern length as bars: { bars, lastBar } where lastBar is 1..16 steps of the final bar. */
export function splitLength(length) {
  const n = lenOf(length);
  const bars = Math.ceil(n / STEPS_PER_BAR);
  return { bars, lastBar: n - (bars - 1) * STEPS_PER_BAR };
}

/** The pattern length for a BARS and LAST BAR pair (clamped: 1..16 bars, 1..16 steps, never under the shortest length). */
export function joinLength(bars, lastBar) {
  const b = clampInt(bars, 1, MAX_BARS);
  const l = clampInt(lastBar, 1, STEPS_PER_BAR);
  return lenOf((b - 1) * STEPS_PER_BAR + l);
}

/** "8 BARS, LAST BAR 12 STEPS". */
export function lengthSummary(length) {
  const { bars, lastBar } = splitLength(length);
  return `${bars} ${bars === 1 ? 'BAR' : 'BARS'}, LAST BAR ${lastBar} ${lastBar === 1 ? 'STEP' : 'STEPS'}`;
}

/** The 16 bar boxes of the pop-up: fill 1 = whole bar, 0..1 = part bar, 0 = unused. */
export function barBoxes(length) {
  const { bars, lastBar } = splitLength(length);
  return Array.from({ length: MAX_BARS }, (_, i) => ({ bar: i + 1, fill: i + 1 < bars ? 1 : i + 1 === bars ? lastBar / STEPS_PER_BAR : 0 }));
}

/** A step key in LENGTH mode ends the pattern at that step (`step` is the absolute step index, 0-based). */
export const lengthFromStepKey = (step) => lenOf(step + 1);

/** A bar key in LENGTH mode: the pattern ends with bar `bar` (0..3) of the shown 64-step block `block`. */
export const lengthFromBarKey = (bar, block) => lenOf(block * 64 + (bar + 1) * STEPS_PER_BAR);

/** TRACK LENGTH: one step key n = loop of steps 1..n; two keys (first held, last pressed) = a range. Returns { start, length } for the timing op. */
export function trackLoopFromKeys(first, last) {
  const a = Math.max(0, first);
  const b = Math.max(0, last);
  const lo = Math.min(a, b);
  const hi = Math.max(a, b);
  return { start: lo, length: hi - lo + 1 };
}

/**
 * TRACK LENGTH key latch. The browser fires pointerup (and clears any "held" state) before click, so a range cannot be read from clicks. Instead the
 * keys are tracked by pointer: the first key down is the range start, a second key down while it is still held is the range end, and the result is
 * committed when the last key is released. `down(step)` / `up(step)`; `up` returns null until the last release, then { from, to } (from === to for one key).
 */
export function createRangeLatch() {
  let first = null;
  let second = null;
  const downKeys = new Set();
  return {
    down(step) {
      downKeys.add(step);
      if (first === null) first = step;
      else if (second === null && step !== first) second = step;
    },
    up(step) {
      downKeys.delete(step);
      if (downKeys.size > 0 || first === null) return null;
      const out = { from: first, to: second === null ? first : second };
      first = null; second = null;
      return out;
    },
    reset() { first = null; second = null; downKeys.clear(); },
  };
}

/** "TRACK 1 LENGTH 1-12 (12) 1/16" for the top line. `timing` = { length, start, rate } as trackTimingOf gives it (length 0 = the pattern length). */
export function trackLengthText(track, timing, patLength) {
  const len = timing.length > 0 ? timing.length : patLength;
  return `TRACK ${track + 1} LENGTH ${timing.start + 1}-${timing.start + len} (${len}) ${rateText(timing.rate)}`;
}

/** The centre text of the top line for a length mode ('' when off). */
export function modeText(mode, { patLength, track, timing }) {
  if (mode === LEN_PATTERN) return `LENGTH ${lengthSummary(patLength).split(',')[0]}`;
  if (mode === LEN_TRACK) return trackLengthText(track, timing, patLength);
  return '';
}
