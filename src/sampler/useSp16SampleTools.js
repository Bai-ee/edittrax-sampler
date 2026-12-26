'use client';

// SP-16 preview: the sample tools both looks share (CLASSIC TRACK pages, EMBER SAMPLING/EDIT): NORMALIZE (track VOLUME), CHOP (slices to empty
// tracks), COPY / PASTE (a track's sample settings). Pure op building lives in sp16-sample-tools.js; this hook sends the ops through the shared edit
// list (`push`, or `pushMany` for one all-or-nothing commit) and says what happened on the OSD.
import { useCallback, useMemo, useState } from 'react';
import {
  chopToPadsOps, copySampleSettings, pasteSampleOps, regionPeak, normalizeVolume,
} from './sp16-sample-tools';
import { bufIndex } from './sp16-slice-edit';
import { OSD_LONG_MS, OSD_NORMAL_MS } from './sp16-lcd-consts';

/** d: { scene, dispScene, selTrack, push, pushMany?, osd, playerRef, sampling (useEmberSampling), setField (track field op) } */
export default function useSp16SampleTools({
  scene, dispScene, selTrack, push, pushMany, osd, playerRef, sampling, setField,
}) {
  const [clip, setClip] = useState(null); // COPY buffer
  const pad = scene?.tracks?.[selTrack] || null;
  /** Several ops in one commit (all or nothing) when the edit hook offers it, else one by one. */
  const sendMany = useCallback((ops) => {
    try {
      if (pushMany) {
        if (!pushMany(ops)) { osd('TOO MANY EDITS: SAVE FIRST', OSD_LONG_MS); return false; }
        return true;
      }
      for (const op of ops) push(op);
      return true;
    } catch (error) { osd(`NOT APPLIED: ${String(error?.message || error).toUpperCase().slice(0, 48)}`, OSD_LONG_MS); return false; }
  }, [push, pushMany, osd]);

  const normalize = useCallback(() => {
    const { pcm, region } = sampling;
    if (!pcm || !region) { osd('SAMPLE NOT LOADED YET'); return; }
    const peak = regionPeak(pcm.channels, bufIndex(region.start, pcm.fileRate, pcm.sampleRate), bufIndex(region.end, pcm.fileRate, pcm.sampleRate));
    const vol = normalizeVolume(peak);
    if (vol === null) { osd('REGION IS SILENT'); return; }
    if (vol === pad.volume) { osd(`TRACK ${selTrack + 1} ALREADY NORMALIZED`); return; }
    setField('volume', vol);
  }, [sampling, pad, selTrack, setField, osd]);

  const chop = useCallback(() => {
    const { grid, total } = sampling;
    if (!pad?.sample || !total) { osd('SAMPLE NOT LOADED YET'); return; }
    if (grid.points.length < 3) { osd('SLICE FIRST: NO SLICES TO CHOP'); return; }
    const res = chopToPadsOps({ tracks: scene.tracks, slot: dispScene, source: selTrack, points: grid.points, ref: pad.sample.raw, frames: total });
    if (!res.targets.length) { osd('NO EMPTY TRACKS FOR THE SLICES'); return; }
    if (!sendMany(res.ops)) return;
    playerRef.current?.preloadScene(dispScene, { tracks: res.targets });
    osd(`CHOP ${res.targets.length} SLICES TO TRACKS ${res.targets.map((t) => t + 1).join(' ')}${res.dropped ? ` (${res.dropped} LEFT OVER)` : ''}`, OSD_NORMAL_MS);
  }, [sampling, pad, scene, dispScene, selTrack, sendMany, osd, playerRef]);

  const copy = useCallback(() => {
    const c = copySampleSettings(pad, sampling.total);
    if (!c) { osd('NO SAMPLE TO COPY'); return; }
    setClip({ ...c, from: selTrack });
    osd(`COPIED TRACK ${selTrack + 1} SAMPLE`);
  }, [pad, sampling.total, selTrack, osd]);
  const paste = useCallback(() => {
    if (!clip) { osd('COPY A TRACK FIRST'); return; }
    if (!pad) { osd('NO TRACK DATA'); return; }
    const ops = pasteSampleOps(clip, dispScene, selTrack, pad);
    if (!sendMany(ops)) return;
    playerRef.current?.preloadScene(dispScene, { tracks: [selTrack] });
    osd(`PASTED TO TRACK ${selTrack + 1}`);
  }, [clip, pad, dispScene, selTrack, sendMany, osd, playerRef]);

  return useMemo(() => ({
    normalize, chop, copy, paste, clip,
  }), [normalize, chop, copy, paste, clip]);
}
