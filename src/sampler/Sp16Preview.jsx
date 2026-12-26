'use client';

// Loop Studio — SP-16 hardware PREVIEW (full-screen view, entered from the ARRANGE LCD, ◀︎ ARRANGE returns).
// APPROXIMATE: loads a .prj / .scn / .tpkg from the read-only library route and plays what the reader decodes.
// The whole unit is drawn at a fixed 1260x760 (CSS + SVG only, no images) and scaled to fit #loop-sp16-preview-layer.
// Pads count up from pad 1 at the bottom-left, as on the unit. Scene / pattern indices are zero-based in data, +1 on screen.
// Panel geometry lives in ONE percent table (LAYOUT in sp16-preview-ui.js). Workflow state machines (scene select, mute, transport) are pure and tested there.
// Per-step and per-trigger updates (playhead, BAR.BEAT.STEP, bar LEDs, pad flashes, meter) are written straight to the DOM
// through refs, so a running pattern re-renders nothing; React state only changes on scene / pattern / user actions.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { rowSections } from './sp16-auto-arrange';
import { PREVIEW_DEFAULT_STEPS, PREVIEW_MAX_STEPS, sampleSourceFor } from './sp16-preview-player';
import { baseName as voxBaseName } from './sp16-vox-ui';
import { CSS } from './sp16-preview-css';
import { padColor } from './sp16-pad-colors';
import { hasLengthOp, stepVelocityOf, stepProbOf, MIN_LENGTH } from './sp16-pattern-edit';
import { blockCount, blockKeys, blockLengthOf, MAX_BLOCKS } from './sp16-prob-block-view';
import useSp16PatternEdit from './useSp16PatternEdit';
import useSp16StepLocks from './useSp16StepLocks';
import useSp16SliceMode from './useSp16SliceMode';
import { useSp16LayoutState, useSp16LayoutMeasure } from './useSp16Layout';
import { useSp16Painter, useSp16Meter } from './useSp16Painter';
import { useSp16Library, useSp16LibraryIndex, useSp16IndexRefresh } from './useSp16Library';
import { useSp16LoadList, useSp16LoadCursor, useSp16LoadNav } from './useSp16LoadList';
import { useSp16Favorites, useSp16StarList } from './useSp16Favorites';
import { useSp16SlotDrag } from './useSp16SlotDrag';
import { useSp16FolderBuild } from './useSp16FolderBuild';
import { useSp16ArrangerEdit } from './useSp16ArrangerEdit';
import { useSp16AutoTools } from './useSp16AutoTools';
import { useSp16EmberStrips } from './useSp16EmberStrips';
import { useSp16UsbKeys } from './useSp16UsbKeys';
import { useSp16Player, useSp16TransportKeys, useSp16PlayKeys, peekActive } from './useSp16Transport';
import { useSp16Loader, useSp16AutoLoad } from './useSp16Loader';
import { useSp16ModeKeys, useSp16Jog } from './useSp16ModeKeys';
import { useSp16TempoEdit, useSp16TempoSave } from './useSp16TempoSave';
import { useSp16SceneManager } from './useSp16SceneManager';
import { renderSp16Stage } from './Sp16Stage';
import useEmberSession, { useViewMode } from './ember-ui/useEmberSession';
import useSp16ClassicSample from './useSp16ClassicSample';
import useEmberSeq from './ember-ui/useEmberSeq';
import { KNOB_DEFAULTS } from './Sp16Knob';
import { useSp16Drawer } from './Sp16PhoneDrawer';
import { makePadFace, sceneTint } from './sp16-pad-face';
import { installDevHooks } from './sp16-dev-hooks';
import { lcdLoadLabelOf } from './Sp16LcdBody';
import useSp16Usb from './useSp16Usb';
import useSp16LocalOpen from './useSp16LocalOpen';
import { USB_ROOT_ID } from './sp16-usb-layout';
import { two, NOT_IN_PREVIEW, TRACKS, BLOCK_STEPS, fileBase } from './sp16-lcd-consts';
import { SCENES_PER_BANK } from './sp16-format/constants';
import { bankInfo, newSceneBlocker, sceneLabel, emberInUse } from './sp16-bank-follow-timing-view';
import { emptyTempoEdits, tempoEdited } from './sp16-bpm-edit';
import { forgetKey, probeLibrary } from './sp16-library-client';
import {
  middleEllipsis, pageCount, trackEventSteps, clamp, UNIT_W, UNIT_H, LAYOUT, phoneLayout, barKeyStates, sceneFlow, SCENE_FLOW_OFF, mutePadHit,
  TRANSPORT_STOPPED, nextText, paramReadout, newestFirst,
} from './sp16-preview-ui';

const PEEK_IDLE = { status: 'idle', entryKey: null, patternIndex: -1, cls: '', label: '' };
const VOX_IDLE = { status: 'idle', id: null };

// Props (LoopStudio): onOpenInArrange({ project, sceneSlot, item[, tweak, arrangementRows] }) -> Promise<{ ok }>,
// incomingPackage { id, bytes, name } = an ARRANGE export to preview from memory (a new id loads it).
// openRequest { id, rootId, path, name, note? } = open that library file (SEND TO VIRTUAL SP16 just wrote it); note shows on the LCD after it loads.
export default function Sp16Preview({
  onOpenInArrange, incomingPackage, openRequest, onExit,
} = {}) {
  const [loadMsg, setLoadMsg] = useState('');
  const [project, setProject] = useState(null); // reader result
  const [fileRef, setFileRef] = useState(null); // { rootId, path, name }
  const [view, setView] = useState('load'); // load (PROJECT / OPEN list) | play (HOME) | arranger
  const [viewMode, setViewModeRaw] = useViewMode(); // classic (default) | ember: which glass draws the LCD (the same session either way)
  const [selScene, setSelScene] = useState(0);
  const [selPattern, setSelPattern] = useState(0);
  const [selTrack, setSelTrack] = useState(12); // the screen opens on TRACK 13 (top-left pad)
  const [page, setPage] = useState(0); // selected bar 0..3 (which 16 steps the step keys show); the bar LEDs show the PLAYING bar
  const [block, setBlock] = useState(0); // selected 64-step block 0..3 of a long pattern (the bar keys page inside it)
  const [arrEdit, setArrEdit] = useState(false); // ARRANGER EDIT switch: a row tap selects the row instead of playing it
  const [arrSel, setArrSel] = useState(null); // selected arranger row (index in the file's rows)
  const [stepMode, setStepMode] = useState('steps'); // steps | scene | pattern: what the 16 step keys show
  const [flow, setFlow] = useState(SCENE_FLOW_OFF); // scene select: scene key previews, a pattern key commits
  const [lenMode, setLenMode] = useState(0); // SHIFT+PATTERN: 0 off, 1 LENGTH (bar keys show the pattern length), 2 TRACK LENGTH (EMBER view only)
  const lengthMode = lenMode === 1;
  const setLengthMode = useCallback((v) => setLenMode((m) => ((typeof v === 'function' ? v(m === 1) : v) ? 1 : 0)), []);
  const [emberSeqOn, setEmberSeqOn] = useState(false); // EMBER view, SEQUENCE page up: the step keys edit without REC (set by useEmberSession)
  const [paused, setPaused] = useState(false);
  const [confirmItem, setConfirmItem] = useState(null); // OPEN while playing asks first
  const [muteMode, setMuteMode] = useState(false);
  const [muteOv, setMuteOv] = useState({}); // track -> bool, preview mutes layered over the file's muteSetting
  const [shift, setShift] = useState(false);
  const [bank, setBank] = useState(0); // the bank (0..3 = A..D) the scene keys and the SCENE screen show: scene key n = scene bank * 16 + n
  const [emberPage, setEmberPage] = useState(null); // null | 'bank' | 'follow' | 'timing' | 'fx': the EMBER edit pages that replace the soft keys
  const [arr, setArr] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [meta, setMeta] = useState(null); // { sceneSlot, patternIndex, bpm, length, arrRow }: changes at pattern boundaries only
  const [fxOn, setFxOn] = useState(false);
  const [sampleVer, setSampleVer] = useState(0);
  const { scale, setScale, layoutKey, setLayoutKey, phoneDims, setPhoneDims, phoneScrollRef, shellRef } = useSp16LayoutState();
  const drawer = useSp16Drawer();
  const [tweakBy, setTweakBy] = useState({}); // sceneSlot -> { result: autoTweakScene result, heard: bool } (A/B). Reset on every load.
  const [autoArr, setAutoArr] = useState(null); // { slot, seed, rows } the AUTO ARR rows of one scene (the file's own rows are never touched)
  const [arrSource, setArrSource] = useState('file'); // which rows the ARRANGER shows and PLAY follows: file | auto
  // tempo changes vs the file as opened: { project, scenes: { slot: bpm } } (see sp16-bpm-edit.js)
  const [tempoEdits, setTempoEdits] = useState(emptyTempoEdits);
  const [bpmEdit, setBpmEdit] = useState(null); // null | 'scene' | 'project': the HOME BPM edit row
  const [tempoSaved, setTempoSaved] = useState(null); // { file, rootId, path, inLibrary } of the last SAVE TO VIRTUAL of the current edits
  const [tempoSaving, setTempoSaving] = useState(false);
  const tempoBaseRef = useRef(null); // the file's own tempos, set when it opens
  const projectNowRef = useRef(null); // the project the screen shows (`project`, with tempo and step edits applied), mirrored for callbacks
  const patEditResetRef = useRef(null); // useSp16PatternEdit.reset (the hook is created after the loader that calls it)
  const [virtualOff, setVirtualOff] = useState(false); // same for TO VIRTUAL (no SP16_VIRTUAL_DIR): the button hides
  const [saveOff, setSaveOff] = useState(false); // the server answered 404: no export folder here, the button hides

  const playerRef = useRef(null);
  const projectRef = useRef(null); // the project as opened (reader result with raw package bytes); the base the edits are replayed on
  const playingRef = useRef(false);
  const loadTokenRef = useRef(0); // latest loadItem request wins
  const osdApi = useRef(null);
  const listRef = useRef(null);
  const stepTickRef = useRef(null); // latest step tick while playing (read by paintHead)
  const pageRef = useRef(0);
  const blockRef = useRef(0);
  const arrChangeRef = useRef(null); // arrangement edited: stop the transport and hand the rows to the player
  const pausedRef = useRef(false);
  const settlePreviewPauseRef = useRef(null);
  const previewPausedRef = useRef(false); // main is paused only because a PEEK / VOX audition took it
  const transportRef = useRef(TRANSPORT_STOPPED);
  const muteSoloRef = useRef(null); // SHIFT+pad solo emulation: { track, before }
  const lengthModeRef = useRef(false);
  const patLengthRef = useRef(PREVIEW_DEFAULT_STEPS);
  const stepModeRef = useRef('steps');
  const phoneRef = useRef(false); // phone layout is on (read by DOM writers that must not re-render)
  const knobsRef = useRef({ ...KNOB_DEFAULTS });
  const autoLoadedRef = useRef(false);
  const loadBusyRef = useRef(false); // a file is loading (project not in the player yet)
  const peekRef = useRef(null); // PEEK: the instant song audition (own player + context), see sp16-peek.js
  const voxRef = useRef(null); // VOX: one-shot audition of a vocal stem (own context), see sp16-vox-preview.js
  const voxScreenRef = useRef(null);
  const startPlayRef = useRef(null);
  const [peek, setPeek] = useState(PEEK_IDLE);
  const [vox, setVox] = useState(VOX_IDLE);
  const pendingPlayRef = useRef(false); // PLAY pressed during that load: it starts the moment the project lands
  const fileRefRootRef = useRef(null);
  const buildCacheRef = useRef(new Map()); // folderId -> { rev, bytes, name, report, lines }: built bytes, memory only

  fileRefRootRef.current = fileRef?.rootId || null;
  playingRef.current = playing;
  pageRef.current = page;
  blockRef.current = block;
  pausedRef.current = paused;
  lengthModeRef.current = lengthMode;
  stepModeRef.current = stepMode;

  const osd = useCallback((text, ms) => osdApi.current?.(text, ms), []);
  // Pattern editing (REC armed): step on/off, velocity, length, clear. The edit list is laid over the file's scenes and pushed into the player.
  const forgetSaved = useCallback(() => setTempoSaved(null), []);
  const onArrangement = useCallback((a) => arrChangeRef.current?.(a), []);
  const patEdit = useSp16PatternEdit({ projectRef, projectNowRef, setProject, playerRef, onEdited: forgetSaved, onArrangement });
  const usb = useSp16Usb({ phone: layoutKey === 'phone' }); // the user's USB stick on their computer (browser folder access), read-only until SAVE TO USB
  const usbRef = useRef(usb);
  usbRef.current = usb;
  const localOpenRef = useRef(null); // OPEN FILE: the sample reader of the open local project (useSp16LocalOpen)
  const [usbSaving, setUsbSaving] = useState(null); // { text, frac } while SAVE TO USB runs (and its result, briefly)
  const [usbOnly, setUsbOnly] = useState(true); // with a stick on, the PROJECT list shows the stick's files (the USB chip flips to everything)
  installDevHooks({ ops: () => patEdit.opsRef.current });
  patEditResetRef.current = patEdit.reset;
  const sliceOnRef = useRef(false); // SLICE pad mode is on (the player's trigger events read it)
  const stepHoldRef = useRef({ timer: 0, fired: false }); // a held step key selects the step (velocity) instead of toggling it

  const {
    stepFieldRef, stepKeyEls, barLedEls, padEls, tileEls, flashTimers, barL, barR, overLed, meterWake, paintHead, flash,
  } = useSp16Painter({ playingRef, pausedRef, stepTickRef, phoneRef, blockRef, lengthModeRef, patLengthRef, stepModeRef, pageRef });

  useSp16Player({
    playerRef, projectRef, usbRef, setSampleVer, stepTickRef, paintHead, setSelScene, setSelPattern, setMeta, sliceOnRef, flash, previewPausedRef,
    playingRef, pausedRef, transportRef, setPlaying, setPaused, loadBusyRef, startPlayRef, settlePreviewPauseRef, peekRef, voxRef, setPeek, setVox,
    flashTimers, meterWake, localRef: localOpenRef,
  });

  useSp16LayoutMeasure({ shellRef, setLayoutKey, phoneScrollRef, setPhoneDims, setScale, layoutKey });

  useSp16Meter({ playerRef, barL, barR, overLed, playingRef, meterWake });

  // ── library: probe, list ──
  const {
    lock, setLock, keyDraft, setKeyDraft, lockMsg, setLockMsg, roots, setRoots, listBusy, libIndex, setLibIndex, keyStored, setKeyStored,
    defaultProjectRef, refreshList, submitKey,
  } = useSp16Library();

  const forgetStoredKey = useCallback(async () => {
    forgetKey();
    setKeyStored(false);
    playerRef.current?.stop();
    playingRef.current = false;
    pausedRef.current = false;
    transportRef.current = TRANSPORT_STOPPED;
    setPlaying(false);
    setPaused(false);
    stepTickRef.current = null;
    setMeta(null);
    paintHead();
    setRoots([]); setView('load'); setLockMsg(''); setLock('checking');
    const s = await probeLibrary();
    if (s === 'open') refreshList(); else setLock(s);
  }, [refreshList, paintHead]);

  // ── items ──
  const items = useMemo(() => newestFirst((usb.root ? (usbOnly ? [usb.root] : [usb.root, ...roots]) : roots).flatMap((r) => r.items.filter((i) => ['prj', 'tpkg', 'scn'].includes(i.kind)).map((i) => ({ ...i, rootId: r.id, rootLabel: r.label })))), [roots, usb.root, usbOnly]);
  useSp16LibraryIndex({ lock, libIndex, items, setLibIndex });
  const {
    cursor, setCursor, expandedKey, setExpandedKey, loadPrefs, setLoadPrefs, entries, rows, rowIsCurrent, scenes, vis, sceneIsCurrent, currentIdx,
    songCount,
  } = useSp16LoadList({ items, libIndex, fileRef, selScene });

  const { loadItem, loadFromMemory, openReqId } = useSp16Loader({
    loadBusyRef, previewPausedRef, peekRef, voxRef, playerRef, tempoBaseRef, setTempoEdits, setBpmEdit, setTempoSaved, patEditResetRef, setArrEdit,
    setArrSel, projectRef, setProject, setFileRef, setMuteOv, setMuteMode, setStepMode, setPage, setTweakBy, setAutoArr, setArrSource, muteSoloRef,
    setFlow, setLengthMode, lengthModeRef, setConfirmItem, pendingPlayRef, playingRef, pausedRef, transportRef, setPlaying, setPaused, stepTickRef,
    setMeta, setArr, setShift, paintHead, setLoadMsg, setSelScene, setSelPattern, autoLoadedRef, loadTokenRef, setView, usbRef, setLock, roots,
    fileRefRootRef, incomingPackage, openRequest, refreshList, lock,
  });

  const { setFolderVirtualSent } = useSp16IndexRefresh({ setLibIndex, openReqId, view });

  useSp16AutoLoad({
    autoLoadedRef, project, items, defaultProjectRef, loadItem,
  });

  // ── derived scene state ──
  const scenesBySlot = useMemo(() => new Map((project?.scenes || []).map((s) => [s.slot, s])), [project]);
  const bankInf = useMemo(() => bankInfo(project?.scenes), [project]);
  const hasBanks = bankInf.has[1] || bankInf.has[2] || bankInf.has[3];
  const keySlot = (i) => bank * SCENES_PER_BANK + i; // the scene a scene key (0..15) stands for in the shown bank
  const live = playing || paused; // paused keeps the position on screen
  const dispScene = live && meta ? meta.sceneSlot : selScene;
  const dispPattern = live && meta ? meta.patternIndex : selPattern;
  const scene = scenesBySlot.get(dispScene) || null;
  const pattern = scene?.patterns?.find((p) => p.index === dispPattern) || null;
  const heldStepRef = useRef(null);
  const leaveMuteMode = useCallback(() => setMuteMode(false), []); // stable, so the `slice` object only changes with its own state
  const slice = useSp16SliceMode({ // SLICE pad mode: the pads play the selected track's slices
    scene, dispScene, dispPattern, pattern, selTrack, playerRef, sampleVer, patEdit, playing, stepTickRef, heldStepRef, shift, setShift,
      osd, flash, onEnter: leaveMuteMode,
  });
  sliceOnRef.current = slice.on;
  // the held step's locks (knobs 1-4)
  const stepLock = useSp16StepLocks({ patEdit, pattern, scene, dispScene, dispPattern, selTrack, shift, osd, slices: slice.slices });
  heldStepRef.current = stepLock.held;
  const patLength = live && meta && !hasLengthOp(patEdit.ops, dispScene,
    dispPattern) ? meta.length : (Number.isInteger(pattern?.length) && pattern.length > 0 ? Math.min(pattern.realLength || pattern.length,
      PREVIEW_MAX_STEPS) : PREVIEW_DEFAULT_STEPS);
  const blocks = blockCount(patLength);
  const reachBlocks = patEdit.armed || emberSeqOn ? Math.min(blocks + 1, MAX_BLOCKS) : blocks; // REC: one empty block past the end, to lengthen into it
  const showBlock = Math.min(block, reachBlocks - 1);
  const blockLength = blockLengthOf(patLength, showBlock);
  const longPattern = patLength > BLOCK_STEPS;
  // EMBER-only data on screen: a long pattern, a bank B-D scene, a follow rule, per-track timing
  const emberTag = longPattern || emberInUse({ scene, pattern });
  patLengthRef.current = Math.max(1, blockLength); // the bar LEDs follow the shown block
  const autoShown = arrSource === 'auto' && !!autoArr;
  const arrRows = ((autoShown ? autoArr.rows : project?.arrangement?.rows) || []).filter((r) => scenesBySlot.has(r.scene));
  const arrSecs = useMemo(() => (autoShown && scenesBySlot.get(autoArr.slot) ? rowSections(autoArr.rows, scenesBySlot.get(autoArr.slot)) : null), [autoShown, autoArr, scenesBySlot]);
  const bpm = bpmEdit === 'project' ? project?.bpm : bpmEdit === 'scene' ? (scene?.effectiveBpm ?? project?.bpm) : (live && meta ? meta.bpm : scene?.effectiveBpm ?? project?.bpm);
  const bpmTouched = tempoEdits.project !== null || Object.prototype.hasOwnProperty.call(tempoEdits.scenes, dispScene);
  // a USB file saves to the stick
  const canSaveTempo = !!fileRef?.local || (!!fileRef?.path && !!fileRef?.rootId && (fileRef.rootId === USB_ROOT_ID ? usb.status === 'on' : !virtualOff));
  useEffect(() => { setBlock(0); }, [dispScene, dispPattern]); // a pattern change starts at its first 64-step block
  useEffect(() => { setBank(dispScene >> 4); }, [dispScene]); // the scene keys follow the scene on screen
  const pages = pageCount(Math.max(1, blockLength));
  const showPage = Math.min(page, pages - 1);
  const previewSlot = flow.preview; // scene shown while the SCENE screen previews one
  const queuedChange = live && !arr && (selScene !== dispScene || selPattern !== dispPattern);
  const nextTxt = queuedChange ? nextText(true, selScene !== dispScene ? -1 : dispPattern, selPattern) : '';
  const tweakNow = tweakBy[dispScene] || null;
  const tweakHeard = tweakNow?.heard ? tweakNow : null; // the tweak is on and B (tweaked) is what plays
  const tweakRaw = (track) => { // tweaked VOLUME as raw SP-16 volume (100 = neutral); null when the track is not tweaked
    const t = tweakHeard?.result.tracks.find((x) => x.track === track);
    return t && !(t.notes || []).includes('no analysis') ? t.volumeRaw : null;
  };

  useEffect(() => { if (project) playerRef.current?.preloadScene(dispScene); }, [project, dispScene]);
  useEffect(() => { paintHead(); meterWake.current?.(); }, [page, stepMode, playing, paused, lengthMode, patLength, paintHead, viewMode]); // PLAY wakes the meter at once
  const { usbJumpRef } = useSp16LoadCursor({ currentIdx, view, setCursor, usb, vis, setConfirmItem, cursor, listRef });

  // ── actions ──
  // The file selection (selScene / selPattern) changes only here: scene select commits through commitScene.
  const commitScene = useCallback((slot, ptn) => {
    if (!scenesBySlot.has(slot)) return;
    setSelScene(slot); setSelPattern(ptn);
    playerRef.current?.requestScene(slot, ptn);
  }, [scenesBySlot]);

  const runFlow = useCallback((action) => {
    const r = sceneFlow(flow, action);
    setFlow(r.state);
    if (r.commit) commitScene(r.commit.scene, r.commit.pattern);
    return r;
  }, [flow, commitScene]);

  // Leaving the SCENE screen any way but a commit puts the old scene back (nothing was changed).
  const leaveSceneScreen = useCallback(() => {
    if (flow.phase !== 'off') { const r = runFlow({ type: 'cancel' }); if (r.restore) osd(`SCENE ${two(r.restore.scene + 1)}`); }
  }, [flow.phase, runFlow, osd]);

  const pickPattern = useCallback((idx) => {
    setSelPattern(idx);
    playerRef.current?.requestPattern(idx);
  }, []);

  const { startPlay, stopPlay, toggleArr, pressTransport } = useSp16TransportKeys({
    playerRef, playingRef, setPlaying, projectRef, loadBusyRef, pendingPlayRef, transportRef, arr, selScene, selPattern, startPlayRef,
    previewPausedRef, pausedRef, setPaused, stepTickRef, setMeta, paintHead, setArr, peekRef, voxRef, osd,
  });

  // ── FAV folders: the FAV soft key saves the loaded scene (a song); FOLDERS lists the folders and the 16 slots of the active one ──
  const {
    favDoc, favState, slotSel, setSlotSel, folderMode, setFolderMode, nameDraft, setNameDraft, saveLines, setSaveLines, folderMsg, setFolderMsg,
    favDocRef, slotClickBlockRef, slotMoveBusyRef, favRun, favFolder, chooseFavFolder, favRef, favItem, favToggle, pressFav, starToggle, folderFail,
    newFolder, startRename, submitRename, confirmDelete, moveSlot, removeSlot, slotIsLoaded, auditionSlot, clickSlot,
  } = useSp16Favorites({
    lock, view, fileRef, dispScene, dispPattern, project, scene, bpm, shift, setShift, osd, buildCacheRef, scenesBySlot, commitScene, playingRef,
    pressTransport, pendingPlayRef, items, loadItem,
  });

  const { slotListRef, slotDragStore, slotOpt,
    slotPointerDown } = useSp16SlotDrag({ favFolder, slotMoveBusyRef, setSlotSel, favRun, folderFail, slotClickBlockRef, view, slotSel, moveSlot });

  const {
    building, setBuilding, buildInfo, saving, saveProgress, buildAbortRef, saveFolder, sendFolderToVirtual, openFolder, exportFolder,
  } = useSp16FolderBuild({
    favDocRef, buildCacheRef, setFolderMsg, favFolder, setFolderMode, setSaveLines, refreshList, setSaveOff, osd, setFolderVirtualSent,
    setVirtualOff, loadFromMemory,
  });

  const { onPlayKey, onStopKey, playFromRow } = useSp16PlayKeys({
    view, favFolder, slotSel, slotIsLoaded, selScene, auditionSlot, pressTransport, peekRef, voxRef, stopPlay, setArr, transportRef, startPlay,
  });

  const { arrFileRows, arrSelRow, arrStep, arrInsert, arrDelete, arrMove, arrFlag, arrClip, arrCopy,
    arrPaste } = useSp16ArrangerEdit({ arrChangeRef, stopPlay, playerRef, project, arrEdit, viewMode, arrSel, shift, scenesBySlot, patEdit,
    setArrSel, osd });

  const isMuted = useCallback((track) => (track in muteOv ? muteOv[track] : !!scene?.tracks?.[track]?.muteSetting), [muteOv, scene]);

  const hitPad = useCallback((track) => {
    settlePreviewPauseRef.current?.(); // a pad press never meets a main transport an audition forgot to hand back
    if (slice.on && !muteMode) { slice.padHit(track); return; } // SLICE mode: pad n plays slice n of the selected track's page
    setSelTrack(track);
    if (muteMode) {
      const r = mutePadHit({ muted: Array.from({ length: TRACKS }, (_, t) => isMuted(t)), solo: muteSoloRef.current }, track, shift);
      muteSoloRef.current = r.solo;
      const next = {};
      r.muted.forEach((m, t) => { next[t] = m; playerRef.current?.setPreviewMute(t, m); });
      setMuteOv(next);
      if (shift) { setShift(false); osd(r.solo ? `SOLO TRACK ${two(track + 1)}` : 'SOLO OFF'); } else osd(`TRACK ${two(track + 1)} ${r.muted[track] ? 'MUTE' : 'ON'}`);
      return;
    }
    playerRef.current?.audition(dispScene, track);
  }, [muteMode, shift, isMuted, dispScene, osd, slice]);

  // ── AUTO TWEAK / A-B / AUTO ARR / TO ARRANGE (on-screen soft keys) ──
  const { autoTweak, toggleTweakAB, pressAutoArr, toggleArrSource, openInArrange } = useSp16AutoTools({
    playerRef, setMuteOv, scenesBySlot, dispScene, project, tweakBy, setTweakBy, osd, loadTokenRef, projectRef, autoArr, stopPlay, setAutoArr,
    setArrSource, setArr, leaveSceneScreen, setStepMode, setView, arrSource, onOpenInArrange, fileRef, autoShown,
  });

  // ── mode keys ──
  const { onSceneKey, onPatternKey, onMuteKey, onBarKey, beginStepHold, endStepHold, onEditStep, toggleRec, onStepKey } = useSp16ModeKeys({
    bankInf, bank, hasBanks, osd, setBank, muteMode, setMuteMode, setLengthMode, stepMode, flow, shift, setShift, runFlow, setStepMode, setFlow,
    selScene, selPattern, leaveSceneScreen, viewMode, setLenMode, lenMode, slice, lengthMode, pattern, setBlock, reachBlocks, patEdit, showBlock, dispScene,
    dispPattern, patLength, setPage, stepHoldRef, selTrack, stepLock, project, setEmberPage, scenesBySlot, keySlot, scene, pickPattern,
  });

  // ── screens ──
  const openBrowse = useCallback(() => { leaveSceneScreen(); setStepMode((m) => (m === 'scene' ? 'steps' : m)); setView('load'); }, [leaveSceneScreen]);
  const openArranger = useCallback(() => {
    if (!project) return;
    leaveSceneScreen();
    setStepMode((m) => (m === 'scene' ? 'steps' : m));
    setView('arranger');
  }, [project, leaveSceneScreen]);
  const openFolders = useCallback(() => { leaveSceneScreen(); setStepMode((m) => (m === 'scene' ? 'steps' : m)); setView('folders'); }, [leaveSceneScreen]);
  const openVox = useCallback(() => setView('vox'), []);
  const favReturnRef = useRef(null); // 'load' when FAVORITES was opened from the PROJECT list: BACK returns there instead of FOLDERS
  const openFavorites = useCallback(() => { favReturnRef.current = null; setView('favorites'); }, []);
  const openFavoritesFromProject = useCallback(() => { favReturnRef.current = 'load'; setView('favorites'); }, []);
  const goHome = useCallback(() => { if (view === 'vox' || view === 'favorites') setView('folders'); else if (project) setView('play'); else if (view === 'folders') setView('load'); }, [project, view]);
  // CLASSIC TRACK pages (TRACK key): BROWSE / EDIT / PLAYBACK of the selected track, on the same sample ops as EMBER.
  const classicSample = useSp16ClassicSample({
    on: viewMode !== 'ember', project, scene, dispScene, selTrack, fileRef, push: patEdit.fxEdit, pushMany: patEdit.pushMany, osd, shift, playerRef, sampleVer,
  });
  const classicTrackOn = viewMode !== 'ember' && !!classicSample.page && view === 'play' && !!project;
  useEffect(() => {
    installDevHooks({ edits: () => ({ ops: patEdit.opsRef.current, rootId: fileRef?.rootId, path: fileRef?.path, scene: dispScene }) });
  }, [patEdit.opsRef, fileRef, dispScene]);
  // BACK, in order: closes the CLASSIC TRACK page, cancels a running folder build, leaves rename / delete, else returns to HOME.
  const backKey = useCallback(() => {
    if (classicTrackOn && classicSample.back()) return;
    if (peekActive(peekRef.current?.getState())) { peekRef.current.stop('user'); return; }
    if (voxRef.current?.isActive()) { voxRef.current.stop('user'); return; }
    if (view === 'favorites' && favReturnRef.current === 'load') { favReturnRef.current = null; setView('load'); return; }
    if (view === 'vox' || view === 'favorites') { setView('folders'); return; }
    if (buildAbortRef.current) { buildAbortRef.current.abort(); setBuilding({ text: 'BUILD CANCELLING' }); return; }
    if (folderMode) { setFolderMode(null); return; }
    if (view !== 'play' && project) setView('play');
  }, [view, project, folderMode, classicTrackOn, classicSample]);
  const decorative = useCallback((name) => osd(name ? `${name} ${NOT_IN_PREVIEW}` : NOT_IN_PREVIEW), [osd]);
  const { usbWake, usbStop, usbPress } = useSp16UsbKeys({ usb, osd, setUsbOnly, usbJumpRef, loadItem, setView, setCursor });
  const localOpen = useSp16LocalOpen({ localRef: localOpenRef, loadFromMemory, picker: usb.supported, osd, fileRef, loadTokenRef });

  const setKnob = useCallback((name, v) => {
    knobsRef.current[name] = v;
    const p = playerRef.current;
    if (name === 'mainOut') { p?.setMainOut(v); peekRef.current?.setLevel(v); voxRef.current?.setLevel(v); }
    else p?.setFx({ [name]: v });
  }, []);
  const toggleFx = useCallback(() => {
    // Side effects outside the state updater (an updater runs during render; osd() updates another component).
    const next = !fxOn;
    setFxOn(next);
    playerRef.current?.setFx({ active: next });
    osd(next ? 'FILTER ON' : 'FILTER OFF');
  }, [fxOn, osd]);

  // ── PROJECT / OPEN list: jog / rows select, OPEN loads (asks first while playing) ──
  // an in-memory export preview, or a USB stick on a server without a library, needs no library
  const uiLock = (fileRef?.preview || fileRef?.local || (usb.root && lock === 'off')) && lock !== 'open' ? 'open' : lock;
  const localOnly = lock === 'off' && !usb.root; // no library here: LOAD shows OPEN FILE / OPEN FOLDER
  const peekEntry = peekActive(peek) ? entries.find((e) => e.key === peek.entryKey) : null;
  const peekStar = !peekEntry && peekActive(peek) && String(peek.entryKey).startsWith('star:') ? (favDoc?.stars || []).find((x) => `star:${x.id}` === peek.entryKey) : null;
  const peekSlotItem = !peekEntry && !peekStar && peekActive(peek) && String(peek.entryKey).startsWith('slot:') ? (favFolder?.items || []).find((x) => `slot:${x.id}` === peek.entryKey) : null;
  const peekSlotText = peekSlotItem ? `PEEK ${peek.label ? `${peek.label} ` : ''}${middleEllipsis(fileBase(String(peekSlotItem.path).split('/').pop()), 22)} S${two(peekSlotItem.slot + 1)}` : '';
  const peekText = peekStar ? `PEEK ${peek.label ? `${peek.label} ` : ''}${middleEllipsis(fileBase(String(peekStar.path).split('/').pop()), 22)} S${two(peekStar.slot + 1)}` : peekSlotText ? peekSlotText : peekEntry ? `PEEK ${peek.label ? `${peek.label} ` : ''}${middleEllipsis(fileBase(peekEntry.item.name), 22)}${peekEntry.slot === null ? '' : ` S${two(peekEntry.slot + 1)}`}` : '';
  const voxText = vox.status === 'playing' && vox.name ? `VOX ${middleEllipsis(voxBaseName(vox.name), 28)}` : '';
  const lcdMainRef = useRef(null);
  const showBrowser = uiLock === 'open' && (view === 'load' || (view !== 'folders' && view !== 'vox' && view !== 'favorites' && !project && !!loadMsg && !/^LOADING/.test(loadMsg)));
  useEffect(() => { // a new screen always starts at the top of the LCD viewport
    const el = lcdMainRef.current;
    if (el) { el.scrollLeft = 0; el.scrollTop = 0; }
  }, [layoutKey, view, showBrowser, uiLock]);
  // leaving the PROJECT, FAVORITES and FOLDERS lists ends a peek (and hands a paused main back)
  useEffect(() => { if (!showBrowser && view !== 'favorites' && view !== 'folders') peekRef.current?.stop('leave'); }, [showBrowser, view]);
  useEffect(() => { // a folder switch or a removed item ends a FOLDERS slot peek
    const k = String(peekRef.current?.getState()?.entryKey || '');
    if (k.startsWith('slot:') && !(favFolder?.items || []).some((x) => `slot:${x.id}` === k)) peekRef.current?.stop('leave');
  }, [favFolder]);
  useEffect(() => { if (view !== 'vox') voxRef.current?.stop('leave'); }, [view]); // leaving VOX ends a vox clip (and hands a paused main back)
  // Any audition ending (stop, error, ended by itself, view left) while the main transport is still held paused hands it back.
  useEffect(() => { settlePreviewPauseRef.current?.(); }, [peek, vox]);
  // The tap primes the peek player's AudioContext synchronously (iOS needs the gesture), then starts or stops that row.
  const tapPeek = useCallback((e) => {
    const pc = peekRef.current;
    if (!pc) return;
    pc.prime();
    pc.toggle({ key: e.key, item: { rootId: e.item.rootId, path: e.item.path, name: e.item.name, kind: e.item.kind, size: e.item.size }, slot: e.slot });
  }, []);
  const { setStarSelId, starScrollStore, starListRef, stars, starSel, starRef,
    moveStarSel } = useSp16StarList({ favDoc, slotMoveBusyRef, favRun, osd, favFolder, view, layoutKey });
  const { requestOpen, openTarget, toggleScene, cycleLoad } = useSp16LoadNav({
    playingRef, pausedRef, setConfirmItem, loadItem, expandedKey, setExpandedKey, setCursor, scenes, vis, cursor, fileRef, scenesBySlot, commitScene,
    project,
  });
  // ── BPM edit (HOME): scene tempo (0 = follow the project) or project tempo; the player uses it at once, SAVE TO VIRTUAL writes a new file ──
  projectNowRef.current = project;
  const { nudgeBpm, inheritBpm, toggleBpmEdit } = useSp16TempoEdit({
    tempoBaseRef, projectNowRef, tempoEdits, setTempoEdits, setTempoSaved, setProject, playerRef, project, scene, dispScene, bpmEdit, view, setView,
    setEmberPage, setBpmEdit, shift,
  });
  // ── EMBER pages: BANK, FOLLOW, TIMING and FX replace the soft keys like the BPM edit row ──
  const {
    followScope, setFollowScope, toggleBankPage, toggleFollowPage, toggleTimingPage, fxPage, toggleFxPage, timingValue, timingReset, stepTimingField,
    followRule, stepFollow, cycleEmberPage,
  } = useSp16EmberStrips({
    project, view, setView, leaveSceneScreen, setStepMode, patEdit, setBpmEdit, setEmberPage, arr, osd, scene, dispScene, selTrack, setSelTrack,
    shift, pattern, dispPattern,
  });
  const newScene = useCallback((empty) => {
    const blocker = newSceneBlocker(bankInf);
    if (blocker) { osd(blocker); return; }
    const idx = patEdit.addScene(dispScene, empty);
    if (idx === null) { osd('NO ROOM FOR A NEW SCENE'); return; }
    const base = tempoBaseRef.current; // the copy starts with the source scene's own tempo (0 = follow the project): that is its "as opened" value
    if (base) tempoBaseRef.current = { ...base, scenes: { ...base.scenes, [idx]: base.scenes[dispScene] ?? 0 } };
    setSelScene(idx); setSelPattern(0); setBank(idx >> 4);
    playerRef.current?.requestScene(idx, 0);
    osd(`NEW SCENE ${sceneLabel(idx, true)} ${empty ? 'EMPTY' : 'COPY'}`);
  }, [bankInf, patEdit, dispScene, osd]);
  const editedAny = tempoEdited(tempoEdits) || patEdit.ops.length > 0;
  const { saveTempo, openTempoSaved } = useSp16TempoSave({
    fileRef, editedAny, tempoSaving, setTempoSaving, patEdit, setUsbSaving, tempoEdits, usb, setTempoSaved, osd, refreshList, tempoSaved, loadItem,
    saveLocalFile: localOpen.saveFile,
  });
  const { jogDelta, jogPress } = useSp16Jog({
    classicTrackOn, classicSample, bpmEdit, view, nudgeBpm, shift, voxScreenRef, stars, setStarSelId, starSel, setSlotSel, showBrowser, setCursor,
    vis, setSelTrack, setBpmEdit, tapPeek, slotSel, auditionSlot, cursor, toggleScene, requestOpen, openTarget, hitPad, selTrack,
  });
  // The six encoders under the screen are the HOME parameters (view only): turning one shows the selected track's value.
  const encoderReadout = useCallback((i) => {
    const [label, value] = paramReadout(scene?.tracks?.[selTrack], i);
    osd(`${label} ${value}`);
  }, [scene, selTrack, osd]);

  // ── pad / tile faces ──
  // padFace reads the player's sample status through playerRef: sampleVer (bumped on every status change) keeps it fresh
  const padFace = useMemo(() => makePadFace({
    scene, playerRef, projectRef, isMuted,
  }), [scene, isMuted, sampleVer]);

  // ── sample progress for the displayed scene (re-renders on every sample event via sampleVer) ──
  let sampleProgress = null;
  if (project && scene) {
    let total = 0;
    let done = 0;
    for (let t = 0; t < TRACKS; t += 1) {
      const pad = scene.tracks?.[t];
      if (!pad?.sample || !sampleSourceFor(pad, projectRef.current?.samples, projectRef.current?.members)) continue;
      total += 1;
      const st = playerRef.current?.getSampleStatus(playerRef.current.sampleKeyFor(scene, t));
      if (st === 'ok' || st === 'failed' || st === 'missing') done += 1;
    }
    if (total && done < total) sampleProgress = `SAMPLES ${done}/${total}`;
  }

  // ── step keys: the selected track's events on the current page, or the scene / pattern map ──
  const selFace = useMemo(() => padFace(selTrack), [padFace, selTrack]);
  const evSteps = useMemo(() => trackEventSteps(pattern, selTrack), [pattern, selTrack]);
  const keys = blockKeys(showPage, patLength, showBlock);
  const editFocusOk = !!patEdit.focus && patEdit.focus.scene === dispScene && patEdit.focus.pattern === dispPattern && patEdit.focus.track === selTrack && evSteps.has(patEdit.focus.step);
  const editVelocity = editFocusOk ? stepVelocityOf(pattern, selTrack, patEdit.focus.step) : undefined;
  const editLength = (delta) => {
    if (!pattern || pattern.legacy) { osd('NO PATTERN HERE'); return; }
    // 4-step increments; over 64 = a long (EMBER) pattern
    patEdit.setLength(dispScene, dispPattern, clamp(patLength + delta * 4, MIN_LENGTH, PREVIEW_MAX_STEPS));
  };
  const editBlock = (delta) => setBlock(clamp(showBlock + delta, 0, reachBlocks - 1));
  const editProb = editFocusOk ? stepProbOf(pattern, selTrack, patEdit.focus.step) : undefined;
  const flowScene = flow.phase === 'pattern' ? scenesBySlot.get(flow.preview) : null; // scene whose patterns the step keys show while previewing
  const patScene = flowScene || scene;
  const curSceneTint = sceneTint(scene);
  const padKeyTint = (n) => padColor(padFace(n).num).base; // the colour pad n shows (its colour index, else its number), lit or not
  const barStatesRaw = barKeyStates({ selBar: showPage, length: Math.max(1, blockLength), lengthMode });
  const barStates = blockLength > 0 ? barStatesRaw : barStatesRaw.map((b) => ({ ...b, inRange: false, pressed: false, blue: false }));
  const stepTint = selFace.hasSample ? selFace.base : '#8a8d96';
  const noteText = scene?.empty ? 'EMPTY SCENE' : (scene?.patterns?.some((p) => p.legacy) ? 'LEGACY PATTERNS NOT PLAYED' : '');

  const phone = layoutKey === 'phone';
  phoneRef.current = phone;
  // phone: every box is a percent of the one-screen unit (phoneBoxes.W x phoneBoxes.H CSS px)
  const phoneBoxes = useMemo(() => (phone ? phoneLayout(phoneDims.w, phoneDims.h, viewMode === 'ember') : null), [phone, phoneDims.w, phoneDims.h, viewMode]);
  const layoutBoxes = phone ? phoneBoxes : LAYOUT;
  const UW = phone ? phoneBoxes.W : UNIT_W;
  const UH = phone ? phoneBoxes.H : UNIT_H;

  // ── EMBER view: one session for both glasses (the classic LCD and the EMBER LCD read the same state and call the same functions) ──
  const sceneScreen = stepMode === 'scene' && flow.phase !== 'off';
  const showPlay = useCallback(() => { leaveSceneScreen(); setStepMode((m) => (m === 'scene' ? 'steps' : m)); setView('play'); }, [leaveSceneScreen]);
  // the classic BPM / EMBER strips are not drawn in the EMBER view
  const setViewMode = (m) => {
    if (m === 'ember') { setBpmEdit(null); setEmberPage(null); }
    setLenMode(0);
    setViewModeRaw(m);
  };
  const toggleArrFromEmber = () => { // ARRANGEMENT: plays the rows and (file rows) sets the project's ARRANGEMENT flag, saved with the project
    if (!arrRows.length) { osd('NO ARRANGEMENT'); return; }
    toggleArr();
    if (arrSource === 'file' && project?.arrangement?.rows?.length) patEdit.arrangementEdit({ op: 'arr-on', on: !arr });
    osd(arr ? 'ARRANGEMENT OFF' : 'ARRANGEMENT ON');
  };
  const { sm, clearTrackSteps } = useSp16SceneManager({
    pattern, osd, dispScene, dispPattern, scenesBySlot, patEdit, selTrack, bank, setBank, bankInf, selScene, followScope, setFollowScope, followRule,
    stepFollow, newScene, nudgeBpm, inheritBpm, setBpmEdit, arr, bpm, bpmTouched, project, commitScene, scene, pickPattern,
  });
  const emberSeq = useEmberSeq({
    on: viewMode === 'ember', seqOn: emberSeqOn, setSeqOn: setEmberSeqOn, lenMode, setLenMode, shift, setShift, pattern, dispScene,
      dispPattern, selTrack, patLength, patEdit,
    editFocusOk, editProb, editVelocity, timingValue, timingReset, onEditStep, beginStepHold, endStepHold, page: showPage, setPage, keys,
      evSteps, osd, clearTrackSteps,
    sliceSteps: slice.stepSlices,
  });
  const ember = useEmberSession({
    sm, seq: emberSeq, on: viewMode === 'ember', setViewMode, view, project, uiLock, fileRef, shift, setShift, selTrack, setSelTrack, scene,
      scenesBySlot, tweakRaw, arrRows, arrSel, setArrSel, arr, autoArr, arrSource,
    meta, live, showBrowser, sceneScreen, showPlay, openBrowse, openArranger, backKey, stepLock, jogDelta, jogPress, openFolders,
      openFavorites, openVox, autoTweak, pressAutoArr, openInArrange,
    onOpenInArrange, saveTempo, canSaveTempo, tempoSaving, tempoSaved, editedAny, arrStep, arrInsert, arrMove, arrCopy, arrPaste, arrClip,
      playFromRow, decorative, osd, dispScene, fxPush: patEdit.fxEdit, pushMany: patEdit.pushMany, playerRef, sampleVer, slice, });
  // The one LCD busy screen (Sp16LoadPanel): which wait is running (probe, folder build, save, list) and how far it is (null = unknown).
  const busyLabel = usbSaving ? usbSaving.text : lcdLoadLabelOf({ uiLock, building, saving, saveProgress, listBusy, showBrowser, items });
  const busyFrac = usbSaving ? usbSaving.frac : saving ? (saveProgress?.frac ?? null) : building ? (building.frac ?? null) : null;
  const lcd = {
    arr, arrClip, arrCopy, arrDelete, classicSample, classicTrackOn, arrEdit, arrFileRows, arrFlag, arrInsert, arrMove, arrPaste, arrRows,
      arrSecs, arrSel, arrSelRow, arrSource, arrStep, autoArr, autoShown,
    autoTweak, bank, bankInf, barL, barR, bpm, bpmEdit, bpmTouched, buildInfo, building, canSaveTempo, chooseFavFolder, clickSlot, confirmDelete,
    confirmItem, cursor, cycleEmberPage, cycleLoad, decorative, dispPattern, dispScene, editBlock, editFocusOk, editLength, editProb, editVelocity,
    editedAny, ember, emberPage, emberSeq, emberTag, evSteps, expandedKey, exportFolder, favDoc, favFolder, favItem, favRef, favState, favToggle, fileRef,
    flow, folderMode, folderMsg, followRule, followScope, forgetStoredKey, fxPage, goHome, hasBanks, inheritBpm, items, keyDraft, keySlot, keyStored,
    keys, layoutKey, lcdMainRef, lengthMode, listBusy, listRef, live, loadItem, loadMsg, loadPrefs, localOnly, localOpen, lockMsg, longPattern, meta,
    moveSlot, moveStarSel, nameDraft, newFolder, newScene, nextTxt, noteText, nudgeBpm, onExit, onOpenInArrange, openArranger, openBrowse,
    openFavorites, openFavoritesFromProject, openFolder, openFolders, openInArrange, openTarget, openTempoSaved, openVox, osd, osdApi, padFace,
    patEdit, patLength, pattern, paused, peek, slice, peekText, phone, playFromRow, playing, pressAutoArr, pressFav, previewSlot, project, reachBlocks,
    removeSlot, requestOpen, rowIsCurrent, rows, sampleProgress, saveFolder, saveLines, saveOff, saveTempo, saving, scene, sceneIsCurrent, sceneTint,
    scenes, scenesBySlot, selFace, selScene, selTrack, sendFolderToVirtual, setArrEdit, setArrSel, setBank, setBpmEdit, setConfirmItem, setCursor,
    setEmberPage, setFolderMode, setFolderMsg, setFollowScope, setKeyDraft, setLoadPrefs, setNameDraft, setSelTrack, setStarSelId,
    shift, showBlock, showBrowser, slotDragStore, slotListRef, slotOpt, slotPointerDown, slotSel, songCount, starListRef, starRef, starScrollStore, starSel,
    starToggle, stars, startRename, stepFieldRef, stepFollow, stepMode, stepTimingField, submitKey, submitRename, tapPeek, tempoSaved, tempoSaving,
    tileEls, timingReset, timingValue, usb, usbPress, usbWake, usbOnly, toggleArr, toggleArrFromEmber, toggleArrSource, toggleBankPage,
      toggleBpmEdit, toggleFollowPage, toggleFxPage,
    toggleScene, toggleTimingPage, toggleTweakAB, tweakHeard, tweakNow, tweakRaw, uiLock, view, viewMode, virtualOff, vis, vox, voxRef, voxScreenRef,
    voxText,
  };

  // SLICE mode: the selector picks slices on the play screens (EMBER HOME, TRACK MENU, SEQUENCE; the CLASSIC play view); CLASSIC knobs 1 and 5 =
  // SLICE No. / AREA
  // the CLASSIC TRACK page owns the selector while it is up
  const sliceJog = slice.on && (ember.on ? ['home', 'trackmenu', 'sequence'].includes(ember.page) : view === 'play' && !showBrowser && !classicTrackOn);
  const sliceKnobs = slice.on && !showBrowser && view === 'play' && !classicTrackOn;
  const stageEl = renderSp16Stage({
    classicTrackOn, viewMode, project, decorative, view, setView, classicSample, muteMode, onMuteKey, slice, setShift, shift, patEdit, toggleRec,
    onStopKey, playing, onPlayKey, stepMode, onSceneKey, lengthMode, onPatternKey, stepLock, ember, backKey, openBrowse, layoutBoxes, curSceneTint, paused,
    keys, flow, keySlot, scenesBySlot, selScene, dispScene, previewSlot, padKeyTint, patScene, flowScene, dispPattern, arr, selPattern, evSteps,
    showBrowser, lenMode, pattern, editFocusOk, stepTint, phone, stepKeyEls, emberSeq, onStepKey, onEditStep, barStates, barLedEls, onBarKey, drawer,
    phoneBoxes, setViewMode, UW, UH, scale, layoutKey, setKnob, osd, overLed, fxOn, toggleFx, usb, usbStop, usbWake, padFace, selFace, selTrack, padEls,
    hitPad, lcd, lock, listBusy, loadMsg, sampleProgress, busyLabel, busyFrac, sliceKnobs, cycleLoad, encoderReadout, sliceJog, jogDelta, jogPress,
  });

  return (
    <div id="sp16-preview-shell" data-section="sp16-preview" data-layout={layoutKey} data-sample-ver={sampleVer} ref={shellRef}>
      <style id="sp16-preview-styles">{CSS}</style>
      {phone ? <div id="sp16-preview-phone-scroll" ref={phoneScrollRef}>{stageEl}</div> : stageEl}
    </div>
  );
}
