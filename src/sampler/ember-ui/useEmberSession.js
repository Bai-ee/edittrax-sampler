'use client';

// SP-16 preview, EMBER view: the session. A view over what Sp16Preview already owns: it holds only the navigation (sp16-ember-nav.js) and the view switch,
// and turns panel keys, the selector and taps into calls of the preview's own functions (`host`). No project data is written here.
import {
  useCallback, useEffect, useMemo, useReducer, useRef, useState,
} from 'react';
import {
  initialNav, navReducer, topPage, focusOf, isFocused, pathText, headerSlots, wrapIndex,
} from '../sp16-ember-nav';
import { rowsFor, saveRowLive, TRACK_MENU_TILES } from '../sp16-ember-pages';
import { TILE_PAGES, isSoundPage } from '../sp16-ember-fx';
import { soundDockFor } from '../sp16-ember-sound-dock';
import { trackDock } from '../sp16-ember-track';
import useEmberSound from './useEmberSound';
import useEmberSamplePages, { SAMPLE_TILE_PAGES } from './useEmberSamplePages';
import { dockFor, dockTab } from '../sp16-ember-dock';
import { arrangerTable, focusIndexOf } from '../sp16-ember-arranger';
import { smDockArgs, bpmJogDelta } from '../sp16-ember-scene';

const TURN_SETTLE_MS = 1000; // a queued knob step that changes nothing (a limit) releases the queue after this
const TURN_QUEUE_MAX = 64; // steps held at most (a fast spin)

export const VIEW_KEY = 'sp16-preview-view'; // localStorage: 'classic' (default) | 'ember'
const readViewMode = () => { try { return localStorage.getItem(VIEW_KEY) === 'ember' ? 'ember' : 'classic'; } catch { return 'classic'; } };

/** The persisted classic / EMBER switch. */
export function useViewMode() {
  const [viewMode, setMode] = useState(readViewMode);
  const setViewMode = useCallback((m) => { setMode(m); try { localStorage.setItem(VIEW_KEY, m); } catch { /* private mode */ } }, []);
  return [viewMode, setViewMode];
}

/**
 * host (sound pages also use: dispScene, fxPush): { sm (SCENE MANAGER bundle, see Sp16Preview), on, setViewMode, view, project, uiLock, fileRef, shift,
 * setShift, selTrack, setSelTrack, scene, scenesBySlot, tweakRaw, arrRows, arrSel, setArrSel, arr, autoArr,
 *      arrSource, meta, live, showBrowser, sceneScreen, showPlay, openBrowse, openArranger, backKey, jogDelta, jogPress, openFolders, openFavorites, openVox,
 * autoTweak, pressAutoArr, openInArrange, onOpenInArrange, saveTempo, canSaveTempo, tempoSaving, tempoSaved, editedAny, arrStep, arrInsert,
 * playFromRow, decorative, osd,
 *      seq (the sequencing flows, see useEmberSeq.js), stepLock (the held step's lock dock, useSp16StepLocks.js), slice (SLICE pad mode, useSp16SliceMode.js) }
 */
export default function useEmberSession(host) {
  const [nav, dispatch] = useReducer(navReducer, undefined, initialNav);
  const { on, view, project } = host;
  const top = topPage(nav);
  const classic = host.uiLock !== 'open' || host.showBrowser || ['folders', 'favorites', 'vox'].includes(view) || host.sceneScreen;
  const arranger = on && !classic && view === 'arranger' && !!project;
  const page = classic ? 'classic' : arranger ? 'arranger' : top;
  const pathView = host.sceneScreen ? 'scene' : host.showBrowser ? 'load' : view;

  useEffect(() => { if (on) dispatch({ type: 'closePopup' }); }, [on, view]); // a pop-up never outlives the view that opened it
  useEffect(() => { dispatch({ type: 'home' }); }, [host.fileRef]); // a loaded file starts on HOME

  // The SEQUENCE page lets the step keys edit without REC: tell the preview while it is up (only ever true while EMBER is on).
  const seqUp = on && page === 'sequence';
  useEffect(() => { if (seqUp !== host.seq.seqOn) host.seq.setSeqOn(seqUp); }, [seqUp, host.seq]);

  const sound = useEmberSound({ scene: host.scene, dispScene: host.dispScene, selTrack: host.selTrack, setSelTrack: host.setSelTrack, push: host.fxPush,
    osd: host.osd, shift: host.shift });
  const smp = useEmberSamplePages(host, page, sound); // BROWSE and SAMPLING/EDIT
  const table = useMemo(() => arrangerTable(host.arrRows, host.scenesBySlot), [host.arrRows, host.scenesBySlot]);
  const focusIdx = focusIndexOf(host.arrRows, host.arrSel);
  const playRow = host.live && host.arr && host.meta ? host.meta.arrRow : null;

  useEffect(() => { // the ARRANGER opens with the first row focused (the dock and the edits need a focused row)
    if (arranger && focusIdx < 0 && host.arrRows.length && host.arrSource === 'file') host.setArrSel(host.arrRows[0].row);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [arranger, focusIdx, host.arrRows, host.arrSource]);

  // ── navigation ──
  const home = useCallback(() => { dispatch({ type: 'home' }); host.seq.setLenMode(0); if (project) host.showPlay(); else host.openBrowse(); }, [project, host]);
  const go = useCallback((p) => { if (view !== 'play') host.showPlay(); dispatch({ type: 'open', page: p }); }, [view, host]);
  const back = useCallback(() => {
    if (host.sceneScreen) { host.showPlay(); return; } // BACK leaves the SCENE select without committing
    if (view !== 'play') { host.backKey(); return; }
    if (!nav.popup && host.seq.lenMode) { host.seq.setLenMode(0); return; } // BACK leaves LENGTH / TRACK LENGTH first
    if (!nav.popup && smp.back()) return; // BROWSE: out of the search, then up a folder
    dispatch({ type: 'back' });
  }, [view, host, nav.popup, smp]);
  const homeKey = useCallback(() => {
    if (host.shift) {
      host.setShift(false);
      if (view !== 'play') host.showPlay();
      dispatch({ type: 'utility' });
      return;
    }
    home();
  }, [host, view, home]);
  const pageButton = useCallback((b) => {
    if (!b.live) { host.decorative(b.label); return; }
    if (b.id === 'track-setting') { if (view !== 'play') host.showPlay(); dispatch({ type: top === 'tracksetting' ? 'back' : 'open', page: 'tracksetting' }); return; }
    if (b.id === 'mixer') { if (view !== 'play') host.showPlay(); dispatch({ type: top === 'mixer' ? 'back' : 'open', page: 'mixer' }); return; }
    if (b.id === 'arranger') {
      if (view === 'arranger') { host.showPlay(); return; }
      dispatch({ type: 'home' });
      host.openArranger();
      return;
    }
    if (view !== 'play') host.showPlay();
    dispatch({ type: 'utility' });
  }, [host, view, top]);

  // ── lists and tiles ──
  const rowLive = useCallback((row) => {
    if (row.kind === 'dim') return false;
    if (row.id === 'save') return saveRowLive(host);
    if (['auto-tweak', 'auto-arr'].includes(row.id)) return !!project;
    if (row.id === 'to-arrange') return !!project && !!host.onOpenInArrange;
    return true;
  }, [host, project]);
  const activateRow = useCallback((p, row) => {
    if (!rowLive(row)) { host.decorative(row.label); return; }
    if (row.kind === 'go') { dispatch({ type: 'open', page: row.page }); return; }
    if (row.kind === 'view') { host.setViewMode('classic'); return; }
    const run = {
      open: host.openBrowse, save: host.saveTempo, folders: host.openFolders, favorites: host.openFavorites, vox: host.openVox, 'auto-tweak': host.autoTweak,
        'auto-arr': host.pressAutoArr, 'to-arrange': host.openInArrange,
    }[row.id];
    run?.();
  }, [rowLive, host]);
  const tapRow = useCallback((p, i) => {
    const rows = rowsFor(p);
    if (isFocused(nav, i, p)) activateRow(p, rows[i]); else dispatch({ type: 'focus', index: i, page: p, count: rows.length });
  }, [nav, activateRow]);
  const activateTile = useCallback((i) => {
    const t = TRACK_MENU_TILES[i];
    if (t.id === 'sequence') { go('sequence'); return; }
    if (TILE_PAGES[t.id]) { go(TILE_PAGES[t.id]); return; } // FX1-FX3 and MIXER open their sound pages
    if (SAMPLE_TILE_PAGES[t.id]) { go(SAMPLE_TILE_PAGES[t.id]); return; } // BROWSE, SAMPLING/EDIT
    host.decorative(t.label); // the other tiles belong to later phases and are drawn dim
  }, [host, go]);
  const tapTile = useCallback((i) => {
    if (isFocused(nav, i, 'trackmenu')) activateTile(i); else dispatch({ type: 'focus', index: i, page: 'trackmenu' });
  }, [nav, activateTile]);
  const openSceneManager = useCallback(() => { // the SCENE / PATTERN box: the manager opens focused on the scene on screen
    go('scenemanager');
    dispatch({ type: 'focus', index: (host.sm?.dispScene ?? 0) & 15, page: 'scenemanager', count: 16 });
  }, [go, host]);
  const openPopup = useCallback((name) => { if (project) dispatch({ type: 'popup', name }); }, [project]);
  const closePopup = useCallback(() => dispatch({ type: 'closePopup' }), []);
  const tapTrack = useCallback((t) => { if (t === host.selTrack) go('trackmenu'); else host.setSelTrack(t); }, [host, go]);

  // ── arranger ──
  const tapArrRow = useCallback((i) => {
    const r = host.arrRows[i];
    if (!r) return;
    if (host.arrSource === 'auto' || host.arrSel === r.row) host.playFromRow(i); else host.setArrSel(r.row);
  }, [host]);

  const fxSetting = useCallback(() => { // MIXER > FX SETTING opens MASTER/SEND FX; SHIFT + tap toggles BUS FX = BOTH
    if (host.shift) { host.setShift(false); sound.toggleBoth(); return; }
    go('busfx');
  }, [host, sound, go]);

  // ── selector ──
  const jog = useCallback((steps) => {
    if (page === 'classic') { host.jogDelta(steps); return; }
    if (page === 'arranger') {
      if (host.arrSource === 'file' && host.arrRows.length) host.setArrSel(host.arrRows[wrapIndex((focusIdx < 0 ? (steps > 0 ? -1 : 0) : focusIdx) + steps, host.arrRows.length)].row);
      return;
    }
    if (nav.popup && nav.popup.startsWith('bpm')) { host.sm?.nudgeBpm(bpmJogDelta(steps, host.shift)); return; } // 1 BPM a click, SHIFT 0.1
    if (nav.popup) return;
    if (smp.jog(steps)) return;
    if (page === 'home' || isSoundPage(page)) { host.setSelTrack((t) => wrapIndex(t + steps, 16)); return; }
    dispatch({ type: 'turn', delta: steps });
  }, [page, host, focusIdx, nav.popup, smp]);
  const jogPress = useCallback(() => {
    if (page === 'classic') { host.jogPress(); return; }
    if (page === 'arranger') {
      if (host.shift) { if (focusIdx >= 0) host.playFromRow(focusIdx); } else if (host.arrSource === 'file') host.arrInsert();
      return;
    }
    if (nav.popup) return;
    if (smp.press()) return;
    if (page === 'scenemanager') { const c = host.sm && { slot: (host.sm.bank * 16) + focusOf(nav) }; if (c && !host.sm.pickScene(c)) host.decorative('EMPTY SCENE'); return; }
    if (page === 'home') { go('trackmenu'); return; }
    if (page === 'trackmenu') { activateTile(focusOf(nav)); return; }
    const rows = rowsFor(page);
    if (rows) activateRow(page, rows[focusOf(nav)]);
  }, [page, host, focusIdx, go, nav, activateTile, activateRow, smp]);

  // ── dock ──
  // TRACK MENU: a focused tile loads its knobs (the unit's first tap); HOME and the other tiles show the track's six HOME knobs, live.
  const tileFocus = page === 'trackmenu' ? focusOf(nav, 'trackmenu') : -1;
  const dockPage = isSoundPage(page) ? page : (tileFocus >= 0 ? TILE_PAGES[TRACK_MENU_TILES[tileFocus]?.id] : null);
  const soundDock = useMemo(() => (dockPage ? soundDockFor({ page: dockPage, sound, scene: host.scene, selTrack: host.selTrack, shift: host.shift }) : null), [dockPage, sound, host.scene, host.selTrack, host.shift]);
  const homeCells = useMemo(() => ((page === 'home' || page === 'trackmenu') && !soundDock ? trackDock({
    page: 'home', pad: host.scene?.tracks?.[host.selTrack] || null, volumeRaw: host.tweakRaw(host.selTrack), shift: host.shift, onField: sound.setField,
  }) : null), [page, soundDock, host, sound]);
  // SLICE mode: knob 1 SLICE No., knob 5 AREA
  const sliceCells = host.slice?.cells && ['classic', 'home', 'trackmenu', 'sequence'].includes(page) && !soundDock ? host.slice.cells : null;
  const cells = useMemo(() => host.stepLock?.cells || smp.cells || soundDock?.cells || sliceCells || homeCells || dockFor({
    page, pad: host.scene?.tracks?.[host.selTrack], volumeRaw: host.tweakRaw(host.selTrack), row: focusIdx >= 0 ? host.arrRows[focusIdx] : null,
      rowIndex: focusIdx, ops: { arrStep: host.arrStep, arrMove: host.arrMove }, scene: smDockArgs(host.sm),
    seq: page === 'sequence' ? host.seq.dock({ shift: host.shift }) : null,
  }), [smp.cells, soundDock, sliceCells, homeCells, page, host, focusIdx]);
  // a held step: knobs 1-4 set its locks (through the same knob queue below) // Knob input (wheel, drag, encoders) is queued one step at a time: a
  // step is applied through the LATEST cells, and the next waits until that step has
  const tab = host.stepLock?.tab ?? smp.tab ?? soundDock?.tab ?? (sliceCells ? host.slice.tab : null) ?? dockTab({ page, track: host.selTrack });
  // rendered (the scene or the cell's value changed). A cell's turn computes from the value it was rendered with, so two steps in one frame would both start
  // from the same value and one would be lost. A step that changes nothing (a limit) releases after TURN_SETTLE_MS and drops the rest of the queue.
  const cellsRef = useRef(cells);
  const sceneRef = useRef(host.scene);
  const turnQ = useRef({ q: [], wait: null, timer: 0 });
  const pumpTurns = useCallback(() => {
    const t = turnQ.current;
    if (t.wait || !t.q.length) return;
    const { i, dir } = t.q.shift();
    const c = cellsRef.current[i];
    if (!c?.turn) { t.q = []; return; }
    t.wait = { i, scene: sceneRef.current, text: c.text, ratio: c.ratio };
    clearTimeout(t.timer);
    t.timer = setTimeout(() => { t.wait = null; t.q = []; }, TURN_SETTLE_MS);
    c.turn(dir);
  }, []);
  useEffect(() => {
    cellsRef.current = cells; sceneRef.current = host.scene;
    const t = turnQ.current;
    const w = t.wait;
    if (!w) return;
    const c = cells[w.i];
    if (host.scene !== w.scene || !c || c.text !== w.text || c.ratio !== w.ratio) { clearTimeout(t.timer); t.wait = null; pumpTurns(); }
  }, [cells, host.scene, pumpTurns]);
  useEffect(() => () => clearTimeout(turnQ.current.timer), []);
  const dockTurn = useCallback((i, steps) => {
    const c = cells[i];
    if (!c) return;
    if (!c.turn || !steps) { host.osd(`${c.label} ${c.text}`); return; }
    const t = turnQ.current;
    const dir = steps > 0 ? 1 : -1;
    if (t.q.length && t.q[0].i !== i) t.q = []; // a different knob: its own steps only
    for (let k = 0; k < Math.min(Math.abs(steps), TURN_QUEUE_MAX); k += 1) if (t.q.length < TURN_QUEUE_MAX) t.q.push({ i, dir });
    pumpTurns();
  }, [cells, host, pumpTurns]);

  const openLength = useCallback(() => { // tap on BAR:BEAT:STEP: the PATTERN LENGTH pop-up
    if (page === 'classic') return;
    if (!host.seq.canEdit) { host.osd('NO PATTERN HERE'); return; }
    dispatch({ type: 'popup', name: 'length' });
  }, [page, host]);

  return {
    on, nav, page, classic, arranger, path: pathText(nav, pathView), slots: headerSlots(nav, pathView), focus: focusOf(nav), table,
      focusIdx, playRow, cells, tab,
    sound, browse: smp.browse, sampling: smp.sampling, sampleTools: smp.tools, auditionState: smp.auditionState,
      stopAudition: smp.stopAudition, fxSetting, sm: host.sm, openSceneManager, openPopup, closePopup, popup: nav.popup, home, go, back,
      homeKey, pageButton, rowLive, tapRow, tapTile, tapTrack, tapArrRow, jog, jogPress, dockTurn, dispatch, openLength,
  };
}
