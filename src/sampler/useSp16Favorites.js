'use client';

// SP-16 preview: FAV folders (the FAV key, FOLDERS slots) and the FAVORITES star list.
import { useCallback, useEffect, useRef, useState } from 'react';
import { FAV_LIST_H, OSD_LONG_MS, OSD_SHORT_MS } from './sp16-lcd-consts';
import { PHONE_ROW_H } from './sp16-lcd-scroll';
import {
  autoFolderName, favErrorText, favFlash, favRefFor, findFavItem, findStar, nextFavFolderId, pickFavFolder, slotMoveTarget, songTitle, starFlash,
} from './sp16-preview-ui';
import { favoritesOp, fetchFavorites } from './sp16-favorites-client';
import { scrollForRow } from './sp16-vox-ui';
import { createValueStore } from './useSp16ValueStore';

const FAV_FOLDER_KEY = 'loop.sp16FavFolder'; // id of the active FAV folder (FAV key target, folder shown on FOLDERS)
const SLOT_DOUBLE_TAP_MS = 350;

export function useSp16Favorites({
  lock, view, fileRef, dispScene, dispPattern, project, scene, bpm, shift, setShift, osd, buildCacheRef, scenesBySlot, commitScene, playingRef,
  pressTransport, pendingPlayRef, items, loadItem,
}) {
  const [favDoc, setFavDoc] = useState(null); // the FAV folders doc; every write goes through favRun, which keeps it current
  const [favState, setFavState] = useState('loading'); // loading | ok | locked | off | error
  const [favFolderId, setFavFolderId] = useState(() => { try { return localStorage.getItem(FAV_FOLDER_KEY) || ''; } catch { return ''; } });
  const [slotSel, setSlotSel] = useState(null); // FOLDERS: selected slot 0..15
  const [folderMode, setFolderMode] = useState(null); // FOLDERS: null | rename | delete | save | virtual
  const [nameDraft, setNameDraft] = useState('');
  const [saveLines, setSaveLines] = useState([]); // status lines of the last save
  const [folderMsg, setFolderMsg] = useState(''); // FOLDERS status line (errors, cancelled, exported)
  const favDocRef = useRef(null);
  const favBusyRef = useRef(false); // one FAV write at a time (a double tap must not add and remove)
  const slotTapRef = useRef({ i: -1, t: 0 });
  const slotClickBlockRef = useRef(0); // time the last drag ended: the click that follows it must not select / audition
  const slotMoveBusyRef = useRef(false); // one moveItem at a time (buttons, keys and drops share it)

  const refreshFav = useCallback(async () => {
    const r = await fetchFavorites();
    if (r.doc) {
      if (!favDocRef.current || r.doc.rev >= favDocRef.current.rev) { favDocRef.current = r.doc; setFavDoc(r.doc); }
      setFavState('ok');
    } else if (!favDocRef.current) setFavState(r.status === 401 ? 'locked' : r.status === 404 ? 'off' : 'error');
  }, []);
  useEffect(() => { refreshFav(); }, [refreshFav, lock]);
  useEffect(() => { if (view === 'folders' || view === 'favorites') refreshFav(); }, [view, refreshFav]);
  const favRun = useCallback(async (op, payload) => {
    const res = await favoritesOp(op, payload, favDocRef.current?.rev ?? 0);
    if (res.doc) { favDocRef.current = res.doc; setFavDoc(res.doc); if (res.status === 200) setFavState('ok'); }
    return res;
  }, []);
  const favFolder = pickFavFolder(favDoc, favFolderId);
  const favDownStatus = favState === 'locked' ? 401 : favState === 'off' ? 404 : 0; // what FAV says while the folders doc is not available
  const chooseFavFolder = useCallback((id) => {
    setFavFolderId(id); setSlotSel(null); setFolderMode(null); setSaveLines([]);
    try { localStorage.setItem(FAV_FOLDER_KEY, id); } catch { /* private mode */ }
  }, []);
  // What FAV would save for the loaded scene; null (key disabled) for an in-memory preview or a built folder, which have no library file.
  const favRef = favRefFor({
    fileRef, slot: dispScene, pattern: dispPattern, songName: songTitle(project?.name, dispScene, scene?.name), bpm,
  });
  const favItem = findFavItem(favFolder, favRef);
  // FAV toggle for any library scene ref (the loaded scene on HOME, the highlighted row on the PROJECT list).
  const favToggle = useCallback(async (ref) => {
    if (!ref || favBusyRef.current) return;
    if (shift) { // SHIFT+FAV: the next folder becomes the active one
      setShift(false);
      const id = nextFavFolderId(favDocRef.current, favFolder?.id, 1);
      if (!id) { osd(favErrorText({ status: favDownStatus }), OSD_LONG_MS); return; }
      chooseFavFolder(id);
      osd(favFlash('folder', pickFavFolder(favDocRef.current, id)), OSD_SHORT_MS);
      return;
    }
    if (!favFolder) { osd(favErrorText({ status: favDownStatus }), OSD_LONG_MS); return; }
    const hit = findFavItem(favFolder, ref);
    favBusyRef.current = true;
    try {
      const res = hit
        ? await favRun('removeItem', { folderId: favFolder.id, itemId: hit.id })
        : await favRun('addItem', { folderId: favFolder.id, item: ref });
      if (res.status !== 200) { osd(favErrorText(res, favFolder), OSD_LONG_MS); return; }
      osd(favFlash(hit ? 'remove' : 'add', pickFavFolder(res.doc, favFolder.id)), OSD_SHORT_MS);
    } finally { favBusyRef.current = false; }
  }, [favFolder, favDownStatus, shift, favRun, chooseFavFolder, osd]);
  const pressFav = useCallback(() => favToggle(favRef), [favToggle, favRef]);
  // FAVORITES (unlimited list, no folder): the star on a song row toggles the song in doc.stars.
  const starToggle = useCallback(async (ref) => {
    if (!ref || favBusyRef.current) return;
    const doc = favDocRef.current;
    if (!doc) { osd(favErrorText({ status: favDownStatus }), OSD_LONG_MS); return; }
    const hit = findStar(doc, ref);
    favBusyRef.current = true;
    try {
      const res = hit ? await favRun('removeStar', { itemId: hit.id }) : await favRun('addStar', { item: ref });
      if (res.status !== 200) { osd(favErrorText(res, favFolder), OSD_LONG_MS); return; }
      osd(starFlash(hit ? 'remove' : 'add', res.doc), OSD_SHORT_MS);
    } finally { favBusyRef.current = false; }
  }, [favFolder, favDownStatus, favRun, osd]);

  const folderFail = useCallback((res, folder) => { const t = favErrorText(res, folder); setFolderMsg(t); osd(t, OSD_LONG_MS); }, [osd]);
  const newFolder = useCallback(async () => {
    setFolderMsg('');
    const res = await favRun('createFolder', { name: autoFolderName(favDocRef.current) });
    if (res.status !== 200) { folderFail(res, favFolder); return; }
    if (res.result?.folderId) chooseFavFolder(res.result.folderId);
  }, [favRun, favFolder, folderFail, chooseFavFolder]);
  const startRename = useCallback(() => {
    if (favFolder) { setNameDraft(favFolder.name); setFolderMode('rename'); setFolderMsg(''); }
  }, [favFolder]);
  const submitRename = useCallback(async () => {
    if (!favFolder) return;
    const name = nameDraft.replace(/\s+/g, ' ').trim();
    if (!name) { setFolderMsg('NAME IS EMPTY'); osd('NAME IS EMPTY', OSD_LONG_MS); return; }
    const res = await favRun('renameFolder', { id: favFolder.id, name });
    if (res.status !== 200) { folderFail(res, favFolder); return; }
    setFolderMode(null); setFolderMsg('');
  }, [favFolder, nameDraft, favRun, folderFail, osd]);
  const confirmDelete = useCallback(async () => {
    if (!favFolder) return;
    const res = await favRun('deleteFolder', { id: favFolder.id });
    if (res.status !== 200) { folderFail(res, favFolder); return; }
    buildCacheRef.current.delete(favFolder.id);
    setFolderMode(null); setFolderMsg('');
    chooseFavFolder(pickFavFolder(res.doc, '')?.id || '');
  }, [favFolder, favRun, folderFail, chooseFavFolder]);
  const moveSlot = useCallback(async (dir) => {
    const item = favFolder?.items?.[slotSel];
    const to = slotMoveTarget(slotSel, dir, favFolder?.items?.length || 0);
    if (!item || to === null || slotMoveBusyRef.current) return;
    slotMoveBusyRef.current = true;
    try {
      const res = await favRun('moveItem', { folderId: favFolder.id, itemId: item.id, to });
      if (res.status !== 200) { folderFail(res, favFolder); return; }
      setSlotSel(to);
    } finally { slotMoveBusyRef.current = false; }
  }, [favFolder, slotSel, favRun, folderFail]);
  const removeSlot = useCallback(async () => {
    const item = favFolder?.items?.[slotSel];
    if (!item) return;
    const res = await favRun('removeItem', { folderId: favFolder.id, itemId: item.id });
    if (res.status !== 200) folderFail(res, favFolder);
  }, [favFolder, slotSel, favRun, folderFail]);

  // Audition a slot: its source song loads in the preview (same file: just the scene). play starts it once it lands.
  const slotIsLoaded = useCallback((it) => !!it && !!fileRef && fileRef.rootId === it.rootId && fileRef.path === it.path && scenesBySlot.has(it.slot), [fileRef, scenesBySlot]);
  const auditionSlot = useCallback((i, play) => {
    const it = favFolder?.items?.[i];
    if (!it) return;
    setSlotSel(i);
    if (slotIsLoaded(it)) {
      const target = scenesBySlot.get(it.slot);
      commitScene(it.slot, target?.patterns?.some((p) => p.index === it.pattern) ? it.pattern : 0);
      if (play && !playingRef.current) pressTransport('play');
      return;
    }
    if (play) pendingPlayRef.current = true;
    const known = items.find((x) => x.rootId === it.rootId && x.path === it.path);
    const ext = (String(it.path).match(/\.([A-Za-z0-9]+)$/) || [])[1]?.toLowerCase() || 'prj';
    loadItem(known || { name: String(it.path).split('/').pop(), kind: ext, size: 0, rootId: it.rootId, path: it.path },
      { slot: it.slot, stay: true, live: true });
  }, [favFolder, slotIsLoaded, scenesBySlot, commitScene, pressTransport, items, loadItem]);
  const tapSlot = useCallback((i) => {
    const last = slotTapRef.current;
    const now = Date.now();
    slotTapRef.current = { i, t: now };
    if (last.i === i && now - last.t < SLOT_DOUBLE_TAP_MS && favFolder?.items?.[i]) { slotTapRef.current = { i: -1, t: 0 }; auditionSlot(i, true); return; }
    setSlotSel(i);
  }, [favFolder, auditionSlot]);
  const clickSlot = useCallback((i) => { if (Date.now() - slotClickBlockRef.current > 350) tapSlot(i); }, [tapSlot]);
  return {
    favDoc, favState, slotSel, setSlotSel, folderMode, setFolderMode, nameDraft, setNameDraft, saveLines, setSaveLines, folderMsg, setFolderMsg,
    favDocRef, slotClickBlockRef, slotMoveBusyRef, favRun, favFolder, chooseFavFolder, favRef, favItem, favToggle, pressFav, starToggle, folderFail,
    newFolder, startRename, submitRename, confirmDelete, moveSlot, removeSlot, slotIsLoaded, auditionSlot, clickSlot,
  };
}

export function useSp16StarList({ favDoc, slotMoveBusyRef, favRun, osd, favFolder, view, layoutKey }) {
  const [starSelId, setStarSelId] = useState(null); // FAVORITES: id of the selected row
  // FAVORITES: scrollTop of the windowed list. A store, not state: it changes on every scroll event and only Sp16FavoritesList draws it.
  const [starScrollStore] = useState(() => createValueStore(0));
  const starListRef = useRef(null); // FAVORITES list scroller

  // FAVORITES screen: windowed list of doc.stars; select, PEEK, un-star, send to the active folder, reorder (UP / DOWN, Alt+Arrow).
  const stars = Array.isArray(favDoc?.stars) ? favDoc.stars : [];
  const starSel = starSelId ? stars.findIndex((x) => x.id === starSelId) : -1;
  const starRef = (x) => ({ rootId: x.rootId, path: x.path, slot: x.slot, songName: x.songName || '',
    bpm: Number.isFinite(x.bpm) ? x.bpm : null, ...(Number.isInteger(x.pattern) ? { pattern: x.pattern } : {}) });
  const moveStarSel = useCallback(async (dir) => {
    const to = slotMoveTarget(starSel < 0 ? null : starSel, dir, stars.length);
    if (to === null || slotMoveBusyRef.current) return;
    slotMoveBusyRef.current = true;
    try {
      const res = await favRun('moveStar', { itemId: stars[starSel].id, to });
      if (res.status !== 200) osd(favErrorText(res, favFolder), OSD_LONG_MS);
    } finally { slotMoveBusyRef.current = false; }
  }, [starSel, stars, favRun, favFolder, osd]);
  useEffect(() => {
    if (view !== 'favorites') return undefined;
    const onKey = (e) => {
      if (!e.altKey || e.ctrlKey || e.metaKey || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return;
      if (/^(INPUT|TEXTAREA|SELECT)$/.test(e.target?.tagName || '')) return;
      e.preventDefault();
      moveStarSel(e.key === 'ArrowUp' ? -1 : 1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [view, moveStarSel]);
  useEffect(() => { // keep the selected row in view (after a move or a jog)
    const el = starListRef.current;
    if (view !== 'favorites' || !el || starSel < 0) return;
    const next = scrollForRow(starSel,
      { scrollTop: el.scrollTop, viewportH: el.clientHeight || FAV_LIST_H, rowH: layoutKey === 'phone' ? PHONE_ROW_H : undefined });
    if (next !== el.scrollTop) el.scrollTop = next;
  }, [view, starSel, layoutKey]);
  return { setStarSelId, starScrollStore, starListRef, stars, starSel, starRef, moveStarSel };
}
