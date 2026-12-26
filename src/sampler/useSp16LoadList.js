'use client';

// SP-16 preview: the PROJECT / OPEN list (filters, cursor, expanded scene), its derived rows and the cursor effects.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  DEFAULT_LOAD_PREFS, clamp, cycleIndex, filterEntries, groupScenes, sanitizeLoadPrefs, sceneEntries, sortEntries, visibleRows,
} from './sp16-preview-ui';
import { USB_ROOT_ID } from './sp16-usb-layout';

const LOAD_PREFS_KEY = 'loop.sp16LoadFilters'; // { filters, sort, dir, dupes } of the PROJECT / OPEN screen

export function useSp16LoadList({ items, libIndex, fileRef, selScene }) {
  const [cursor, setCursor] = useState(0); // browse cursor (index into the visible rows: scene rows and the expanded scene's song rows)
  const [expandedKey, setExpandedKey] = useState(null); // the one SCENE (file) whose SONGS (slots) are open in the list
  const [loadPrefs, setLoadPrefs] = useState(() => {
    try { return sanitizeLoadPrefs(JSON.parse(localStorage.getItem(LOAD_PREFS_KEY) || 'null')); } catch { return { ...DEFAULT_LOAD_PREFS }; }
  });
  useEffect(() => { try { localStorage.setItem(LOAD_PREFS_KEY, JSON.stringify(loadPrefs)); } catch { /* private mode */ } }, [loadPrefs]);
  const entries = useMemo(() => sceneEntries(items, libIndex), [items, libIndex]);
  // The loaded file's scene is always listed and marked, even when DUPES is off and the index calls it a duplicate;
  // when the index has no row for the selected scene (empty / not indexed) the file's first row carries the mark.
  const currentKey = useMemo(() => {
    if (!fileRef) return null;
    const same = entries.filter((e) => e.item.rootId === fileRef.rootId && e.item.path === fileRef.path);
    return (same.find((e) => e.slot === null || e.slot === selScene) || same[0])?.key ?? null;
  }, [entries, fileRef, selScene]);
  const rows = useMemo(() => {
    const shown = filterEntries(entries, loadPrefs);
    const cur = currentKey && !shown.some((e) => e.key === currentKey) ? entries.find((e) => e.key === currentKey) : null;
    const withCur = cur && filterEntries([cur], { ...loadPrefs, dupes: true }).length ? [...shown, cur] : shown;
    return sortEntries(withCur, loadPrefs.sort, loadPrefs.dir);
  }, [entries, loadPrefs, currentKey]);
  const rowIsCurrent = (e) => !!currentKey && e.key === currentKey;
  // SCENE = one file, SONG = one slot in it: the list shows scene rows, the expanded scene adds its song rows.
  const scenes = useMemo(() => { // the plugged-in USB stick's files list first, whatever the sort
    const g = groupScenes(rows, loadPrefs);
    return [...g.filter((x) => x.item.rootId === USB_ROOT_ID), ...g.filter((x) => x.item.rootId !== USB_ROOT_ID)];
  }, [rows, loadPrefs]);
  const vis = useMemo(() => visibleRows(scenes, expandedKey), [scenes, expandedKey]);
  const sceneIsCurrent = (g) => !!fileRef && g.item.rootId === fileRef.rootId && g.item.path === fileRef.path;
  const rowIsHere = (r) => (r.kind === 'song' ? rowIsCurrent(r.entry) : sceneIsCurrent(r.scene));
  const currentIdx = (() => { const song = vis.findIndex((r) => r.kind === 'song' && rowIsCurrent(r.entry)); return song >= 0 ? song : vis.findIndex(rowIsHere); })();
  const songCount = rows.filter((e) => e.slot !== null).length;
  return {
    cursor, setCursor, expandedKey, setExpandedKey, loadPrefs, setLoadPrefs, entries, rows, rowIsCurrent, scenes, vis, sceneIsCurrent, currentIdx,
    songCount,
  };
}

export function useSp16LoadCursor({ currentIdx, view, setCursor, usb, vis, setConfirmItem, cursor, listRef }) {
  const currentIdxRef = useRef(-1);
  currentIdxRef.current = currentIdx;
  useEffect(() => { if (view === 'load') setCursor(Math.max(0, currentIdxRef.current)); }, [view]);
  const usbJumpRef = useRef(false); // a USB connect lands the PROJECT cursor on the stick's first file (they list first)
  useEffect(() => { if (usbJumpRef.current && usb.root && view === 'load') { usbJumpRef.current = false; setCursor(0); } }, [usb.root, view]);
  useEffect(() => { setCursor((c) => clamp(c, 0, Math.max(0, vis.length - 1))); }, [vis.length]);
  useEffect(() => { setConfirmItem(null); }, [cursor, view]);

  // Keep the browse cursor row in view (manual scrollTop: scrollIntoView could shift the clipped unit).
  useEffect(() => {
    const list = listRef.current;
    const row = list?.querySelector(`[data-idx="${cursor}"]`);
    if (!list || !row) return;
    const top = row.offsetTop - 22;
    if (top < list.scrollTop) list.scrollTop = top;
    else if (row.offsetTop + row.offsetHeight > list.scrollTop + list.clientHeight) list.scrollTop = row.offsetTop + row.offsetHeight - list.clientHeight;
  }, [cursor, view, vis.length]);
  return { usbJumpRef };
}

export function useSp16LoadNav({
  playingRef, pausedRef, setConfirmItem, loadItem, expandedKey, setExpandedKey, setCursor, scenes, vis, cursor, fileRef, scenesBySlot, commitScene,
  project,
}) {
  const requestOpen = useCallback((row) => {
    if (!row) return;
    if (playingRef.current || pausedRef.current) setConfirmItem(row); else loadItem(row.item, { slot: row.slot });
  }, [loadItem]);
  // What a visible row opens: a song row its own slot; a scene row the whole file (slot null = the file's default scene).
  const openTarget = (r) => (!r ? null : r.kind === 'song' ? r.entry : { item: r.scene.item, slot: null });
  const toggleScene = useCallback((key) => {
    const next = expandedKey === key ? null : key;
    setExpandedKey(next);
    setCursor(visibleRows(scenes, next).findIndex((r) => r.kind === 'scene' && r.scene.key === key));
  }, [expandedKey, scenes]);
  // NEXT / PREV / encoder turns: step the visible rows and load that scene or song at once, staying on the list and keeping playback going.
  const cycleLoad = useCallback((delta) => {
    if (!vis.length) return;
    const idx = cycleIndex(cursor, delta, vis.length);
    const row = openTarget(vis[idx]);
    setCursor(idx);
    const sameFile = !!fileRef && fileRef.rootId === row.item.rootId && fileRef.path === row.item.path && row.slot !== null && scenesBySlot.has(row.slot);
    if (sameFile) { commitScene(row.slot, row.slot === project?.sceneIndex && Number.isInteger(project?.patternIndex) ? project.patternIndex : 0); return; }
    loadItem(row.item, { slot: row.slot, stay: true, live: true });
  }, [vis, cursor, fileRef, scenesBySlot, project, commitScene, loadItem]);
  return { requestOpen, openTarget, toggleScene, cycleLoad };
}
