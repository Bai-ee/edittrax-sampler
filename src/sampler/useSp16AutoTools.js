'use client';

// SP-16 preview: AUTO TWEAK, the A/B switch, AUTO ARR and TO ARRANGE.
import { useCallback, useRef } from 'react';
import { analyzeSample, autoTweakScene } from './sp16-auto-tweak';
import { autoArrangeScene } from './sp16-auto-arrange';
import { OSD_LONG_MS, OSD_NORMAL_MS } from './sp16-lcd-consts';

export function useSp16AutoTools({
  playerRef, setMuteOv, scenesBySlot, dispScene, project, tweakBy, setTweakBy, osd, loadTokenRef, projectRef, autoArr, stopPlay, setAutoArr,
  setArrSource, setArr, leaveSceneScreen, setStepMode, setView, arrSource, onOpenInArrange, fileRef, autoShown,
}) {
  const tweakBusyRef = useRef(false);
  // Puts a tweak into the player as preview overrides (gain replaces the pad volume; unmutes use the mute override map), or takes it out.
  const applyTweak = useCallback((slot, result, heard) => {
    const p = playerRef.current;
    const unmuted = [];
    for (const t of result.tracks) {
      const analysed = !(t.notes || []).includes('no analysis');
      p?.setTrackGainDb(t.track, heard && analysed ? t.gainDb : null, slot);
      if (t.unmute) { unmuted.push(t.track); p?.setPreviewMute(t.track, heard ? false : null); }
    }
    if (unmuted.length) setMuteOv((prev) => {
      const n = { ...prev };
      for (const t of unmuted) { if (heard) n[t] = false; else delete n[t]; }
      return n;
    });
  }, []);

  const autoTweak = useCallback(async () => {
    const sc = scenesBySlot.get(dispScene);
    if (!project || !sc || sc.empty || tweakBusyRef.current) return;
    const existing = tweakBy[sc.slot];
    if (existing) { // pressed while on: back to the file's own levels
      applyTweak(sc.slot, existing.result, false);
      setTweakBy((prev) => { const n = { ...prev }; delete n[sc.slot]; return n; });
      osd('TWEAK OFF');
      return;
    }
    const p = playerRef.current;
    const token = loadTokenRef.current;
    const proj = projectRef.current;
    tweakBusyRef.current = true;
    osd('TWEAK ANALYSING', OSD_LONG_MS);
    try {
      await p.preloadScene(sc.slot, { wait: true }); // the scene's samples must be decoded before they can be measured
      if (loadTokenRef.current !== token || projectRef.current !== proj) return;
      const analysis = new Map();
      for (let t = 0; t < 16; t += 1) {
        if (!sc.tracks?.[t]?.sample) continue;
        const d = p.getDecoded(sc.slot, t);
        if (d) analysis.set(t, analyzeSample(d.channels, d.sampleRate));
      }
      if (!analysis.size) { osd('TWEAK NO SAMPLES'); return; }
      const result = autoTweakScene(sc, analysis, { bpm: sc.effectiveBpm || project.bpm });
      applyTweak(sc.slot, result, true);
      setTweakBy((prev) => ({ ...prev, [sc.slot]: { result, heard: true } }));
      const tweakSummary = result.summary;
      osd(`TWEAK ${tweakSummary.changed} CHANGED ${tweakSummary.unmuted} UNMUTED TRIM ${tweakSummary.globalTrimDb.toFixed(1)}`, OSD_NORMAL_MS);
    } finally { tweakBusyRef.current = false; }
  }, [scenesBySlot, dispScene, project, tweakBy, applyTweak, osd]);

  const toggleTweakAB = useCallback(() => {
    const t = tweakBy[dispScene];
    if (!t) return;
    const heard = !t.heard;
    applyTweak(dispScene, t.result, heard);
    setTweakBy((prev) => ({ ...prev, [dispScene]: { ...t, heard } }));
    osd(heard ? 'B TWEAKED' : 'A ORIGINAL');
  }, [tweakBy, dispScene, applyTweak, osd]);

  // AUTO ARR: rows built from this scene go into the player as a preview arrangement; pressing again asks for the next seed.
  const pressAutoArr = useCallback(() => {
    const sc = scenesBySlot.get(dispScene);
    if (!project || !sc || sc.empty) return;
    const sameScene = autoArr && autoArr.slot === sc.slot;
    const key = (rows) => JSON.stringify(rows.map((r) => [r.pattern, r.repeats]));
    let seed = sameScene ? autoArr.seed + 1 : 1;
    let rows = autoArrangeScene(sc, { bars: 128, seed });
    // an alternative, when the scene has one
    for (let tries = 0; sameScene && rows.length && key(rows) === key(autoArr.rows) && tries < 12; tries += 1) { seed += 1; rows = autoArrangeScene(sc, { bars: 128, seed }); }
    if (!rows.length) { osd('AUTO ARR NO PATTERNS'); return; }
    stopPlay();
    playerRef.current?.setArrangement(rows);
    setAutoArr({ slot: sc.slot, seed, rows });
    setArrSource('auto'); setArr(true);
    leaveSceneScreen(); setStepMode((m) => (m === 'scene' ? 'steps' : m)); setView('arranger');
    osd(`AUTO ARR ${seed}`);
  }, [scenesBySlot, dispScene, project, autoArr, stopPlay, leaveSceneScreen, osd]);

  const toggleArrSource = useCallback(() => {
    if (!autoArr) return;
    stopPlay();
    const next = arrSource === 'auto' ? 'file' : 'auto';
    playerRef.current?.setArrangement(next === 'auto' ? autoArr.rows : null);
    setArrSource(next);
    osd(next === 'auto' ? 'AUTO ARRANGEMENT' : 'FILE ARRANGEMENT');
  }, [autoArr, arrSource, stopPlay, osd]);

  // TO ARRANGE: hands the live project (its ref: .samples / .members stay on it) to ARRANGE, with what the preview is hearing.
  const openInArrange = useCallback(async () => {
    if (!projectRef.current || !onOpenInArrange || fileRef?.local) return; // a file from the computer has no library path for ARRANGE
    const tw = tweakBy[dispScene];
    const req = {
      project: projectRef.current,
      sceneSlot: dispScene,
      item: { rootId: fileRef?.rootId ?? null, path: fileRef?.path ?? null },
      ...(tw?.heard ? { tweak: tw.result } : {}),
      ...(autoShown && autoArr.slot === dispScene ? { arrangementRows: autoArr.rows } : {}),
    };
    osd('TO ARRANGE', OSD_NORMAL_MS);
    try {
      const res = await onOpenInArrange(req);
      if (res && res.ok === false) osd(`TO ARRANGE FAILED ${String(res.error || '').slice(0, 24)}`.trim(), OSD_LONG_MS);
    } catch { osd('TO ARRANGE FAILED', OSD_LONG_MS); }
  }, [onOpenInArrange, tweakBy, dispScene, fileRef, autoShown, autoArr, osd]);
  return { autoTweak, toggleTweakAB, pressAutoArr, toggleArrSource, openInArrange };
}
