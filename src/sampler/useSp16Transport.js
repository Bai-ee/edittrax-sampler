'use client';

// SP-16 preview: the player, PEEK and VOX controllers (created once, revived and disposed together) and the transport keys.
import { useCallback, useEffect } from 'react';
import { createPreviewPlayer } from './sp16-preview-player';
import { createPeekController, makePeekDeps } from './sp16-peek';
import { createVoxPreviewController, makeVoxDeps } from './sp16-vox-preview';
import { KNOB_DEFAULTS } from './Sp16Knob';
import { installDevHooks, devScheduleLogger } from './sp16-dev-hooks';
import { USB_ROOT_ID } from './sp16-usb-layout';
import { LOCAL_ROOT_ID } from './sp16-local-open';
import { fetchLibraryBytes } from './sp16-library-client';
import { transport, TRANSPORT_STOPPED } from './sp16-preview-ui';

export const peekActive = (st) => st?.status === 'loading' || st?.status === 'playing';

export function useSp16Player({
  playerRef, projectRef, usbRef, setSampleVer, stepTickRef, paintHead, setSelScene, setSelPattern, setMeta, sliceOnRef, flash, previewPausedRef,
  playingRef, pausedRef, transportRef, setPlaying, setPaused, loadBusyRef, startPlayRef, settlePreviewPauseRef, peekRef, voxRef, setPeek, setVox,
  flashTimers, meterWake, localRef,
}) {
  // The player is created once; its events feed the UI at audio time.
  if (!playerRef.current && typeof window !== 'undefined') {
    playerRef.current = createPreviewPlayer({
      onSchedule: devScheduleLogger(),
      loadBytes: async (src, key, m) => {
        if (src.kind === 'pkg') return projectRef.current?.samples?.get(src.rel) || null;
        if (src.kind === 'pkgmember') {
          const r = await fetchLibraryBytes({ op: 'pkgmember', root: m.rootId, path: m.pkgPath, name: src.name });
          return r.bytes;
        }
        // OPEN FILE project: the picked folder only, never the library (no folder: missing)
        if (m.rootId === LOCAL_ROOT_ID) return (await localRef?.current?.readSample(src.ref)) || null;
        // USB project: the stick's Samples/ first, then the library
        if (m.rootId === USB_ROOT_ID) { const own = await usbRef.current?.readSample(src.ref); if (own) return own; }
        const r = await fetchLibraryBytes({ op: 'sample', root: m.rootId, ref: src.ref });
        return r.bytes;
      },
      onEvent: (e) => {
        if (e.type === 'sample') setSampleVer((v) => v + 1);
        else if (e.type === 'step') {
          meterWake.current?.();
          stepTickRef.current = e.tick;
          paintHead();
          const t = e.tick;
          if (t.followed) { setSelScene(t.sceneSlot); setSelPattern(t.patternIndex); } // a follow action moved the scene / pattern: the selection goes with it
          setMeta((prev) => (prev && prev.sceneSlot === t.sceneSlot && prev.patternIndex === t.patternIndex && prev.bpm === t.bpm && prev.length === t.length && prev.arrRow === t.arrRow
            ? prev : { sceneSlot: t.sceneSlot, patternIndex: t.patternIndex, bpm: t.bpm, length: t.length, arrRow: t.arrRow }));
        } else if (e.type === 'trigger') {
          meterWake.current?.();
          if (!sliceOnRef.current) flash(e.track); // SLICE mode: pads are slices, the hit pad flashes itself
        } else if (e.type === 'ended') {
          previewPausedRef.current = false;
          playingRef.current = false;
          pausedRef.current = false;
          transportRef.current = TRANSPORT_STOPPED;
          stepTickRef.current = null;
          setMeta(null);
          setPlaying(false); setPaused(false); paintHead();
        }
      },
    });
    playerRef.current.setMainOut(KNOB_DEFAULTS.mainOut);
    installDevHooks({ live: () => playerRef.current?.liveState() });
  }

  // PEEK and VOX auditions share these: pause the main transport once, hand it back on a user stop.
  // previewPausedRef = "the main transport is paused only because an audition took it": the single source of truth for handing it back.
  const pauseMainForPreview = () => {
    if (loadBusyRef.current || !playingRef.current || pausedRef.current || !projectRef.current) return false;
    const r = transport(transportRef.current, 'play');
    if (r.effect !== 'pause' || !playerRef.current?.pause()) return false;
    transportRef.current = r.state;
    playingRef.current = false;
    pausedRef.current = true;
    setPlaying(false);
    setPaused(true);
    previewPausedRef.current = true;
    return true;
  };
  const resumeMainFromPreview = () => {
    previewPausedRef.current = false;
    const r = transport(transportRef.current, 'play');
    if (r.effect !== 'resume') return;
    transportRef.current = r.state;
    pausedRef.current = false;
    playingRef.current = true;
    setPaused(false);
    setPlaying(true);
    Promise.resolve(playerRef.current?.resume()).then((ok) => {
      if (ok === false && playingRef.current) { playingRef.current = false; startPlayRef.current?.(); }
    });
  };

  // Safety net: if no audition is live but the main transport is still held paused by one (an exit path that missed its resume), hand it back.
  const settlePreviewPause = () => {
    if (!previewPausedRef.current) return;
    if (peekActive(peekRef.current?.getState()) || voxRef.current?.isActive()) return;
    resumeMainFromPreview();
  };
  settlePreviewPauseRef.current = settlePreviewPause;

  // PEEK controller, created once. It pauses the main transport only while its own audio plays, and hands it back on a user stop.
  if (!peekRef.current && typeof window !== 'undefined') {
    peekRef.current = createPeekController({
      ...makePeekDeps({}),
      pauseMain: pauseMainForPreview,
      resumeMain: resumeMainFromPreview,
      onState: setPeek,
    });
    peekRef.current.setLevel(KNOB_DEFAULTS.mainOut);
  }
  // VOX controller: same main-transport rules (a peek never runs here: leaving the PROJECT list already ended it).
  if (!voxRef.current && typeof window !== 'undefined') {
    voxRef.current = createVoxPreviewController({
      ...makeVoxDeps(),
      pauseMain: pauseMainForPreview,
      resumeMain: resumeMainFromPreview,
      onState: setVox,
    });
    voxRef.current.setLevel(KNOB_DEFAULTS.mainOut);
  }

  useEffect(() => {
    playerRef.current?.revive(); // strict mode: cleanup ran once already
    peekRef.current?.revive();
    voxRef.current?.revive();
    const timers = flashTimers.current;
    return () => {
      timers.forEach((t) => clearTimeout(t));
      peekRef.current?.dispose();
      voxRef.current?.dispose();
      playerRef.current?.dispose();
    };
  }, []);
}

export function useSp16TransportKeys({
  playerRef, playingRef, setPlaying, projectRef, loadBusyRef, pendingPlayRef, transportRef, arr, selScene, selPattern, startPlayRef,
  previewPausedRef, pausedRef, setPaused, stepTickRef, setMeta, paintHead, setArr, peekRef, voxRef, osd,
}) {
  const startPlay = useCallback(async (over = {}) => {
    const p = playerRef.current;
    // the player is the truth: a lit key over a stopped player must not swallow PLAY (paused only gets here when resume failed: start over)
    if (!p || (p.isPlaying() && !p.isPaused())) return;
    playingRef.current = true; setPlaying(true);
    if (!projectRef.current) { // still loading the file: PLAY always starts, so it is queued for the moment the project lands
      if (loadBusyRef.current) pendingPlayRef.current = true; else { playingRef.current = false; transportRef.current = TRANSPORT_STOPPED; setPlaying(false); }
      return;
    }
    const useArr = over.arr ?? arr;
    const ok = await p.play({
      sceneSlot: selScene, patternIndex: selPattern, arr: useArr, row: over.row ?? 0,
    });
    // null = cancelled by stop / ARR / load, which already set the UI
    if (ok === false) { playingRef.current = false; transportRef.current = TRANSPORT_STOPPED; setPlaying(false); }
  }, [selScene, selPattern, arr]);

  startPlayRef.current = startPlay;

  // Hard stop: everything silent, back to the start.
  const stopPlay = useCallback(() => {
    pendingPlayRef.current = false;
    previewPausedRef.current = false;
    playerRef.current?.stop();
    playingRef.current = false; pausedRef.current = false; transportRef.current = TRANSPORT_STOPPED;
    setPlaying(false);
    setPaused(false);
    stepTickRef.current = null;
    setMeta(null);
    paintHead();
  }, [paintHead]);

  const toggleArr = useCallback(() => {
    stopPlay();
    setArr((a) => !a);
  }, [stopPlay]);

  // PLAY pauses / resumes; the first STOP lets tails ring and returns to the start, the second STOP silences everything.
  // The key state follows the player: 'playing' / 'paused' that the player no longer has (a start that was cancelled, a sequence that ended
  // without its event) reads as stopped, so one PLAY starts and one STOP stops. A file still loading (PLAY queued for it) counts as playing.
  const pressTransport = useCallback((key) => {
    if (key === 'play') { peekRef.current?.stop('main'); voxRef.current?.stop('main'); } // main PLAY takes over from a peek / vox clip
    previewPausedRef.current = false; // any transport key is the user deciding: the preview no longer owns the pause
    const p = playerRef.current;
    const cur = transportRef.current;
    // STOP after the arrangement's last step but before its 'ended' event: still playing to the ear, so it is the soft first STOP
    const ending = key === 'stop' && cur.phase === 'playing' && !!p?.isEnding();
    const held = !p || loadBusyRef.current || pendingPlayRef.current || ending || (cur.phase === 'paused' ? p.isPaused() : p.isPlaying());
    const r = transport(cur.phase !== 'stopped' && !held ? TRANSPORT_STOPPED : cur, key);
    transportRef.current = r.state;
    if (r.effect === 'start') startPlay();
    else if (r.effect === 'pause') {
      if (p?.pause()) {
        playingRef.current = false;
        pausedRef.current = true;
        setPlaying(false);
        setPaused(true);
      } else if (p?.isPaused()) {
        // a resume still waiting on the audio context: PLAY keeps it resuming (the position is kept), never a stop. prime() inside this
        // tap resumes the context again: a first resume made outside a gesture (PEEK handing main back, Safari / iOS) can stay pending.
        p.prime();
        transportRef.current = { phase: 'playing', tails: false };
      } else {
        // still loading samples: nothing to pause, so cancel the pending start
        p?.stopSoft();
        pendingPlayRef.current = false;
        playingRef.current = false;
        transportRef.current = TRANSPORT_STOPPED;
        setPlaying(false);
      }
    } else if (r.effect === 'resume') {
      pausedRef.current = false; playingRef.current = true; setPaused(false); setPlaying(true);
      Promise.resolve(p?.resume()).then((ok) => {
        if (ok === false && playingRef.current) { playingRef.current = false; startPlay(); }
      });
    } else if (r.effect === 'stopSoft') {
      pendingPlayRef.current = false;
      p?.stopSoft();
      playingRef.current = false;
      pausedRef.current = false;
      setPlaying(false);
      setPaused(false);
      stepTickRef.current = null;
      setMeta(null);
      paintHead();
    } else if (r.effect === 'stopHard') { stopPlay(); osd('ALL OFF'); }
  }, [startPlay, stopPlay, paintHead, osd]);

  return { startPlay, stopPlay, toggleArr, pressTransport };
}

export function useSp16PlayKeys({
  view, favFolder, slotSel, slotIsLoaded, selScene, auditionSlot, pressTransport, peekRef, voxRef, stopPlay, setArr, transportRef, startPlay,
}) {
  // PLAY on FOLDERS with a not-yet-loaded song selected loads and plays that song; otherwise it is the normal transport key.
  const onPlayKey = useCallback(() => {
    const it = view === 'folders' ? favFolder?.items?.[slotSel] : null;
    if (it && !(slotIsLoaded(it) && selScene === it.slot)) { auditionSlot(slotSel, true); return; }
    pressTransport('play');
  }, [view, favFolder, slotSel, slotIsLoaded, selScene, auditionSlot, pressTransport]);
  // STOP while a peek / vox clip plays ends it and stops the main transport it paused: one STOP stops everything.
  const onStopKey = useCallback(() => {
    const audition = peekActive(peekRef.current?.getState()) || voxRef.current?.isActive();
    if (audition) {
      peekRef.current?.stop('main'); voxRef.current?.stop('main'); // 'main': the paused main transport is not handed back
      stopPlay();
      return;
    }
    pressTransport('stop');
  }, [pressTransport, stopPlay]);

  // ARRANGER: tap a row = play from it (ARRANGEMENT turns on).
  const playFromRow = useCallback((row) => {
    stopPlay();
    setArr(true);
    transportRef.current = transport(TRANSPORT_STOPPED, 'play').state;
    startPlay({ arr: true, row });
  }, [stopPlay, startPlay]);

  return { onPlayKey, onStopKey, playFromRow };
}
