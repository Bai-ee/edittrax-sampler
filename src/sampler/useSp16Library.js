'use client';

// SP-16 preview: the read-only library (lock probe, root list, index metrics) and the index refreshes that follow a write.
import { useCallback, useEffect, useRef, useState } from 'react';
import { fetchLibraryBytes, fetchLibraryIndex, listLibrary, probeLibrary, readStoredKey, storeKey } from './sp16-library-client';

// After a write the index is stale: it is fetched again 30 s and 60 s later (and once more when PROJECT next opens).
const INDEX_REFRESH_FIRST_MS = 30000;
const INDEX_REFRESH_LAST_MS = 60000;

export function useSp16Library() {
  const [lock, setLock] = useState('checking'); // checking | open | locked | off
  const [keyDraft, setKeyDraft] = useState('');
  const [lockMsg, setLockMsg] = useState('');
  const [roots, setRoots] = useState([]);
  const [listBusy, setListBusy] = useState(false);
  const [libIndex, setLibIndex] = useState(null); // op=index metrics; null until it loads (or the server has none: plain list)
  const [keyStored, setKeyStored] = useState(() => !!readStoredKey());
  const defaultProjectRef = useRef(null); // { rootId, path } from the list (SP16_DEFAULT_PROJECT), or null

  const refreshList = useCallback(async (fresh = false) => {
    setListBusy(true);
    if (fresh === true) { // post-write: show the server's cached list at once, then swap in the real rescan below
      const cached = await listLibrary();
      if (cached.status === 200) {
        defaultProjectRef.current = cached.defaultProject;
        setRoots(cached.roots);
        setLock('open');
        setLockMsg('');
        setListBusy(false);
      }
    }
    const res = await listLibrary(undefined, { fresh: fresh === true }); // fresh: after a write, await a real rescan
    setListBusy(false);
    if (res.status === 200) {
      defaultProjectRef.current = res.defaultProject;
      setRoots(res.roots);
      setLock('open');
      setLockMsg('');
    } else if (res.status === 401) setLock('locked');
    else setLock('off');
  }, []);

  useEffect(() => {
    let alive = true;
    probeLibrary().then((s) => {
      if (!alive) return;
      if (s === 'open') refreshList(); else setLock(s);
    });
    return () => { alive = false; };
  }, [refreshList]);

  const submitKey = useCallback(async (e) => {
    e?.preventDefault?.();
    const key = keyDraft.trim();
    if (!key) return;
    const s = await probeLibrary(key);
    if (s === 'open') {
      storeKey(key);
      setKeyStored(true);
      setKeyDraft('');
      await refreshList();
    } else { setLock(s); setLockMsg('LOCKED'); }
  }, [keyDraft, refreshList]);
  return {
    lock, setLock, keyDraft, setKeyDraft, lockMsg, setLockMsg, roots, setRoots, listBusy, libIndex, setLibIndex, keyStored, setKeyStored,
    defaultProjectRef, refreshList, submitKey,
  };
}

export function useSp16LibraryIndex({ lock, libIndex, items, setLibIndex }) {
  // Index metrics (best effort): any miss leaves the plain per-file list.
  useEffect(() => {
    if (lock !== 'open' || libIndex || !items.length) return undefined;
    let alive = true;
    fetchLibraryBytes({ op: 'index' }).then((r) => {
      if (!alive || r.status !== 200 || !r.bytes) return;
      try { setLibIndex(JSON.parse(new TextDecoder().decode(r.bytes))); } catch { /* keep the plain list */ }
    });
    return () => { alive = false; };
  }, [lock, libIndex, items.length]);
}

export function useSp16IndexRefresh({ setLibIndex, openReqId, view }) {
  // SEND TO VIRTUAL SP16 starts a background index run on the server; pick the new file's songs up without a manual scan:
  // re-fetch op=index about 30 s and 60 s after the send, and once more the next time PROJECT opens.
  const indexStaleRef = useRef(false);
  const refreshIndexNow = useCallback(async () => {
    const r = await fetchLibraryIndex();
    if (r.status === 200 && r.index) setLibIndex(r.index);
  }, []);
  // The same two refreshes after a whole FAV folder is sent to VIRTUAL SP16 (the counter bumps once per send).
  const [folderVirtualSent, setFolderVirtualSent] = useState(0);
  useEffect(() => {
    if (!folderVirtualSent) return undefined;
    indexStaleRef.current = true;
    const t30 = setTimeout(refreshIndexNow, INDEX_REFRESH_FIRST_MS);
    const t60 = setTimeout(() => { refreshIndexNow(); indexStaleRef.current = false; }, INDEX_REFRESH_LAST_MS);
    return () => { clearTimeout(t30); clearTimeout(t60); };
  }, [folderVirtualSent, refreshIndexNow]);
  useEffect(() => {
    if (openReqId === null) return undefined;
    indexStaleRef.current = true;
    const t30 = setTimeout(refreshIndexNow, INDEX_REFRESH_FIRST_MS);
    const t60 = setTimeout(() => { refreshIndexNow(); indexStaleRef.current = false; }, INDEX_REFRESH_LAST_MS);
    return () => { clearTimeout(t30); clearTimeout(t60); };
  }, [openReqId, refreshIndexNow]);
  useEffect(() => {
    if (view === 'load' && indexStaleRef.current) { indexStaleRef.current = false; refreshIndexNow(); }
  }, [view, refreshIndexNow]);
  return { setFolderVirtualSent };
}
