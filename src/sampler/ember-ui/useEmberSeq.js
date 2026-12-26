'use client';

// SP-16 preview, EMBER view: the sequencing flows. Step keys edit directly on the SEQUENCE page (no REC), LENGTH and TRACK LENGTH modes,
// the PATTERN LENGTH pop-up and the SEQUENCE dock. Every edit goes through the preview's own edit hook (`patEdit`: length, timing, reset, probability,
// velocity ops); nothing here writes project data. `on` is whether the EMBER view is up: with it off every handler is inert.
import { useCallback, useRef } from 'react';
import { stepTiming, RESET_TEXT, rateText, lengthText, startText } from '../sp16-bank-follow-timing-view';
import {
  LEN_PATTERN, LEN_TRACK, nextLenMode, lengthFromStepKey, trackLoopFromKeys, modeText, lengthSummary, createRangeLatch,
} from '../sp16-ember-seq';
import { sequenceDock } from '../sp16-ember-seq-dock';
import { OSD_NORMAL_MS } from '../sp16-lcd-consts';

/**
 * @param {object} d the preview's own values and functions (see the call in Sp16Preview): on, seqOn, setSeqOn, lenMode, setLenMode, shift, setShift, pattern,
 * dispScene, dispPattern, selTrack, patLength, patEdit, editFocusOk, editProb, editVelocity, timingValue, timingReset, onEditStep, beginStepHold,
 * endStepHold,
 *   page, setPage, keys, evSteps, osd
 */
export default function useEmberSeq(d) {
  const {
    on, lenMode, setLenMode, shift, setShift, pattern, dispScene, dispPattern, selTrack, patLength, patEdit, editFocusOk, editProb,
      timingValue, timingReset, osd,
  } = d;
  const canEdit = on && !!pattern && !pattern.legacy;
  const latchRef = useRef(null); // TRACK LENGTH: the key-range latch (see createRangeLatch)
  if (latchRef.current === null) latchRef.current = createRangeLatch();
  const committedAt = useRef(0); // the click that follows a latched release is ignored

  const setPatternLength = useCallback((length) => {
    if (!canEdit) { osd('NO PATTERN HERE'); return; }
    patEdit.setLength(dispScene, dispPattern, length);
    osd(`LENGTH ${lengthSummary(length)}`, OSD_NORMAL_MS);
  }, [canEdit, patEdit, dispScene, dispPattern, osd]);

  const setLoop = useCallback((fields) => {
    if (!canEdit) { osd('NO PATTERN HERE'); return; }
    patEdit.setTrackTiming(dispScene, dispPattern, selTrack, fields);
    const t = { ...timingValue, ...fields };
    osd(`TRACK ${selTrack + 1} LEN ${lengthText(t.length)} START ${startText(t.start)} RATE ${rateText(t.rate)}`, OSD_NORMAL_MS);
  }, [canEdit, patEdit, dispScene, dispPattern, selTrack, timingValue, osd]);

  // a step key (or a step box on the SEQUENCE page) pressed in the current mode; `isOn` is the step as the screen shows it
  const pressStep = useCallback((step, isOn) => {
    if (lenMode === LEN_PATTERN) {
      if (shift) { setShift(false); setPatternLength(((step % 16) + 1) * 16); return; } // SHIFT in LENGTH mode: step n = n whole bars
      setPatternLength(lengthFromStepKey(step));
      return;
    }
    if (lenMode === LEN_TRACK) {
      if (Date.now() - committedAt.current < 600) return; // the pointer release already applied this press
      setLoop(trackLoopFromKeys(0, step)); // no pointer (keyboard): one key = loop 1..n
      return;
    }
    d.onEditStep(step, isOn);
  }, [lenMode, shift, setShift, setPatternLength, setLoop, d]);
  const holdStep = useCallback((step, isOn) => {
    if (lenMode === LEN_TRACK) latchRef.current.down(step); else d.beginStepHold(step, isOn);
  }, [lenMode, d]);
  const releaseStep = useCallback((step) => {
    if (lenMode === LEN_TRACK) {
      const r = latchRef.current.up(step);
      if (r) { committedAt.current = Date.now(); setLoop(trackLoopFromKeys(r.from === r.to ? 0 : r.from, r.to)); }
      return;
    }
    d.endStepHold();
  }, [lenMode, setLoop, d]);

  const dock = useCallback(({ shift: shiftOn }) => sequenceDock({
    shift: shiftOn,
    hasStep: editFocusOk,
    prob: editProb,
    timing: timingValue,
    reset: timingReset,
    ops: {
      prob: (delta) => patEdit.nudgeProb(delta, editProb),
      reset: (delta) => {
        if (!canEdit) { osd('NO PATTERN HERE'); return; }
        const mode = stepTiming('reset', timingReset, delta);
        patEdit.setReset(dispScene, dispPattern, mode);
        osd(`PATTERN RESET ${RESET_TEXT[mode]}`);
      },
      rate: (delta) => setLoop({ rate: stepTiming('rate', timingValue.rate, delta) }),
      length: (delta) => setLoop({ length: stepTiming('length', timingValue.length, delta) }),
    },
  }), [editFocusOk, editProb, timingValue, timingReset, patEdit, canEdit, dispScene, dispPattern, setLoop, osd]);

  return {
    ...d,
    canEdit,
    focusStep: patEdit.focus?.step,
    modeText: on ? modeText(lenMode, { patLength, track: selTrack, timing: timingValue }) : '',
    cycleLength: () => setLenMode(nextLenMode),
    setPatternLength,
    pressStep,
    holdStep,
    releaseStep,
    dock,
    nudgeVelocity: (delta) => patEdit.nudgeVelocity(delta, d.editVelocity, shift),
    defaultVelocity: patEdit.defaultVelocity,
  };
}
