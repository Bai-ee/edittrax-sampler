'use client';

// SP-16 preview: the held step and its per-step locks. A step key held past the hold time latches the step (the touch stand-in for holding the key
// on the unit); while it is latched, knobs 1-4 (the EMBER dock cells or the CLASSIC encoders, both through the knob queue in useEmberSession) set its
// VELOCITY, PITCH, PROBABILITY and SLICE locks.
// Tapping the latched step again releases it; BACK clears its locks. Every edit is an op in the preview's edit list (`patEdit`).
import { useCallback, useEffect, useMemo, useState } from 'react';
import { stepProb, probText } from './sp16-prob-block-view.js';
import { padSlices, sliceIndexOf, PITCH_LOCK_MAX } from './sp16-step-lock-edit.js';
import { STOCK_STEPS } from './ember/pattern/long-pattern.mjs';
import { OSD_NORMAL_MS } from './sp16-lcd-consts.js';

const DASH = '--';
const PITCH_STEP = 100; // a semitone a click, SHIFT 10 cents
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

const pitchLockText = (c) => (Number.isFinite(c) ? `${c > 0 ? '+' : ''}${(c / 100).toFixed(c % 100 ? 2 : 0)} ST` : DASH);

/** The event of a step in the view model, or null. */
function stepEventOf(pattern, track, step) {
  const list = step >= STOCK_STEPS ? pattern?.extEvents : pattern?.events;
  return (list || []).find((e) => e.trackIndex === track && e.stepIndex === step) || null;
}

/** The next pitch lock (cents) one knob click from `cur` (undefined = no lock: the first click starts at 0). */
const nextPitch = (cur, delta, fine) => clamp((Number.isFinite(cur) ? cur : 0) + delta * (fine ? 10 : PITCH_STEP), -PITCH_LOCK_MAX, PITCH_LOCK_MAX);

/** The next slice index from `idx` (-1 = the pad's own region); stepping below 0 goes back to the region. */
const nextSlice = (idx, delta, n) => clamp(idx + delta, -1, n - 1);

/** The six lock cells for a held step: { id, label, short, text, ratio, lockable, turn }. Pure: `ops` = { velocity, pitch, prob, slice } (delta) => void. */
export function stepLockCells({ ev, pad, slices: given, ops = {} }) {
  const slices = given === undefined ? padSlices(pad) : given;
  const sIdx = sliceIndexOf(ev, slices);
  const cell = (id, label, short, text, turn, ratio = null) => ({
    id, label, short, text, ratio, lockable: true, turn: ev && turn ? turn : null,
  });
  return [
    cell('lock-velocity', 'VELOCITY', 'VEL', Number.isFinite(ev?.velocity) ? String(ev.velocity) : DASH, ops.velocity,
      Number.isFinite(ev?.velocity) ? ev.velocity / 127 : null),
    cell('lock-pitch', 'PITCH', 'PITCH', pitchLockText(ev?.pitch), ops.pitch,
      Number.isFinite(ev?.pitch) ? (ev.pitch + PITCH_LOCK_MAX) / (2 * PITCH_LOCK_MAX) : null),
    cell('lock-probability', 'PROBABILITY', 'PROB', probText(ev?.prob), ops.prob),
    cell('lock-slice', 'SLICE', 'SLICE', slices ? (sIdx >= 0 ? `${sIdx + 1}/${slices.length}` : DASH) : DASH, slices ? ops.slice : null),
    { id: 'lock-empty-5', label: '--', short: '--', text: DASH, ratio: null, lockable: false, turn: null },
    { id: 'lock-empty-6', label: '--', short: '--', text: DASH, ratio: null, lockable: false, turn: null },
  ];
}

/**
 * @param {object} d { patEdit, pattern, scene, dispScene, dispPattern, selTrack, shift, osd, slices } (`slices`: the selected pad's slice windows,
 *   sp16-slice-mode.js slicesOf with the decoded file length; omitted = padSlices of the pad alone)
 */
export default function useSp16StepLocks(d) {
  const {
    patEdit, pattern, scene, dispScene, dispPattern, selTrack, shift, osd,
  } = d;
  const givenSlices = d.slices;
  const [held, setHeld] = useState(null); // { scene, pattern, track, step } | null
  const ev = held ? stepEventOf(pattern, held.track, held.step) : null;
  const live = !!held && held.scene === dispScene && held.pattern === dispPattern && held.track === selTrack && !!ev;
  useEffect(() => { if (held && !live) setHeld(null); }, [held, live]); // another scene / pattern / track, or the step went off
  const pad = scene?.tracks?.[selTrack] || null;

  const latch = useCallback((at) => { setHeld(at); osd?.(`STEP ${at.step + 1} HELD: KNOBS SET LOCKS`, OSD_NORMAL_MS); }, [osd]);
  const unlatch = useCallback(() => setHeld(null), []);

  const ops = useMemo(() => {
    if (!live) return {};
    const lock = (kind, value) => patEdit.setLock(held, kind, value);
    return {
      velocity: (delta) => { patEdit.nudgeVelocity(delta, ev.velocity, shift); },
      pitch: (delta) => { const v = nextPitch(ev.pitch, delta, shift); lock('pitch', v); osd?.(`STEP ${held.step + 1} PITCH ${pitchLockText(v)}`); },
      prob: (delta) => { const v = stepProb(ev.prob, delta) || null; patEdit.setProb(held,
        v); osd?.(`STEP ${held.step + 1} PROB ${probText(v ?? undefined)}`); },
      slice: (delta) => {
        const slices = givenSlices === undefined ? padSlices(pad) : givenSlices;
        if (!slices) return;
        const i = nextSlice(sliceIndexOf(ev, slices), delta, slices.length);
        lock('slice', i < 0 ? null : slices[i]);
        osd?.(`STEP ${held.step + 1} SLICE ${i < 0 ? 'PAD' : `${i + 1}/${slices.length}`}`);
      },
    };
  }, [live, held, ev, pad, givenSlices, patEdit, shift, osd]);

  const cells = useMemo(() => (live ? stepLockCells({ ev, pad, slices: givenSlices, ops }) : null), [live, ev, pad, givenSlices, ops]);
  const clearLocks = useCallback(() => {
    if (!live) return false;
    patEdit.clearLocks(held);
    osd?.(`STEP ${held.step + 1} LOCKS CLEARED`);
    return true;
  }, [live, held, patEdit, osd]);

  return useMemo(() => ({
    held: live ? held : null, latch, unlatch, cells, tab: live ? `STEP ${held.step + 1} LOCK` : null, clearLocks,
  }), [live, held, latch, unlatch, cells, clearLocks]);
}
