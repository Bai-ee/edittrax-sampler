'use client';

// SP-16 preview, EMBER view: BROWSE and SAMPLING/EDIT for the session (useEmberSession). One audition for both pages, their state hooks,
// their dock cells and how the selector, its push and BACK act on them. `page` is the session's page; `d` the session input.
import {
  useCallback, useEffect, useMemo, useState,
} from 'react';
import useEmberBrowse from './useEmberBrowse';
import useEmberSampling from './useEmberSampling';
import useSp16SampleTools from '../useSp16SampleTools';
import { createSampleAudition } from '../sp16-sample-audition';
import { browseDock, samplingDock } from '../sp16-ember-sample-dock';

const SAMPLE_PAGES = ['browse', 'sampling'];
export const SAMPLE_TILE_PAGES = { browse: 'browse', 'sampling-edit': 'sampling' };
const TABS = { browse: 'BROWSE', sampling: 'SAMPLING/EDIT' };

/**
 * d: { on, project, scene, dispScene, selTrack, fileRef, fxPush, pushMany?, osd, shift, playerRef, sampleVer }; sound: useEmberSound (LOOP uses its
 * setField).
 */
export default function useEmberSamplePages(d, page, sound) {
  const [auditionState, setAuditionState] = useState({ status: 'idle', key: null });
  const audition = useMemo(() => (typeof window === 'undefined' ? null : createSampleAudition({ onState: setAuditionState })), []);
  useEffect(() => () => audition?.dispose(), [audition]);
  const safeAudition = useMemo(() => audition || {
    prime() {}, stop() {}, decode: async () => { throw new Error('NO AUDIO'); }, playBuffer: () => false, playChannels: () => false, dispose() {},
  }, [audition]);
  const common = {
    dispScene: d.dispScene, selTrack: d.selTrack, push: d.fxPush, osd: d.osd, playerRef: d.playerRef, audition: safeAudition,
  };
  const browse = useEmberBrowse({
    ...common, on: d.on && page === 'browse', scenes: d.project?.scenes, fileRef: d.fileRef, auditionState,
  });
  const sampling = useEmberSampling({
    ...common, on: d.on && page === 'sampling', scene: d.scene, shift: d.shift, sampleVer: d.sampleVer,
  });
  const tools = useSp16SampleTools({ // NORMALIZE, CHOP, COPY / PASTE (shared with the CLASSIC TRACK pages)
    scene: d.scene, dispScene: d.dispScene, selTrack: d.selTrack, push: d.fxPush, pushMany: d.pushMany, osd: d.osd, playerRef: d.playerRef,
      sampling, setField: sound.setField,
  });
  const isSamplePage = SAMPLE_PAGES.includes(page);
  const cells = useMemo(() => {
    if (page === 'browse') return browseDock(browse);
    if (page === 'sampling') return samplingDock(sampling, { onLoop: (v) => sound.setField('bLoop', v) });
    return null;
  }, [page, browse, sampling, sound]);
  /** Selector: BROWSE moves the list focus, SAMPLING/EDIT selects (and plays) a slice. false when not on these pages. */
  const jog = useCallback((steps) => {
    if (page === 'browse') { browse.move(steps); return true; }
    if (page === 'sampling') { sampling.selectSlice(steps); return true; }
    return false;
  }, [page, browse, sampling]);
  /** Selector push: BROWSE opens the folder or LOADs the sample, SAMPLING/EDIT plays the selected slice. */
  const press = useCallback(() => {
    if (page === 'browse') { browse.activate(); return true; }
    if (page === 'sampling') { sampling.playSlice(); return true; }
    return false;
  }, [page, browse, sampling]);
  /** BACK inside BROWSE: clears the search, then goes up a folder. true when it was handled here. */
  const back = useCallback(() => page === 'browse' && browse.back(), [page, browse]);
  const stopAudition = useCallback(() => safeAudition.stop(), [safeAudition]);
  return {
    browse, sampling, tools, auditionState, stopAudition, isSamplePage, cells,
      tab: isSamplePage ? `TRACK ${d.selTrack + 1} ${TABS[page]}` : null, jog, press, back,
  };
}
