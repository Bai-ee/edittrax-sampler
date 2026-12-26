// SP-16 preview: sample tools built only from the existing edit ops (no new op kinds, no new leaves). Pure, no React, no audio.
//   CHOP TO PADS   one sample's slices spread over other tracks: per target track one 'smp' (same ref) + one 'rgn' (that slice as the play region).
//   COPY / PASTE   a track's sample settings (ref, region, slice grid, PITCH, STRETCH, REVERSE, LOOP, TRIGGER) onto another track.
//   NORMALIZE      non-destructive: the track VOLUME that brings the region's peak to full scale under the preview's linear taper (vol / 100).
//                  The file keeps the audio as it is (the format has no gain or normalize field); the unit's volume curve is unverified.
// Every result is a list of raw ops for the shared edit list (sp16-pattern-edit.js validates them).
import { isAssignableRef } from './sp16-sample-edit.js';

const clampInt = (v, lo, hi) => Math.min(hi, Math.max(lo, Math.round(v)));
const hasSample = (pad) => !!pad?.sample?.raw && pad.lengthSample > 0;

/** Track settings a COPY carries (all 'trk' fields of sp16-track-edit.js). */
export const COPY_FIELDS = Object.freeze(['pitchCent', 'stretchMode', 'bReverse', 'bLoop', 'triggerMode']);

/**
 * Target tracks for CHOP TO PADS: tracks with no sample first (pad order 0..15, the source skipped), then nothing else: a chop never
 * overwrites a track that already holds a sample. Returns up to `n` track indexes.
 */
export function chopTargets(tracks, source, n) {
  const out = [];
  for (let t = 0; t < 16 && out.length < n; t += 1) {
    if (t === source || !tracks?.[t]) continue;
    if (!hasSample(tracks[t])) out.push(t);
  }
  return out;
}

/**
 * Ops that put slice k of `points` (file frames, the grid of track `source`) on target k. `ref` = the source sample ref, `frames` = its file length.
 * Returns { ops, targets, dropped } (dropped = slices that found no free track).
 */
export function chopToPadsOps({ tracks, slot, source, points, ref, frames }) {
  const slices = Math.max(0, (points?.length || 0) - 1);
  if (!slices || !isAssignableRef(ref) || !(frames > 0)) return { ops: [], targets: [], dropped: slices };
  const targets = chopTargets(tracks, source, slices);
  const ops = [];
  targets.forEach((track, k) => {
    const start = points[k];
    const length = points[k + 1] - points[k];
    ops.push({ op: 'smp', scene: slot, track, ref, frames });
    ops.push({ op: 'rgn', scene: slot, track, start, loopStart: start, length });
  });
  return { ops, targets, dropped: slices - targets.length };
}

/** COPY: the sample settings of a pad (null when it has no sample). `total` = the file length in frames when known. */
export function copySampleSettings(pad, total = 0) {
  if (!hasSample(pad) || !isAssignableRef(pad.sample.raw)) return null;
  const start = pad.startSample || 0;
  const length = pad.lengthSample;
  const grids = Array.isArray(pad.grids) && pad.grids.length >= 2 ? [...pad.grids] : null;
  const fields = {};
  for (const f of COPY_FIELDS) if (pad[f] !== undefined) fields[f] = pad[f];
  return {
    ref: pad.sample.raw, frames: Math.max(total || 0, start + length, grids ? grids[grids.length - 1] : 0),
    start, length, loopStart: Math.min(Math.max(pad.loopStartSample || start, start), start + length - 1), grids, fields,
  };
}

/** PASTE: the ops that put a COPY on track `track` of scene `slot`. The target must already hold the field leaves (the save refuses the rest). */
export function pasteSampleOps(clip, slot, track, targetPad) {
  if (!clip) return [];
  const ops = [
    { op: 'smp', scene: slot, track, ref: clip.ref, frames: clip.frames },
    { op: 'rgn', scene: slot, track, start: clip.start, loopStart: clip.loopStart, length: clip.length },
  ];
  if (clip.grids && Array.isArray(targetPad?.grids)) ops.push({ op: 'slc', scene: slot, track, grids: clip.grids });
  for (const [field, value] of Object.entries(clip.fields)) {
    if (targetPad && targetPad[field] !== undefined && targetPad[field] !== value) ops.push({ op: 'trk', scene: slot, track, field, value });
  }
  return ops;
}

/** Peak |sample| of `channels` between buffer indexes i0 and i1. */
export function regionPeak(channels, i0, i1) {
  let peak = 0;
  for (const ch of channels || []) {
    const b = Math.min(ch.length, i1);
    for (let i = Math.max(0, i0); i < b; i += 1) { const v = Math.abs(ch[i]); if (v > peak) peak = v; }
  }
  return peak;
}

/** NORMALIZE: the VOLUME (0..127) that brings `peak` to full scale at the preview's linear taper (100 = unity). null when silent. */
export function normalizeVolume(peak) {
  if (!(peak > 1e-5)) return null;
  return clampInt(100 / peak, 0, 127);
}

/** GAIN step on VOLUME: +-8 (SHIFT +-1), clamped to 0..127. */
export const stepVolume = (v, delta, fine = false) => clampInt((Number.isFinite(v) ? v : 100) + delta * (fine ? 1 : 8), 0, 127);
