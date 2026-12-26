// SP-16 preview: SLICE pad mode, the pure part (no React, no audio).
//
// How the unit does it (public manuals only): SP-16 manual p.13 "Playing a slice performance (SLICE mode)": select the track, press [SLICE] (lights
// white), the sample's slices sit on the performance pads in order (16 equal slices when none are set), press [SLICE] again to leave. Dynamic
// recording (p.13): REC + PLAY, hit pads, "a trigger is recorded at the timing that the pad is tapped". EMBER manual s-4-9-7 / s-7-8: the pads play
// the SET SLICE slices (up to 64; AREA picks which 16 are on the pads), and "to put a slice on a step: hold the step key and hit the slice's pad (or
// hit the pad, then press the step key)".
//
// Slice k sits on pad k + 1 of the current page (pad 1 = bottom-left = track index 0), 16 slices a page.
import { padSlices } from './sp16-step-lock-edit.js';
import { STOCK_STEPS } from './ember/pattern/long-pattern.mjs';

export const SLICES_PER_PAGE = 16;

export const pageCountOf = (n) => Math.max(1, Math.ceil((n || 0) / SLICES_PER_PAGE));
export const pageOfSlice = (i) => Math.max(0, Math.floor(i / SLICES_PER_PAGE));
/** The slice index a pad plays on `page` (pad = track index 0..15), or -1 past the last slice. */
export const sliceOfPad = (pad, page, n) => { const i = page * SLICES_PER_PAGE + pad; return i < n ? i : -1; };
/** "05/16" */
export const sliceText = (i, n) => (i >= 0 && n > 0 ? `${String(i + 1).padStart(2, '0')}/${String(n).padStart(2, '0')}` : '--');
/** "PADS 17-32" for a page */
export const pageText = (page, n) => `PADS ${page * SLICES_PER_PAGE + 1}-${Math.min(n, (page + 1) * SLICES_PER_PAGE)}`;
export const wrap = (i, n) => ((i % n) + n) % n;

/** The slices of a pad for SLICE mode: the SET SLICE grid when it has one, else nGrids equal cells, else 16 equal cells (see padSlices). */
export const slicesOf = (pad, total = 0) => padSlices(pad, { total, fallback: SLICES_PER_PAGE });

/** The step-lock value of slice `i`: { start, length } file frames, or null. */
export const sliceLockValue = (slices, i) => (slices && slices[i] ? { start: slices[i].start, length: slices[i].length } : null);

/**
 * Live record (dynamic recording) quantised to the step grid: the playhead is on `step` (0-based, of `length`) and `frac` (0..1) of the way to the
 * next one. Under half a step = this step, else the next (wrapping at the pattern end).
 */
export function liveRecordStep({ step, frac, length }) {
  if (!Number.isInteger(step) || !(length > 0)) return -1;
  const f = Number.isFinite(frac) ? Math.min(Math.max(frac, 0), 1) : 0;
  return (step + (f >= 0.5 ? 1 : 0)) % length;
}

/** step -> slice index (0-based) for every step of `track` with a slice lock that matches a slice (nearest start). */
export function sliceStepMap(pattern, track, slices) {
  const out = new Map();
  if (!pattern || !slices?.length) return out;
  for (const e of [...(pattern.events || []), ...(pattern.extEvents || [])]) {
    if (e.trackIndex !== track || !e.slice) continue;
    let best = -1;
    let dist = Infinity;
    slices.forEach((s, i) => { const d = Math.abs(s.start - e.slice.startFrame); if (d < dist) { dist = d; best = i; } });
    if (best >= 0) out.set(e.stepIndex, best);
  }
  return out;
}

/**
 * The ops a slice pad hit makes while recording or step editing at `at` = { scene, pattern, track, step }: the step on (unless it already is) and the
 * slice lock. `isOn` = the step as the screen shows it.
 */
export function sliceStepOps(at, isOn, value) {
  const ops = [];
  if (!isOn) ops.push({ op: 'step', ...at, on: true });
  if (value) ops.push({ op: 'lock', ...at, kind: 'slice', value: { start: value.start, length: value.length } });
  return ops;
}

/** True when `step` exists in the pattern's events (stock or extension block). */
export function stepIsOn(pattern, track, step) {
  const list = step >= STOCK_STEPS ? pattern?.extEvents : pattern?.events;
  return (list || []).some((e) => e.trackIndex === track && e.stepIndex === step);
}
