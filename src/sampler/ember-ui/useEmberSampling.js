'use client';

// SP-16 preview, EMBER SAMPLING/EDIT: view state (zoom, mode, selected slice, DIVIDE count) and the edits of the selected track's region and slice
// grid. Every edit is one 'rgn' / 'slc' op of sp16-sample-edit.js through `push` (the shared edit list): the pad, CLASSIC, the player (next hit)
// and SAVE get it at once. The waveform is the player's own decode of the pad's sample (no second fetch).
import {
  useCallback, useEffect, useMemo, useRef, useState,
} from 'react';
import {
  padRegion, clampRegion, sliceBounds, sliceAt, addPoint, movePoint, deleteSlice, equalGrid, transientGrid, zoomWindow, knobStep, bufIndex,
  DIVIDE_STEPS,
} from '../sp16-slice-edit';
import { padSampleName } from '../sp16-preview-player';
import useDecodedPad from '../useDecodedPad';
import { OSD_LONG_MS, OSD_SHORT_MS } from '../sp16-lcd-consts';

/** d: { on (the page is up), scene, dispScene, selTrack, push, osd, shift, playerRef, sampleVer, audition } */
export default function useEmberSampling({
  on, scene, dispScene, selTrack, push, osd, shift, playerRef, sampleVer, audition,
}) {
  const [mode, setMode] = useState('region'); // 'region' (START / LOOP START / END drag) | 'slice' (slice points drag)
  const [zoom, setZoom] = useState(0);
  const [center, setCenter] = useState(null); // frame the zoom window centres on (null = the region)
  const [sel, setSel] = useState(0);
  const [divide, setDivide] = useState(16);
  const asked = useRef('');

  const pad = scene?.tracks?.[selTrack] || null;
  const pl = playerRef.current;
  const key = pl && pad?.sample ? pl.sampleKeyFor(scene, selTrack) : null;
  const sampleStatus = key ? pl.getSampleStatus(key) || 'idle' : 'none';
  const pcm = useDecodedPad(pl, !!key && sampleStatus === 'ok', dispScene, selTrack, sampleVer, [key, sampleStatus]);
  useEffect(() => { // the page asks the player for the sample once (a pad that never played may not be decoded yet)
    if (!on || !pl || !key || sampleStatus === 'ok' || sampleStatus === 'loading' || asked.current === key) return;
    asked.current = key;
    pl.preloadScene(dispScene, { tracks: [selTrack] });
  }, [on, pl, key, sampleStatus, dispScene, selTrack]);
  useEffect(() => { setZoom(0); setCenter(null); setSel(0); }, [selTrack, key]);
  useEffect(() => { if (!on) audition.stop(); }, [on, audition]);

  const total = pcm ? Math.round((pcm.channels[0].length * pcm.fileRate) / pcm.sampleRate) : 0;
  const region = useMemo(() => (total ? padRegion(pad, total) : null), [pad, total]);
  const grid = useMemo(() => (total ? sliceBounds(pad, total) : { points: [], explicit: false }), [pad, total]);
  const slices = Math.max(0, grid.points.length - 1);
  const safeSel = slices ? Math.min(sel, slices - 1) : 0;
  const view = useMemo(() => (total ? zoomWindow(total, zoom, center ?? (region ? (region.start + region.end) / 2 : total / 2)) : { v0: 0, v1: 1 }), [total, zoom, center, region]);
  const canEdit = !!(pad && total && region);

  const send = useCallback((op, say) => {
    try {
      push(op);
      if (say) osd(say, OSD_SHORT_MS);
      return true;
    } catch (error) { osd(`NOT APPLIED: ${String(error?.message || error).toUpperCase().slice(0, 48)}`, OSD_LONG_MS); return false; }
  }, [push, osd]);
  const setRegion = useCallback((next) => {
    if (!canEdit) return false;
    const r = clampRegion({ start: region.start, loopStart: region.loopStart, length: region.length, ...next }, total);
    if (r.start === region.start && r.length === region.length && r.loopStart === region.loopStart) return false;
    return send({ op: 'rgn', scene: dispScene, track: selTrack, ...r });
  }, [canEdit, region, total, send, dispScene, selTrack]);
  /** Moves one marker to a frame: 'start' keeps the END where it is, 'end' sets LENGTH, 'loop' sets LOOP START. */
  const setMarker = useCallback((which, frame) => {
    if (!canEdit) return false;
    if (which === 'start') { const end = region.end; const s = Math.min(Math.round(frame),
      end - 1); return setRegion({ start: s, length: end - s, loopStart: Math.max(s, region.loopStart) }); }
    if (which === 'end') return setRegion({ length: Math.round(frame) - region.start });
    return setRegion({ loopStart: Math.round(frame) });
  }, [canEdit, region, setRegion]);
  const setGrid = useCallback((points,
    say) => (canEdit ? send({ op: 'slc', scene: dispScene, track: selTrack, grids: points }, say) : false), [canEdit, send, dispScene, selTrack]);

  const auditionRange = useCallback((f0, f1, tag) => {
    if (!pcm) { osd('SAMPLE NOT LOADED YET'); return; }
    audition.prime();
    audition.playChannels(pcm, bufIndex(f0, pcm.fileRate, pcm.sampleRate), bufIndex(f1, pcm.fileRate, pcm.sampleRate), tag);
  }, [pcm, audition, osd]);
  const playSlice = useCallback((k = safeSel) => {
    if (slices && grid.points[k + 1] !== undefined) { setSel(k); auditionRange(grid.points[k],
      grid.points[k + 1], `slice-${k}`); } else if (region) auditionRange(region.start, region.end, 'region');
  }, [slices, grid, safeSel, region, auditionRange]);
  const playRegion = useCallback(() => { if (region) auditionRange(region.start, region.end, 'region'); }, [region, auditionRange]);
  const selectSlice = useCallback((delta, hear = true) => {
    if (!slices) { if (hear) playRegion(); return; }
    const k = ((safeSel + delta) % slices + slices) % slices;
    setSel(k);
    if (hear) playSlice(k);
  }, [slices, safeSel, playSlice, playRegion]);

  const addSlice = useCallback(() => {
    if (!canEdit) return;
    const pts = grid.points;
    const at = pts.length >= 2 ? (pts[safeSel] + pts[safeSel + 1]) / 2 : (region.start + region.end) / 2;
    const next = addPoint(pts, at, region);
    if (next === pts) { osd('NO ROOM FOR A SLICE HERE'); return; }
    if (setGrid(next, `SLICES ${next.length - 1}`)) setSel(next.indexOf(Math.round(at)));
  }, [canEdit, grid, safeSel, region, setGrid, osd]);
  const removeSlice = useCallback(() => {
    if (!canEdit || !slices) return;
    const next = deleteSlice(grid.points, safeSel);
    if (setGrid(next, next.length ? `SLICES ${next.length - 1}` : 'SLICES CLEARED')) setSel(Math.max(0, safeSel - 1));
  }, [canEdit, slices, grid, safeSel, setGrid]);
  const equal = useCallback(() => { if (canEdit && setGrid(equalGrid(region.start, region.end, divide), `EQUAL ${divide} SLICES`)) setSel(0); }, [canEdit, region, divide, setGrid]);
  const transient = useCallback(() => {
    if (!canEdit) return;
    const pts = transientGrid(pcm.channels, { fileRate: pcm.fileRate, bufRate: pcm.sampleRate, start: region.start, end: region.end, maxSlices: divide });
    if (!pts.length) { osd('NO TRANSIENTS FOUND'); return; }
    if (setGrid(pts, `${pts.length - 1} SLICES ON TRANSIENTS`)) setSel(0);
  }, [canEdit, pcm, region, divide, setGrid, osd]);
  const clearSlices = useCallback(() => { if (canEdit && (grid.explicit || slices)) setGrid([], 'SLICES CLEARED'); }, [canEdit, grid, slices, setGrid]);
  /** Drag end of slice boundary `i`. */
  const movePointTo = useCallback((i,
    frame) => { const next = movePoint(grid.points, i, frame, total); if (next !== grid.points) setGrid(next); }, [grid, total, setGrid]);
  const cycleDivide = useCallback((delta = 1) => setDivide((n) => DIVIDE_STEPS[(DIVIDE_STEPS.indexOf(n) + delta + DIVIDE_STEPS.length) % DIVIDE_STEPS.length]), []);
  const zoomBy = useCallback((delta, at = null) => {
    setZoom((z) => Math.min(12, Math.max(0, z + delta)));
    if (at !== null) setCenter(at); else if (center === null && region) setCenter(mode === 'slice' && slices ? (grid.points[safeSel] + grid.points[safeSel + 1]) / 2 : region.start);
  }, [center, region, mode, slices, grid, safeSel]);
  const pan = useCallback((frame) => setCenter(frame), []);
  /** Tap on the wave at a frame: picks the slice there and plays it (in either mode). */
  const tapFrame = useCallback((frame) => {
    const k = sliceAt(grid.points, frame);
    if (k >= 0) playSlice(k); else playRegion();
  }, [grid, playSlice, playRegion]);

  /** Knob step for the region markers (a share of the visible span; SHIFT = fine). */
  const step = knobStep(view.v1 - view.v0, shift);
  const nudge = useCallback((which, delta) => {
    if (!canEdit) return;
    const at = which === 'start' ? region.start : which === 'loop' ? region.loopStart : region.end;
    setMarker(which, at + delta * step);
    setCenter(at + delta * step);
  }, [canEdit, region, setMarker, step]);

  return useMemo(() => ({
    pad, name: padSampleName(pad), pcm, total, region, grid, slices, sel: safeSel, view, mode, setMode, zoom, divide, canEdit, sampleStatus, key,
    setMarker, nudge, movePointTo, addSlice, removeSlice, equal, transient, clearSlices, cycleDivide, zoomBy, pan, tapFrame, playSlice, playRegion, selectSlice,
  }), [pad, pcm, total, region, grid, slices, safeSel, view, mode, zoom, divide, canEdit, sampleStatus, key,
    setMarker, nudge, movePointTo, addSlice, removeSlice, equal, transient, clearSlices, cycleDivide, zoomBy, pan, tapFrame, playSlice,
      playRegion, selectSlice]);
}
