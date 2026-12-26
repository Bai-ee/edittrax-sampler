'use client';

// SP-16 preview: loading a file (library, USB stick, package bytes from memory), the reset every load starts with, and the boot auto-load.
import { useCallback, useEffect, useRef } from 'react';
import { readSp16File } from './sp16-project-reader';
import { attachLfos, readProjectLfos } from './sp16-lfo';
import { arrangementOnAtLoad } from './sp16-arrangement-edit';
import { USB_ROOT_ID } from './sp16-usb-layout';
import { emptyTempoEdits, tempoBaseOf } from './sp16-bpm-edit';
import { fetchLibraryBytes, fetchPackageProject } from './sp16-library-client';
import { SCENE_FLOW_OFF, TRANSPORT_STOPPED } from './sp16-preview-ui';

const LAST_ITEM_KEY = 'loop.sp16LastItem'; // { rootId, path } of the last loaded file
const DEFAULT_SEEN_KEY = 'loop.sp16DefaultSeen'; // the server default last auto-opened (a changed default opens once)
const DEFAULT_ITEM_NAME = ''; // no default project: nothing opens until you pick a file
const SCN_PACKAGE_MIN_BYTES = 8 * 1024 * 1024; // a .scn over this opens through the per-member route like a .tpkg
const LIBRARY_LOCKED_TEXT = 'LIBRARY LOCKED: ENTER THE KEY'; // the load line when a file request comes back 401
const SAVED_NOTE_MS = 8000; // how long the note after opening a just-saved file stays on the load line

export function useSp16Loader({
  loadBusyRef, previewPausedRef, peekRef, voxRef, playerRef, tempoBaseRef, setTempoEdits, setBpmEdit, setTempoSaved, patEditResetRef, setArrEdit,
  setArrSel, projectRef, setProject, setFileRef, setMuteOv, setMuteMode, setStepMode, setPage, setTweakBy, setAutoArr, setArrSource, muteSoloRef,
  setFlow, setLengthMode, lengthModeRef, setConfirmItem, pendingPlayRef, playingRef, pausedRef, transportRef, setPlaying, setPaused, stepTickRef,
  setMeta, setArr, setShift, paintHead, setLoadMsg, setSelScene, setSelPattern, autoLoadedRef, loadTokenRef, setView, usbRef, setLock, roots,
  fileRefRootRef, incomingPackage, openRequest, refreshList, lock,
}) {
  // Everything a new file replaces: transport, selection, overrides, the AUTO TWEAK / AUTO ARR previews.
  const resetForLoad = useCallback(() => {
    loadBusyRef.current = true;
    previewPausedRef.current = false;
    peekRef.current?.stop('main');
    voxRef.current?.stop('main');
    playerRef.current?.stop();
    playerRef.current?.setProject(null); // drops in-flight sample loads of the previous file (and its gain / arrangement overrides)
    tempoBaseRef.current = null;
    setTempoEdits(emptyTempoEdits());
    setBpmEdit(null);
    setTempoSaved(null);
    patEditResetRef.current?.();
    setArrEdit(false);
    setArrSel(null);
    projectRef.current = null;
    setProject(null);
    setFileRef(null);
    setMuteOv({});
    setMuteMode(false);
    setStepMode('steps');
    setPage(0);
    setTweakBy({}); setAutoArr(null); setArrSource('file');
    muteSoloRef.current = null;
    setFlow(SCENE_FLOW_OFF);
    setLengthMode(false);
    lengthModeRef.current = false;
    setConfirmItem(null);
    const pend = pendingPlayRef.current; // PLAY pressed while an earlier load was running stays wanted
    playingRef.current = pend;
    pausedRef.current = false;
    transportRef.current = pend ? { phase: 'playing', tails: false } : TRANSPORT_STOPPED;
    setPlaying(pend);
    setPaused(false);
    stepTickRef.current = null;
    setMeta(null);
    setArr(false);
    setShift(false);
    paintHead();
  }, [paintHead]);

  // A load that ends without a project: the wanted PLAY is dropped and the key un-lights.
  const failLoad = useCallback((msg) => {
    loadBusyRef.current = false; pendingPlayRef.current = false;
    playingRef.current = false; transportRef.current = TRANSPORT_STOPPED; setPlaying(false);
    setLoadMsg(msg);
  }, []);

  // Parsed file -> player + screen. o: { members, pkgPath, rootId, fileKey, slot (land on it), wasLive (LIVE CYCLE), remember (last-item key) }.
  const applyParsed = useCallback((parsed, ref, o) => {
    if (o.members) parsed.members = o.members; // package samples stay on the server, fetched per member
    tempoBaseRef.current = tempoBaseOf(parsed);
    projectRef.current = parsed; // raw package bytes (parsed.samples) live in this ref only, never in React state
    const wanted = Number.isInteger(o.slot) ? parsed.scenes.find((s) => s.slot === o.slot && !s.empty) : null;
    const first = wanted || parsed.scenes.find((s) => s.slot === parsed.sceneIndex && !s.empty) || parsed.scenes.find((s) => !s.empty) || parsed.scenes[0];
    playerRef.current.setProject({
      scenes: parsed.scenes, samples: parsed.samples, members: parsed.members, pkgPath: o.pkgPath, rootId: o.rootId, fileKey: o.fileKey,
        bpm: parsed.bpm, swingRate: parsed.swingRate, arrangement: parsed.arrangement,
    });
    setProject({ ...parsed, samples: null }); setFileRef(ref);
    const arrOn = arrangementOnAtLoad(parsed); // the file's ARRANGEMENT flag: open in arrangement playback, as the unit does
    setArr(arrOn);
    // Open on the scene + pattern the file was saved on (like the unit), falling back to pattern 1.
    const savedPtn = first.slot === parsed.sceneIndex && Number.isInteger(parsed.patternIndex) && first.patterns?.some((p) => p.index === parsed.patternIndex) ? parsed.patternIndex : 0;
    setSelScene(first.slot); setSelPattern(savedPtn);
    playerRef.current.requestScene(first.slot, savedPtn);
    setLoadMsg('');
    loadBusyRef.current = false;
    const startNow = !!o.wasLive || pendingPlayRef.current;
    pendingPlayRef.current = false;
    if (startNow) { // LIVE CYCLE, or PLAY pressed while loading: it starts playing at once
      peekRef.current?.stop('main');
      voxRef.current?.stop('main');
      playingRef.current = true; transportRef.current = { phase: 'playing', tails: false }; setPlaying(true);
      playerRef.current.play({ sceneSlot: first.slot, patternIndex: savedPtn, arr: arrOn, row: 0 }).then((ok) => {
        if (ok === false) { playingRef.current = false; transportRef.current = TRANSPORT_STOPPED; setPlaying(false); }
      });
    }
    if (o.remember) { try { localStorage.setItem(LAST_ITEM_KEY, JSON.stringify({ rootId: o.remember.rootId, path: o.remember.path })); } catch { /* private mode */ } }
    // Warm the first scenes (1-3) so the first tap / PLAY on any of them is instant.
    const warm = parsed.scenes.filter((s) => !s.empty && (s.slot < 3 || s.slot === first.slot)).sort((a,
      b) => (b.slot === first.slot) - (a.slot === first.slot));
    for (const s of warm) playerRef.current?.preloadScene(s.slot); // the opening scene first (the request queue is FIFO)
  }, []);

  // opts.slot lands on that scene; opts.stay keeps the PROJECT / OPEN list up; opts.live keeps playing (LIVE CYCLE).
  const loadItem = useCallback(async (item, opts = {}) => {
    const wasLive = !!opts.live && (playingRef.current || pausedRef.current);
    autoLoadedRef.current = true; // any explicit load (WAKE UP's stick project, a list pick) wins over a boot auto-load still waiting on the index
    const token = loadTokenRef.current + 1;
    loadTokenRef.current = token;
    const stale = () => loadTokenRef.current !== token;
    // Feedback first: switch to the play view with empty pads and a LOADING line until the project parses.
    setLoadMsg(`LOADING ${item.name}`);
    if (!opts.stay) setView('play');
    try {
      resetForLoad();
      let bytes = null;
      let members = null;
      let readName = item.name;
      if (item.rootId === USB_ROOT_ID) { // the stick is local: the whole file is read at once (package samples come from memory)
        bytes = await usbRef.current?.readFile(item.path);
        if (stale()) return;
        if (!bytes) { failLoad('USB FILE NOT FOUND'); return; }
      } else if (item.kind === 'tpkg' || (item.kind === 'scn' && item.size > SCN_PACKAGE_MIN_BYTES)) {
        // Fetch only the small .prj inside the package; samples come per member later. Any miss falls back to the whole file.
        const pkg = await fetchPackageProject(item.rootId, item.path);
        if (stale()) return;
        if (pkg.status === 401) { setLock('locked'); failLoad(LIBRARY_LOCKED_TEXT); return; }
        if (pkg.bytes && pkg.members) { bytes = pkg.bytes; members = pkg.members; readName = item.name.replace(/\.(tpkg|scn)$/i, '.prj'); }
      }
      if (!bytes) {
        const res = await fetchLibraryBytes({ op: 'file', root: item.rootId, path: item.path });
        if (stale()) return;
        if (res.status === 401) { setLock('locked'); failLoad(LIBRARY_LOCKED_TEXT); return; }
        bytes = res.bytes;
      }
      if (!bytes) { failLoad('LOAD FAILED'); return; }
      let parsed;
      try { parsed = await readSp16File(bytes, readName); } catch { parsed = null; }
      if (parsed) { try { attachLfos(parsed, await readProjectLfos(bytes, readName)); } catch { /* LFOs are optional */ } }
      if (stale()) return;
      if (!parsed) { failLoad('LOAD FAILED'); return; }
      if (!parsed.scenes.length) { failLoad(parsed.warnings[0] ? String(parsed.warnings[0]).slice(0, 80) : 'EMPTY'); return; }
      applyParsed(parsed, { rootId: item.rootId, path: item.path, name: item.name, ...(item.savePath ? { savePath: item.savePath } : {}) }, {
        members, pkgPath: members ? item.path : undefined, rootId: item.rootId, fileKey: `${item.rootId}:${item.path}`, slot: opts.slot,
          wasLive, remember: item.rootId === USB_ROOT_ID ? null : { rootId: item.rootId, path: item.path },
      });
    } catch (error) { // a throw anywhere (USB read, parse, apply) must not leave LOADING up
      console.warn('SP-16 load failed', error);
      if (!stale() && loadBusyRef.current) failLoad('LOAD FAILED'); // busy already cleared = the project was applied: keep the good load
    }
  }, [resetForLoad, applyParsed, failLoad]);

  // ── EXPORT PREVIEW: a package the ARRANGE view just built (bytes in memory, nothing fetched, uploaded or remembered) ──
  const rootsRef = useRef([]);
  rootsRef.current = roots;
  const lastIncomingId = useRef(null);
  // Opens package bytes from memory: an ARRANGE export (lands on its newly added scene) or a built FAV folder (lands on its first song).
  // Nothing is fetched, uploaded or remembered. o: { first, folderName, rootId, local (OPEN FILE), onParsed(parsed) (called once the file parsed) }.
  const loadFromMemory = useCallback((id, bytes, shown, o = {}) => {
    autoLoadedRef.current = true; // the default auto-load must not replace it
    const token = loadTokenRef.current + 1;
    loadTokenRef.current = token;
    const stale = () => loadTokenRef.current !== token;
    setLoadMsg(`LOADING ${shown}`); setView('play');
    resetForLoad();
    (async () => {
      try {
        let parsed;
        try { parsed = await readSp16File(bytes, shown); } catch { parsed = null; }
        if (parsed) { try { attachLfos(parsed, await readProjectLfos(bytes, shown)); } catch { /* LFOs are optional */ } }
        if (stale()) return;
        if (!parsed || !parsed.scenes.length) { failLoad('LOAD FAILED'); return; }
        const filled = parsed.scenes.filter((x) => !x.empty);
        const land = (o.first ? filled[0] : [...filled].reverse()[0]) || parsed.scenes[parsed.scenes.length - 1]; // an export: the newly added scene
        const rootId = o.rootId || fileRefRootRef.current || rootsRef.current[0]?.id || null; // library refs ($Int0 / $Ext0) of the set resolve here
        o.onParsed?.(parsed); // OPEN FILE sets its sample reader here, before the player asks for samples
        // OPEN FILE: a project from the user's computer opens on its saved scene, like a library file
        applyParsed(parsed, {
          rootId, path: null, name: shown, ...(o.local ? { local: true } : { preview: true, folderName: o.folderName }),
        }, { rootId, fileKey: `incoming:${id}`, slot: o.local ? undefined : land.slot, remember: null });
      } catch (error) { // as in loadItem: a throw (apply) must not leave LOADING up
        console.warn('SP-16 load failed', error);
        if (!stale() && loadBusyRef.current) failLoad('LOAD FAILED'); // busy already cleared = the project was applied: keep the good load
      }
    })();
  }, [resetForLoad, applyParsed, failLoad]);
  const incomingId = incomingPackage?.id ?? null;
  useEffect(() => {
    if (incomingId === null || lastIncomingId.current === incomingId) return;
    lastIncomingId.current = incomingId;
    loadFromMemory(incomingId, incomingPackage.bytes, String(incomingPackage.name || 'EXPORT'));
  }, [incomingId, incomingPackage, loadFromMemory]);

  const openReqId = openRequest?.id ?? null;
  const lastOpenReqId = useRef(null);
  const noteTimerRef = useRef(null); // the timer that clears the saved-file note
  const aliveRef = useRef(true);
  useEffect(() => { // set true on every mount: React StrictMode runs mount, cleanup, mount in dev
    aliveRef.current = true;
    return () => { aliveRef.current = false; clearTimeout(noteTimerRef.current); };
  }, []);
  useEffect(() => { // the key was accepted: the LIBRARY LOCKED line no longer applies (it would hide PEEK and sample progress)
    if (lock === 'open') setLoadMsg((m) => (m === LIBRARY_LOCKED_TEXT ? '' : m));
  }, [lock]);
  useEffect(() => {
    if (openReqId === null || lastOpenReqId.current === openReqId) return;
    lastOpenReqId.current = openReqId;
    autoLoadedRef.current = true; // the default auto-load must not replace it
    clearTimeout(noteTimerRef.current); // the previous request's note must not clear this one's
    const { rootId, path: itemPath, name, note } = openRequest;
    (async () => {
      await loadItem({ rootId, path: itemPath, name: name || itemPath.split('/').pop(), kind: 'tpkg', size: 0 });
      refreshList(true); // the file was just written: list it in PROJECT (fresh rescan)
      if (!note || !aliveRef.current) return;
      setLoadMsg((m) => (m === '' ? note : m)); // only after a successful load (a failure keeps its own message)
      clearTimeout(noteTimerRef.current);
      noteTimerRef.current = setTimeout(() => setLoadMsg((m) => (m === note ? '' : m)), SAVED_NOTE_MS);
    })();
  }, [openReqId, openRequest, loadItem, refreshList]);

  return { loadItem, loadFromMemory, openReqId };
}

export function useSp16AutoLoad({
  autoLoadedRef, project, items, defaultProjectRef, loadItem,
}) {
  // ── auto-load: a NEW server default (SP16_DEFAULT_PROJECT) opens once, then the last loaded file, else the default ──
  useEffect(() => {
    if (autoLoadedRef.current || project || !items.length) return;
    let last = null;
    try { last = JSON.parse(localStorage.getItem(LAST_ITEM_KEY) || 'null'); } catch { last = null; }
    const def = defaultProjectRef.current;
    const defItem = def ? items.find((i) => i.rootId === def.rootId && i.path === def.path) : null;
    let seen = '';
    try { seen = localStorage.getItem(DEFAULT_SEEN_KEY) || ''; } catch { seen = ''; }
    const defKey = defItem ? `${defItem.rootId}:${defItem.path}` : '';
    if (defItem && seen !== defKey) {
      autoLoadedRef.current = true;
      try { localStorage.setItem(DEFAULT_SEEN_KEY, defKey); } catch { /* private mode */ }
      loadItem(defItem);
      return;
    }
    const pick = (last && items.find((i) => i.rootId === last.rootId && i.path === last.path))
      || defItem
      || items.find((i) => i.path === `Projects/${DEFAULT_ITEM_NAME}`)
      || items.find((i) => i.name === DEFAULT_ITEM_NAME);
    if (pick) { autoLoadedRef.current = true; loadItem(pick); } // no pick yet: a later library batch may still bring one
  }, [items, project, loadItem]);
}
