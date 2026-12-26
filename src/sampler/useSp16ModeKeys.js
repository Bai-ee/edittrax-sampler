'use client';

// SP-16 preview: the SCENE / PATTERN / MUTE / bar / step keys, REC, and the jog selector.
import { useCallback } from 'react';
import { nextLenMode, lengthFromBarKey } from './sp16-ember-seq';
import { FAV_SLOTS } from './sp16-lcd-consts';
import { nextBankWithScenes, BANK_NAMES } from './sp16-bank-follow-timing-view';
import { clamp, lengthText, sceneFlow, SCENE_FLOW_OFF, cycleIndex, starPeekEntry } from './sp16-preview-ui';

export function useSp16ModeKeys({
  bankInf, bank, hasBanks, osd, setBank, muteMode, setMuteMode, setLengthMode, stepMode, flow, shift, setShift, runFlow, setStepMode, setFlow,
  selScene, selPattern, leaveSceneScreen, viewMode, setLenMode, lenMode, slice, lengthMode, pattern, setBlock, reachBlocks, patEdit, showBlock, dispScene,
  dispPattern, patLength, setPage, stepHoldRef, selTrack, stepLock, project, setEmberPage, scenesBySlot, keySlot, scene, pickPattern,
}) {
  // SHIFT+SCENE: the next bank that holds scenes (the SCENE screen opens first when it is not showing). BANK page: the same through the bank letters.
  const cycleBank = useCallback(() => {
    const next = nextBankWithScenes(bankInf.has, bank);
    if (next === bank) { osd(hasBanks ? `BANK ${BANK_NAMES[bank]} ONLY` : 'NO BANK B-D YET: TAP SCENE'); return; }
    setBank(next); osd(`BANK ${BANK_NAMES[next]}`);
  }, [bankInf, bank, hasBanks, osd]);
  const onSceneKey = useCallback(() => {
    setMuteMode(false); setLengthMode(false);
    const open = stepMode === 'scene' && flow.phase !== 'off';
    if (shift) setShift(false);
    if (shift && open) { cycleBank(); return; }
    if (open) { runFlow({ type: 'confirm' }); setStepMode('steps'); return; } // SCENE again: commit the preview, or leave
    if (stepMode === 'scene') { setStepMode('steps'); return; }
    setStepMode('scene');
    setFlow(sceneFlow(SCENE_FLOW_OFF, { type: 'enter', cur: { scene: selScene, pattern: selPattern } }).state);
    if (shift) cycleBank();
  }, [stepMode, flow.phase, runFlow, selScene, selPattern, shift, cycleBank]);

  const onPatternKey = useCallback(() => {
    setMuteMode(false);
    if (shift) { // SHIFT+PATTERN: length mode (view only)
      setShift(false); leaveSceneScreen();
      if (viewMode === 'ember') setLenMode(nextLenMode); else setLengthMode((m) => !m); // EMBER: off, LENGTH, TRACK LENGTH, off
      setStepMode('steps');
      return;
    }
    if (lenMode) { setLenMode(0); return; }
    if (stepMode === 'scene') leaveSceneScreen();
    setStepMode((m) => (m === 'pattern' ? 'steps' : 'pattern'));
  }, [shift, lenMode, viewMode, stepMode, leaveSceneScreen]);

  const onMuteKey = useCallback(() => {
    leaveSceneScreen(); setLengthMode(false); setStepMode('steps');
    if (!muteMode) slice.off(); // the pad modes are exclusive, as on the unit
    setMuteMode((m) => !m);
  }, [leaveSceneScreen, muteMode, slice]);

  const onBarKey = useCallback((i) => {
    if (lengthMode) {
      if (viewMode === 'ember' && shift && pattern && !pattern.legacy) { // EMBER: SHIFT + BAR n picks the 4-bar group first
        setShift(false); setBlock(Math.min(i, reachBlocks - 1)); osd(`BARS ${i * 4 + 1}-${i * 4 + 4}`); return;
      }
      // REC armed (or EMBER): a bar key sets the length in whole bars, counted from the shown 64-step block
      if ((patEdit.armed || viewMode === 'ember') && pattern && !pattern.legacy) {
        const next = lengthFromBarKey(i, showBlock);
        patEdit.setLength(dispScene, dispPattern, next); osd(lengthText(next)); return;
      }
      osd(`${lengthText(patLength)} VIEW ONLY`);
      return;
    }
    leaveSceneScreen();
    setPage(i); setStepMode('steps');
  }, [lengthMode, viewMode, shift, reachBlocks, patLength, showBlock, leaveSceneScreen, osd, patEdit, pattern, dispScene, dispPattern]);

  // ── pattern edit (REC armed): step keys program the selected pad on the shown page; a held key (or SHIFT+tap on a set step) selects it for VELOCITY ──
  const STEP_HOLD_MS = 350;
  const editStepOf = (step) => ({ scene: dispScene, pattern: dispPattern, track: selTrack, step });
  const beginStepHold = useCallback((step, isOn) => {
    const hold = stepHoldRef.current;
    clearTimeout(hold.timer);
    hold.fired = false;
    if (!isOn) return;
    hold.timer = setTimeout(() => {
      hold.fired = true;
      const at = { scene: dispScene, pattern: dispPattern, track: selTrack, step };
      patEdit.setFocus(at);
      stepLock.latch(at);
    }, STEP_HOLD_MS);
  }, [patEdit, dispScene, dispPattern, selTrack, stepLock]);
  const endStepHold = useCallback(() => { clearTimeout(stepHoldRef.current.timer); }, []);
  const onEditStep = useCallback((step, isOn) => {
    const hold = stepHoldRef.current;
    if (hold.fired) { hold.fired = false; return; } // the hold already selected the step
    if (stepLock.held) { const same = stepLock.held.step === step; stepLock.unlatch(); if (same) return; } // a tap on the held step releases it
    if (shift && isOn) { patEdit.setFocus(editStepOf(step)); return; }
    if (!isOn && slice.stepOn(editStepOf(step))) return; // SLICE mode: an empty step goes on with the current slice
    patEdit.toggleStep(editStepOf(step), isOn);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [patEdit, shift, dispScene, dispPattern, selTrack, stepLock, slice]);
  const toggleRec = useCallback(() => {
    if (!project) { osd('OPEN A PROJECT'); return; }
    osd(patEdit.armed ? 'STEP EDIT OFF' : 'STEP EDIT ON');
    setEmberPage(null);
    patEdit.setArmed(!patEdit.armed);
  }, [project, patEdit, osd]);

  const onStepKey = useCallback((i) => {
    if (stepMode === 'scene') {
      if (flow.phase === 'scene') { if (scenesBySlot.has(keySlot(i))) runFlow({ type: 'pickScene', slot: keySlot(i) }); } else if (flow.phase === 'pattern') {
        const target = scenesBySlot.get(flow.preview);
        if (target?.patterns?.some((p) => p.index === i)) { runFlow({ type: 'pickPattern', index: i }); setStepMode('pattern'); }
      }
    } else if (stepMode === 'pattern') { if (scene?.patterns?.some((p) => p.index === i)) pickPattern(i); }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stepMode, flow.phase, flow.preview, scenesBySlot, scene, runFlow, pickPattern, bank]);

  return { onSceneKey, onPatternKey, onMuteKey, onBarKey, beginStepHold, endStepHold, onEditStep, toggleRec, onStepKey };
}

export function useSp16Jog({
  classicTrackOn, classicSample, bpmEdit, view, nudgeBpm, shift, voxScreenRef, stars, setStarSelId, starSel, setSlotSel, showBrowser, setCursor, vis,
  setSelTrack, setBpmEdit, tapPeek, slotSel, auditionSlot, cursor, toggleScene, requestOpen, openTarget, hitPad, selTrack,
}) {
  const jogDelta = useCallback((steps) => {
    if (classicTrackOn && classicSample.jog(steps)) return;
    if (bpmEdit && view === 'play') { nudgeBpm(steps * (shift ? 1 : 0.1)); return; }
    if (view === 'vox') { voxScreenRef.current?.move(steps); return; }
    if (view === 'favorites') { if (stars.length) setStarSelId(stars[cycleIndex(starSel < 0 ? (steps > 0 ? -1 : 0) : starSel, steps, stars.length)].id); return; }
    if (view === 'folders') { setSlotSel((c) => cycleIndex(c === null ? (steps > 0 ? -1 : 0) : c, steps, FAV_SLOTS)); return; }
    if (showBrowser) setCursor((c) => cycleIndex(c, steps, vis.length));
    else setSelTrack((t) => clamp(t + steps, 0, 15));
  }, [view, showBrowser, vis.length, stars, starSel, bpmEdit, nudgeBpm, shift, classicTrackOn, classicSample]);
  const jogPress = useCallback(() => {
    if (classicTrackOn && classicSample.press()) return;
    if (bpmEdit && view === 'play') { setBpmEdit(null); return; }
    if (view === 'vox') { voxScreenRef.current?.press(); return; }
    if (view === 'favorites') { if (starSel >= 0) tapPeek(starPeekEntry(stars[starSel])); return; }
    if (view === 'folders') { if (slotSel !== null) auditionSlot(slotSel, true); return; }
    if (showBrowser) {
      const r = vis[cursor];
      if (r?.kind === 'scene') { if (r.scene.songs.length) toggleScene(r.scene.key); else requestOpen(openTarget(r)); } else requestOpen(openTarget(r));
    } else hitPad(selTrack);
  },
    [view, slotSel, auditionSlot, showBrowser, vis, cursor, toggleScene, requestOpen, hitPad, selTrack, stars, starSel, tapPeek, bpmEdit,
    classicTrackOn, classicSample]);

  return { jogDelta, jogPress };
}
