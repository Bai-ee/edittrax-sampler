'use client';

// SP-16 preview: the EMBER edit pages (BANK, FOLLOW, TIMING, FX) that replace the soft keys.
import { useCallback, useState } from 'react';
import { RESET_TEXT, rateText, ruleSummary, startText, stepRule, stepTiming, lengthText as timingLengthText, trackTimingOf } from './sp16-bank-follow-timing-view';
import { OSD_LONG_MS, OSD_NORMAL_MS, two } from './sp16-lcd-consts';
import useSp16FxPage from './useSp16FxPage';

const EMBER_PAGES = ['bank', 'follow', 'timing', 'fx']; // the EMBER edit pages (BANK, FOLLOW, TIMING and FX), in the order the PAGE key cycles them

export function useSp16EmberStrips({
  project, view, setView, leaveSceneScreen, setStepMode, patEdit, setBpmEdit, setEmberPage, arr, osd, scene, dispScene, selTrack, setSelTrack, shift,
  pattern, dispPattern,
}) {
  const [followScope, setFollowScope] = useState('scene'); // the FOLLOW page edits the shown scene's or the shown pattern's rule

  const openEmber = useCallback((page) => {
    if (!project) return;
    if (view !== 'play') setView('play');
    leaveSceneScreen(); setStepMode((m) => (m === 'scene' ? 'steps' : m));
    patEdit.setArmed(false); setBpmEdit(null);
    setEmberPage((cur) => (cur === page ? null : page));
  }, [project, view, leaveSceneScreen, patEdit]);
  const toggleBankPage = useCallback(() => openEmber('bank'), [openEmber]);
  const toggleFollowPage = useCallback(() => {
    openEmber('follow');
    if (arr) osd('ARRANGEMENT PLAYING: FOLLOW ACTIONS ARE IGNORED', OSD_LONG_MS);
  }, [openEmber, arr, osd]);
  const toggleTimingPage = useCallback(() => openEmber('timing'), [openEmber]);
  // the FX page (the MIXER icon opens it)
  const fxPage = useSp16FxPage({ scene, dispScene, track: selTrack, setTrack: setSelTrack, push: patEdit.fxEdit, osd, shift });
  const toggleFxPage = useCallback(() => {
    openEmber('fx');
    if (scene && !scene.fx) osd('NO FX DATA IN THIS SCENE');
  }, [openEmber, scene, osd]);
  const timingValue = trackTimingOf(pattern?.timing, selTrack);
  const timingReset = pattern?.timing?.reset ?? 0;
  const stepTimingField = useCallback((field, delta) => {
    if (!pattern || pattern.legacy) { osd('NO PATTERN HERE'); return; }
    if (field === 'reset') {
      const mode = stepTiming('reset', timingReset, delta);
      patEdit.setReset(dispScene, dispPattern, mode);
      osd(`PATTERN RESET ${RESET_TEXT[mode]}`);
      return;
    }
    const value = stepTiming(field, timingValue[field], delta, { shift });
    patEdit.setTrackTiming(dispScene, dispPattern, selTrack, { [field]: value });
    const t = { ...timingValue, [field]: value };
    osd(`TRACK ${two(selTrack + 1)} LEN ${timingLengthText(t.length)} START ${startText(t.start)} RATE ${rateText(t.rate)}`, OSD_NORMAL_MS);
  }, [pattern, timingReset, timingValue, shift, patEdit, dispScene, dispPattern, selTrack, osd]);
  const followRule = followScope === 'scene' ? scene?.follow : pattern?.follow;
  const stepFollow = useCallback((field, delta) => {
    if (!scene || (followScope === 'pattern' && (!pattern || pattern.legacy))) { osd('NO PATTERN HERE'); return; }
    const next = stepRule(followRule, field, delta, { shift });
    patEdit.setFollow(dispScene, followScope === 'scene' ? null : dispPattern, next);
    osd(`${followScope === 'scene' ? 'SCENE' : 'PATTERN'} ${ruleSummary(next, followScope)}${arr ? ' (ARR ON: IGNORED)' : ''}`, OSD_NORMAL_MS);
  }, [scene, pattern, followScope, followRule, shift, patEdit, dispScene, dispPattern, arr, osd]);
  const cycleEmberPage = useCallback(() => setEmberPage((cur) => EMBER_PAGES[(EMBER_PAGES.indexOf(cur) + 1) % EMBER_PAGES.length]), []);
  return {
    followScope, setFollowScope, toggleBankPage, toggleFollowPage, toggleTimingPage, fxPage, toggleFxPage, timingValue, timingReset, stepTimingField,
    followRule, stepFollow, cycleEmberPage,
  };
}
