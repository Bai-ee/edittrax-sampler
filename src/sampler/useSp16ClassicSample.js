'use client';

// SP-16 preview, CLASSIC view: the TRACK pages (TRACK key), the unit's sample work on the selected track:
//   BROWSE   pick, search, audition and LOAD a sample (EMBER's useEmberBrowse: one 'smp' op)
//   EDIT     play region (START / LOOP START / END) and slice grid (EMBER's useEmberSampling: 'rgn' / 'slc' ops), CHOP TO PADS
//   PLAY     PITCH, TIME STRETCH, REVERSE, LOOP, TRIGGER MODE, VOLUME (gain), NORMALIZE, FADE IN / OUT (AMP ENV attack / release), COPY / PASTE
// One state for both looks: the same hooks EMBER uses, the same edit list (`push` = patEdit.fxEdit). Nothing new is written to the file format.
import {
  useCallback, useEffect, useMemo, useState,
} from 'react';
import useEmberSamplePages from './ember-ui/useEmberSamplePages';
import { stepTrackField, fieldText } from './sp16-ember-track';
import { TRACK_FIELDS } from './sp16-track-edit';
import { stepVolume } from './sp16-sample-tools';
import { OSD_LONG_MS, OSD_NORMAL_MS } from './sp16-lcd-consts';

export const CLASSIC_SAMPLE_PAGES = ['browse', 'edit', 'play'];
export const CLASSIC_SAMPLE_TITLES = { browse: 'BROWSE', edit: 'EDIT', play: 'PLAYBACK' };
const LABEL = {
  pitchCent: 'PITCH', stretchMode: 'TIME STRETCH', bReverse: 'REVERSE', bLoop: 'LOOP', triggerMode: 'TRIGGER MODE', volume: 'VOLUME',
  'amp.attackNorm': 'FADE IN', 'amp.releaseNorm': 'FADE OUT', 'amp.volumeIndex': 'AMP VELOCITY',
};

/** d: { on (CLASSIC glass), project, scene, dispScene, selTrack, fileRef, push, pushMany, osd, shift, playerRef, sampleVer } */
export default function useSp16ClassicSample(d) {
  const [page, setPage] = useState(null); // null | 'browse' | 'edit' | 'play'
  const { scene, dispScene, selTrack, push, osd, shift } = d;
  const pad = scene?.tracks?.[selTrack] || null;

  const send = useCallback((op) => {
    try {
      push(op);
      return true;
    } catch (error) { osd(`NOT APPLIED: ${String(error?.message || error).toUpperCase().slice(0, 48)}`, OSD_LONG_MS); return false; }
  }, [push, osd]);
  const setField = useCallback((field, value, track = selTrack) => {
    const p = scene?.tracks?.[track];
    if (!p || !TRACK_FIELDS[field]) { osd('NO TRACK DATA'); return false; }
    const ok = send({ op: 'trk', scene: dispScene, track, field, value });
    if (ok) {
      const g = field.startsWith('amp.') ? 'ampEnv' : null;
      const k = field.replace(/^amp\./, '');
      const next = g ? { ...p, [g]: { ...p[g], [k]: value } } : { ...p, [k]: value };
      osd(`TRACK ${track + 1} ${LABEL[field] || field.toUpperCase()} ${fieldText(next, field)}`, OSD_NORMAL_MS);
    }
    return ok;
  }, [scene, dispScene, selTrack, send, osd]);
  const sound = useMemo(() => ({ setField }), [setField]);

  const emberPage = page === 'browse' ? 'browse' : page === 'edit' ? 'sampling' : null;
  const smp = useEmberSamplePages({ ...d, on: d.on && !!page, fxPush: push }, emberPage, sound); // + the sample tools (NORMALIZE, CHOP, COPY / PASTE)
  const { sampling } = smp;
  useEffect(() => { // PLAYBACK needs the decoded sample for NORMALIZE (EDIT asks for it itself)
    if (d.on && page === 'play' && pad?.sample && !sampling.pcm) d.playerRef.current?.preloadScene(dispScene, { tracks: [selTrack] });
  }, [d.on, page, pad, sampling.pcm, dispScene, selTrack, d.playerRef]);

  /** TRACK key: opens the TRACK pages (EDIT when the track has a sample, else BROWSE); again closes them. */
  const toggle = useCallback(() => setPage((p) => (p ? null : (pad?.sample ? 'edit' : 'browse'))), [pad]);
  const close = useCallback(() => { smp.stopAudition(); setPage(null); }, [smp]);
  const cyclePage = useCallback(() => setPage((p) => CLASSIC_SAMPLE_PAGES[(CLASSIC_SAMPLE_PAGES.indexOf(p) + 1) % CLASSIC_SAMPLE_PAGES.length]), []);

  /** One PLAY page value step (-1 / +1). */
  const step = useCallback((field, delta) => {
    if (!pad?.sample) { osd('NO SAMPLE ON THIS TRACK'); return; }
    const value = field === 'volume' ? stepVolume(pad.volume, delta, shift) : stepTrackField(pad, field, delta, shift);
    if (value === undefined) { osd(`THIS TRACK HAS NO ${LABEL[field] || field.toUpperCase()}`); return; }
    setField(field, value);
  }, [pad, shift, setField, osd]);

  /** Selector knob / push while a page is up (false = not handled here). */
  const jog = useCallback((steps) => (page ? smp.jog(steps) : false), [page, smp]);
  const press = useCallback(() => (page ? smp.press() : false), [page, smp]);
  const back = useCallback(() => {
    if (!page) return false;
    if (smp.back()) return true;
    close();
    return true;
  }, [page, smp, close]);

  return {
    page, setPage, toggle, close, cyclePage, browse: smp.browse, sampling, auditionState: smp.auditionState, stopAudition: smp.stopAudition,
    pad, step, ...smp.tools, jog, press, back,
  };
}
