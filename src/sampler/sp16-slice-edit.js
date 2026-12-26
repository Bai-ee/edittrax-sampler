// SP-16 preview, SAMPLING/EDIT: pure math for the play region and the slice grid (no React, no audio). Frames are the sample file's own frames
// (as the pad stores them); decoded buffers may run at another rate, so every buffer index goes through `bufIndex`.
// The grid is a list of boundaries (first = start of slice 1, last = end of the last slice), the unit's SliceData `grids` format.
import { MAX_SLICES } from './sp16-sample-edit.js';

const clampInt = (v, lo, hi) => Math.min(hi, Math.max(lo, Math.round(v)));
export const DIVIDE_STEPS = [2, 4, 8, 16, 32, 64];

/** The pad's play region in file frames: { start, length, end, loopStart }. LENGTH 0 (or unset) = to the end of the file. */
export function padRegion(pad, total) {
  const t = Math.max(1, Math.round(total || 0));
  const start = clampInt(pad?.startSample || 0, 0, t - 1);
  const length = pad?.lengthSample > 0 ? clampInt(pad.lengthSample, 1, t - start) : t - start;
  const end = start + length;
  const loopStart = clampInt(pad?.loopStartSample || start, start, end - 1);
  return { start, length, end, loopStart };
}

/** A region edit made valid: START inside the file, LENGTH at least 1 and inside the file, LOOP START inside the region. */
export function clampRegion({ start, loopStart, length }, total) {
  const t = Math.max(1, Math.round(total));
  const s = clampInt(start, 0, t - 1);
  const len = clampInt(length, 1, t - s);
  return { start: s, length: len, loopStart: clampInt(loopStart, s, s + len - 1) };
}

/** n + 1 equal boundaries from `start` to `end` (n slices). */
export function equalGrid(start, end, n) {
  const k = clampInt(n, 1, MAX_SLICES);
  return Array.from({ length: k + 1 }, (_, i) => Math.round(start + ((end - start) * i) / k));
}

/**
 * The grid the page shows: the pad's own boundaries when it holds two or more (`explicit`), else the stock uniform grid of nGrids slices over the
 * region (drawn, not stored until edited), else none (one slice = the region).
 */
export function sliceBounds(pad, total) {
  const g = Array.isArray(pad?.grids) ? pad.grids.filter(Number.isFinite) : [];
  if (g.length >= 2) return { points: [...g], explicit: true };
  const r = padRegion(pad, total);
  const n = Number.isInteger(pad?.nGrids) ? pad.nGrids : 1;
  return { points: n > 1 ? equalGrid(r.start, r.end, n) : [], explicit: false };
}

/** Index of the slice holding `frame` (-1 outside the grid). */
export function sliceAt(points, frame) {
  if (points.length < 2 || frame < points[0] || frame >= points[points.length - 1]) return -1;
  let i = 0;
  while (i < points.length - 2 && frame >= points[i + 1]) i += 1;
  return i;
}

/** Adds a boundary at `frame`. With no grid yet, the region becomes the grid first. Returns the new list (the same list when nothing changes). */
export function addPoint(points, frame, { start, end }) {
  const base = points.length >= 2 ? points : [start, end];
  const f = Math.round(frame);
  if (base.length >= MAX_SLICES + 1 || f <= base[0] || f >= base[base.length - 1] || base.includes(f)) return points;
  return [...base, f].sort((a, b) => a - b);
}

/** Moves boundary `i` to `frame`, kept one frame clear of its neighbours (the ends between 0 and `total`). */
export function movePoint(points, i, frame, total) {
  if (i < 0 || i >= points.length) return points;
  const lo = i === 0 ? 0 : points[i - 1] + 1;
  const hi = i === points.length - 1 ? Math.max(lo, Math.round(total)) : points[i + 1] - 1;
  const f = clampInt(frame, lo, hi);
  if (f === points[i]) return points;
  const next = [...points];
  next[i] = f;
  return next;
}

/** Deletes slice `k` by joining it to its neighbour (its left boundary goes; slice 1 loses its right one). Two slices or fewer left: no grid. */
export function deleteSlice(points, k) {
  if (points.length <= 3) return [];
  if (k < 0 || k >= points.length - 1) return points;
  const drop = k === 0 ? 1 : k;
  return points.filter((_, i) => i !== drop);
}

/** File frame -> index in a decoded buffer of `bufRate` (and back). */
export const bufIndex = (frame, fileRate, bufRate) => Math.round((frame * bufRate) / (fileRate || bufRate));
const fileFrame = (index, fileRate, bufRate) => Math.round((index * (fileRate || bufRate)) / bufRate);

/**
 * Transient slice points between `start` and `end` (file frames): onsets of a log-energy envelope (hop ~5.8 ms), peak picked over an adaptive
 * threshold, at least `minGapMs` apart; the strongest `maxSlices - 1` win. Returns the grid [start, ...onsets, end] ([] when nothing is found).
 */
export function transientGrid(channels, {
  fileRate, bufRate, start, end, maxSlices = 16, minGapMs = 60, sensitivity = 1.5,
}) {
  const ch = channels?.[0];
  if (!ch || !bufRate) return [];
  const i0 = Math.max(0, bufIndex(start, fileRate, bufRate));
  const i1 = Math.min(ch.length, bufIndex(end, fileRate, bufRate));
  const hop = Math.max(64, Math.round(bufRate * 0.0058));
  const env = [];
  for (let i = i0; i + hop <= i1; i += hop) {
    let sum = 0;
    for (const c of channels) for (let j = i; j < i + hop; j += 1) sum += c[j] * c[j];
    env.push(Math.log10(1e-9 + sum / (hop * channels.length)));
  }
  if (env.length < 4) return [];
  const nov = env.map((v, i) => (i ? Math.max(0, v - env[i - 1]) : 0));
  const mean = nov.reduce((a, b) => a + b, 0) / nov.length;
  const sd = Math.sqrt(nov.reduce((a, b) => a + (b - mean) ** 2, 0) / nov.length);
  const thr = mean + sensitivity * sd;
  const gap = Math.max(1, Math.round((minGapMs / 1000) * bufRate / hop));
  const peaks = [];
  for (let i = 1; i < nov.length - 1; i += 1) {
    if (nov[i] > thr && nov[i] >= nov[i - 1] && nov[i] >= nov[i + 1] && i * hop > hop) peaks.push({ i, v: nov[i] });
  }
  peaks.sort((a, b) => b.v - a.v);
  const kept = [];
  for (const p of peaks) {
    if (kept.length >= Math.max(1, Math.min(MAX_SLICES, maxSlices)) - 1) break;
    if (kept.every((k) => Math.abs(k - p.i) >= gap)) kept.push(p.i);
  }
  const onsets = kept.map((i) => fileFrame(i0 + (i - 1) * hop, fileRate, bufRate)).filter((f) => f > start && f < end).sort((a, b) => a - b);
  const pts = [start, ...new Set(onsets), end];
  return pts.length >= 3 ? pts : [];
}

/** min / max per column of `channel` between buffer indices i0 and i1 (for the waveform canvas). */
export function peaksFor(channel, i0, i1, columns) {
  const n = Math.max(1, columns | 0);
  const min = new Float32Array(n);
  const max = new Float32Array(n);
  const span = Math.max(1, i1 - i0);
  for (let x = 0; x < n; x += 1) {
    const a = Math.max(0, Math.floor(i0 + (span * x) / n));
    const b = Math.min(channel.length, Math.max(a + 1, Math.floor(i0 + (span * (x + 1)) / n)));
    let lo = 0;
    let hi = 0;
    const stride = Math.max(1, Math.floor((b - a) / 512)); // long columns are sampled, not summed
    for (let i = a; i < b; i += stride) { const v = channel[i]; if (v < lo) lo = v; if (v > hi) hi = v; }
    min[x] = lo; max[x] = hi;
  }
  return { min, max };
}

/** Frames one knob detent moves a marker: 1/256 of the visible span (1/4096 with SHIFT), at least 1. */
export const knobStep = (span, fine = false) => Math.max(1, Math.round(span / (fine ? 4096 : 256)));

/** The visible window after a zoom step around `center` (zoom 1 = whole file, each step x2, at most 2^12). */
export function zoomWindow(total, zoom, center) {
  const t = Math.max(1, total);
  const span = Math.max(16, Math.round(t / 2 ** clampInt(zoom, 0, 12)));
  const v0 = clampInt(center - span / 2, 0, Math.max(0, t - span));
  return { v0, v1: Math.min(t, v0 + span) };
}

/** "0:01.250" style time of a frame count. */
export function framesText(frames, rate) {
  if (!Number.isFinite(frames) || !rate) return '--';
  const s = frames / rate;
  const m = Math.floor(s / 60);
  return `${m}:${(s - m * 60).toFixed(3).padStart(6, '0')}`;
}

/** Read-only pad region for the CLASSIC LCD: { start, loop, length, slices } in file frames (slices 0 = not sliced), or null without a sample. */
export function padRegionInfo(pad) {
  if (!pad?.sample) return null;
  const g = Array.isArray(pad.grids) ? pad.grids.filter(Number.isFinite) : [];
  const slices = g.length >= 2 ? g.length - 1 : Number.isInteger(pad.nGrids) && pad.nGrids > 1 ? pad.nGrids : 0;
  const start = Number.isFinite(pad.startSample) ? pad.startSample : 0;
  return { start, loop: Number.isFinite(pad.loopStartSample) ? pad.loopStartSample : start,
    length: Number.isFinite(pad.lengthSample) ? pad.lengthSample : 0, slices };
}
