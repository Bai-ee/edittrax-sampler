'use client';

// SP-16 preview: SLICE pad mode (the [SLICE] key, as on the unit; see sp16-slice-mode.js for the manual sources). While it is on, the 16 pads play the
// selected track's slices (16 a page; SHIFT + SLICE = next page), the pad hit is the current slice, knob 1 / the selector pick slices and knob 5 the page.
// Programming: a held step + a slice pad = that step's slice lock; REC armed while playing = live record (quantised to the step); an empty step pressed
// in SLICE mode is switched on with the current slice. Every edit is an op of the preview's edit list (`patEdit`), so SAVE writes the same slice lock.
import {
  useCallback, useEffect, useMemo, useRef, useState,
} from 'react';
import { stepSeconds } from './sp16-preview-player';
import useDecodedPad from './useDecodedPad';
import { OSD_NORMAL_MS } from './sp16-lcd-consts';
import {
  slicesOf, sliceOfPad, pageOfSlice, pageCountOf, sliceText, pageText, sliceLockValue, liveRecordStep, sliceStepMap, sliceStepOps, stepIsOn, wrap,
} from './sp16-slice-mode';

const DASH = '--';
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const blank = (n) => ({ id: `slice-empty-${n}`, label: '--', short: '--', text: DASH, ratio: null, lockable: false, turn: null });

/** d: { scene, dispScene, dispPattern, pattern, selTrack, playerRef, sampleVer, patEdit, playing, stepTickRef, heldStepRef, shift, setShift, osd,
 *   flash, onEnter }
 *   (heldStepRef.current = the latched step of useSp16StepLocks, read at the pad hit) */
export default function useSp16SliceMode(d) {
  const {
    scene, dispScene, dispPattern, pattern, selTrack, playerRef, sampleVer, patEdit, playing, stepTickRef, heldStepRef, shift, setShift, osd, flash, onEnter,
  } = d;
  const [on, setOn] = useState(false);
  const [selBy, setSelBy] = useState({}); // track -> current slice
  const [pageBy, setPageBy] = useState({}); // track -> pad page
  const pad = scene?.tracks?.[selTrack] || null;
  const pl = playerRef.current;
  const pcm = useDecodedPad(pl, !!pad?.sample, dispScene, selTrack, sampleVer, [pad]);
  const total = pcm ? Math.round((pcm.channels[0].length * pcm.fileRate) / pcm.sampleRate) : 0;
  const slices = useMemo(() => (pad?.sample ? slicesOf(pad, total) : null), [pad, total]);
  const n = slices?.length || 0;
  const cur = n ? clamp(selBy[selTrack] ?? 0, 0, n - 1) : -1;
  const pages = pageCountOf(n);
  const page = clamp(pageBy[selTrack] ?? pageOfSlice(Math.max(0, cur)), 0, pages - 1);
  const asked = useRef('');
  useEffect(() => { // a pad that never played may not be decoded yet: the strip and a LENGTH-0 pad need it
    if (!on || !pl || !pad?.sample || pcm) return;
    const key = `${dispScene}:${selTrack}`;
    if (asked.current === key) return;
    asked.current = key;
    pl.preloadScene(dispScene, { tracks: [selTrack] });
  }, [on, pl, pad, pcm, dispScene, selTrack]);

  const setPage = useCallback((p) => setPageBy((m) => ({ ...m, [selTrack]: p })), [selTrack]);
  const hear = useCallback((i) => {
    const v = sliceLockValue(slices, i);
    if (v) pl?.audition(dispScene, selTrack, { slice: { startFrame: v.start, lengthFrames: v.length } });
  }, [slices, pl, dispScene, selTrack]);
  const select = useCallback((i, { audition = true } = {}) => {
    if (!n) return;
    const k = clamp(i, 0, n - 1);
    setSelBy((m) => ({ ...m, [selTrack]: k }));
    setPage(pageOfSlice(k));
    if (audition) hear(k);
  }, [n, selTrack, setPage, hear]);

  /** The [SLICE] key: on / off; SHIFT + SLICE with more than 16 slices = the next page of pads. */
  const key = useCallback(() => {
    if (shift) {
      setShift(false);
      if (on && pages > 1) {
        const p = (page + 1) % pages;
        setPage(p);
        osd(`SLICE ${pageText(p, n)}`);
        return;
      }
    }
    if (on) { setOn(false); osd('SLICE OFF'); return; }
    onEnter?.();
    setOn(true);
    osd(n ? `SLICE TRACK ${selTrack + 1} ${n} SLICES` : `SLICE TRACK ${selTrack + 1} NO SAMPLE`, OSD_NORMAL_MS);
  }, [shift, setShift, on, pages, page, setPage, n, selTrack, osd, onEnter]);
  const off = useCallback(() => setOn(false), []);

  /** A pad hit in SLICE mode (`padIndex` 0..15 = pad 1..16). */
  const padHit = useCallback((padIndex) => {
    if (!n) { osd(`TRACK ${selTrack + 1} NO SAMPLE`); return; }
    const i = sliceOfPad(padIndex, page, n);
    if (i < 0) { osd(`NO SLICE ON PAD ${padIndex + 1}`); return; }
    select(i);
    flash?.(padIndex);
    const value = sliceLockValue(slices, i);
    const label = sliceText(i, n);
    const heldStep = heldStepRef?.current;
    if (heldStep) { // hold the step key and hit the slice's pad
      patEdit.setLock(heldStep, 'slice', value);
      osd(`STEP ${heldStep.step + 1} SLICE ${label}`);
      return;
    }
    const tick = stepTickRef.current;
    if (patEdit.armed && playing && tick && pattern && !pattern.legacy && tick.sceneSlot === dispScene && tick.patternIndex === dispPattern) { // live record
      const frac = ((pl?.now() || 0) - (tick.at || 0)) / stepSeconds(tick.bpm);
      const step = liveRecordStep({ step: tick.step, frac, length: tick.length });
      if (step < 0) return;
      const at = { scene: dispScene, pattern: dispPattern, track: selTrack, step };
      patEdit.pushMany(sliceStepOps(at, stepIsOn(pattern, selTrack, step), value));
      osd(`REC STEP ${step + 1} SLICE ${label}`);
      return;
    }
    osd(`SLICE ${label}`);
  }, [n, page, select, flash, slices, heldStepRef, patEdit, stepTickRef, playing, pattern, dispScene, dispPattern, selTrack, pl, osd]);

  /** An empty step pressed in SLICE mode: on, with the current slice (hit the pad, then press the step key). True when it handled the press. */
  const stepOn = useCallback((at) => {
    const value = sliceLockValue(slices, cur);
    if (!on || !value) return false;
    patEdit.pushMany(sliceStepOps(at, false, value));
    patEdit.setFocus(at);
    osd(`STEP ${at.step + 1} SLICE ${sliceText(cur, n)}`);
    return true;
  }, [on, slices, cur, n, patEdit, osd]);

  const jog = useCallback((steps) => { if (n) select(wrap(cur + steps, n)); }, [n, cur, select]);

  const cells = useMemo(() => {
    if (!on) return null;
    return [
      {
        id: 'slice-number', label: 'SLICE No.', short: 'SLICE', text: sliceText(cur, n), ratio: n > 1 ? cur / (n - 1) : null, lockable: false,
        turn: n ? (delta) => select(cur + delta) : null,
      },
      blank(2), blank(3), blank(4),
      {
        id: 'slice-area', label: 'AREA', short: 'AREA', text: n ? pageText(page, n).replace('PADS ', '') : DASH,
          ratio: pages > 1 ? page / (pages - 1) : null, lockable: false,
        turn: pages > 1 ? (delta) => setPage(clamp(page + delta, 0, pages - 1)) : null,
      },
      blank(6),
    ];
  }, [on, cur, n, page, pages, select, setPage]);

  const stepSlices = useMemo(() => (on ? sliceStepMap(pattern, selTrack, slices) : new Map()), [on, pattern, selTrack, slices]);
  const view = useMemo(() => ({
    track: selTrack, cur, n, page, pages, slices, total, pcm, text: sliceText(cur, n), pageText: n ? pageText(page, n) : DASH,
  }), [selTrack, cur, n, page, pages, slices, total, pcm]);

  return useMemo(() => ({
    on, key, off, padHit, stepOn, jog, cells, tab: on ? `TRACK ${selTrack + 1} SLICE` : null, slices, cur, n, page, pages, stepSlices, view,
    /** The slice pad `padIndex` plays on the current page, or -1. */
    sliceOfPad: (padIndex) => (n ? sliceOfPad(padIndex, page, n) : -1),
  }), [on, key, off, padHit, stepOn, jog, cells, selTrack, slices, cur, n, page, pages, stepSlices, view]);
}
