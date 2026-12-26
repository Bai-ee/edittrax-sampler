'use client';

// SP-16 preview, EMBER BROWSE: list state (folder, focus, search), the index fetch, the audition and LOAD. LOAD is one 'smp' op of
// sp16-sample-edit.js through `push` (the shared edit list), so the pad, CLASSIC, the player and SAVE all get the new sample at once.
// Card samples are fetched through the library route (op=sample, the ref the unit uses); a PROJECT sample is played from the player's own decode.
import {
  useCallback, useEffect, useMemo, useRef, useState,
} from 'react';
import { fetchSampleIndex } from '../sp16-samples-client';
import { fetchLibraryBytes } from '../sp16-library-client';
import {
  cardItems, projectItems, browseRows, parentPath, stemOf,
} from '../sp16-ember-browse';
import { AUDITION_MAX_BYTES } from '../sp16-sample-audition';
import { wrapIndex } from '../sp16-ember-nav';
import { OSD_LONG_MS, OSD_NORMAL_MS } from '../sp16-lcd-consts';

const CACHE_MAX = 6; // decoded browse samples kept (by ref)
const LOAD_ERRORS = { locked: 'SAMPLES LOCKED', off: 'SAMPLES OFF', net: 'NO CONNECTION' };

/** d: { on (BROWSE is up), scenes, dispScene, selTrack, fileRef, push, osd, playerRef, audition, auditionState } */
export default function useEmberBrowse({
  on, scenes, dispScene, selTrack, fileRef, push, osd, playerRef, audition, auditionState,
}) {
  const [index, setIndex] = useState({ status: 'idle', items: [] });
  const [path, setPath] = useState('');
  const [query, setQuery] = useState('');
  const [focus, setFocus] = useState(0);
  const [auto, setAuto] = useState(true); // preview on focus, like the unit's auto preview
  const [busy, setBusy] = useState(null); // ref being fetched
  const [note, setNote] = useState('');
  const cache = useRef(new Map());

  useEffect(() => { // the index loads the first time BROWSE opens (the same read-only index VOX uses, every category but full mixes)
    if (!on || index.status !== 'idle') return;
    setIndex({ status: 'loading', items: [] });
    fetchSampleIndex('all').then((res) => setIndex(res.error ? { status: res.error, items: [] } : { status: 'ok', items: cardItems(res) }));
  }, [on, index.status]);
  useEffect(() => { if (!on) audition.stop(); }, [on, audition]);

  const items = useMemo(() => [...projectItems(scenes), ...index.items], [scenes, index.items]);
  const rows = useMemo(() => browseRows(items, { path, query }), [items, path, query]);
  const safeFocus = Math.min(focus, Math.max(0, rows.length - 1));
  const row = rows[safeFocus] || null;
  const backTo = useRef(null); // after UP the focus lands on the folder we came from
  useEffect(() => {
    const i = backTo.current ? rows.findIndex((r) => r.path === backTo.current) : -1;
    backTo.current = null;
    setFocus(Math.max(0, i));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path, query]);

  /** Where a PROJECT sample sounds already: the first pad of the shown scene (then any scene) that uses `ref`. */
  const padOf = useCallback((ref) => {
    const order = [...(scenes || [])].sort((a, b) => (a.slot === dispScene ? -1 : b.slot === dispScene ? 1 : 0));
    for (const sc of order) { const t = (sc.tracks || []).findIndex((p) => p?.sample?.raw === ref); if (t >= 0) return { slot: sc.slot, track: t }; }
    return null;
  }, [scenes, dispScene]);

  /** The decoded sample of an item: { frames, play() } or null. Card: fetched + decoded here (cached); PROJECT: the player's decode. */
  const decodedOf = useCallback(async (item) => {
    if (item.source === 'project') {
      const at = padOf(item.ref);
      const pl = playerRef.current;
      if (!at || !pl) return null;
      let pcm = pl.getDecoded(at.slot, at.track);
      if (!pcm) { await pl.preloadScene(at.slot, { wait: true, tracks: [at.track], timeoutMs: 8000 }); pcm = pl.getDecoded(at.slot, at.track); }
      if (!pcm) return null;
      const len = pcm.channels[0].length;
      return { frames: Math.round((len * pcm.fileRate) / pcm.sampleRate), play: () => audition.playChannels(pcm, 0, len, item.ref) };
    }
    if (cache.current.has(item.ref)) return cache.current.get(item.ref);
    const res = await fetchLibraryBytes({ op: 'sample', root: fileRef?.rootId, ref: item.ref });
    if (!res.bytes) { const e = new Error(res.status === 404 ? 'NOT ON THE CARD' : res.status === 401 ? 'LIBRARY LOCKED' : 'COULD NOT LOAD'); throw e; }
    if (res.bytes.byteLength > AUDITION_MAX_BYTES) throw new Error('TOO BIG');
    const d = await audition.decode(res.bytes);
    const entry = { frames: d.frames, play: () => audition.playBuffer(d.buffer, 0, 0, item.ref) };
    cache.current.set(item.ref, entry);
    if (cache.current.size > CACHE_MAX) cache.current.delete(cache.current.keys().next().value);
    return entry;
  }, [padOf, playerRef, audition, fileRef]);

  const preview = useCallback(async (item) => {
    if (!item) return;
    if (auditionState.key === item.ref && auditionState.status === 'playing') { audition.stop(); return; }
    audition.prime();
    setBusy(item.ref); setNote('');
    try {
      const d = await decodedOf(item);
      if (!d) throw new Error('COULD NOT LOAD');
      d.play();
    } catch (err) { setNote(String(err?.message || 'COULD NOT LOAD').toUpperCase()); }
    setBusy((b) => (b === item.ref ? null : b));
  }, [audition, auditionState, decodedOf]);

  /** LOAD: the item becomes the selected track's sample (one 'smp' op), START 0, LENGTH = the whole file, slices cleared. */
  const load = useCallback(async (item = row?.item) => {
    if (!item) return false;
    const pad = (scenes || []).find((s) => s.slot === dispScene)?.tracks?.[selTrack];
    if (!pad) { osd('NO TRACK DATA'); return false; }
    if (!item.assignable) { osd('THIS NAME CANNOT GO ON THE UNIT'); return false; }
    setBusy(item.ref); setNote('');
    let d = null;
    try { d = await decodedOf(item); } catch (err) { setNote(String(err?.message || 'COULD NOT LOAD').toUpperCase()); }
    setBusy(null);
    if (!d || !(d.frames > 0)) { osd('SAMPLE NOT LOADED'); return false; }
    try {
      push({ op: 'smp', scene: dispScene, track: selTrack, ref: item.ref, frames: d.frames });
    } catch (error) { osd(`NOT APPLIED: ${String(error?.message || error).toUpperCase().slice(0, 48)}`, OSD_LONG_MS); return false; }
    playerRef.current?.preloadScene(dispScene, { tracks: [selTrack] }); // decode now: the next hit plays it, SAMPLING/EDIT draws it
    const msg = `TRACK ${selTrack + 1} ${stemOf(item.name).toUpperCase().slice(0, 32)}`;
    setNote(`LOADED ${msg}`);
    osd(`LOADED ${msg}`, OSD_NORMAL_MS);
    return true;
  }, [row, scenes, dispScene, selTrack, osd, decodedOf, push, playerRef]);

  const focusRow = useCallback((i, hear = auto) => {
    setFocus(i);
    const r = rows[i];
    if (hear && r?.kind === 'file') preview(r.item);
  }, [rows, auto, preview]);
  /** Selector / LIST knob: move the focus (auto preview on a file). */
  const move = useCallback((delta) => { if (rows.length) focusRow(wrapIndex(safeFocus + delta, rows.length)); }, [rows.length, safeFocus, focusRow]);
  const up = useCallback(() => {
    if (!path) return false;
    backTo.current = path;
    setPath(parentPath(path));
    setNote('');
    return true;
  }, [path]);
  /** Push / second tap: open a folder, go up, or LOAD a file. */
  const activate = useCallback((i = safeFocus) => {
    const r = rows[i];
    if (!r) return;
    if (r.kind === 'up') { up(); return; }
    if (r.kind === 'folder') { setPath(r.path); setQuery(''); return; }
    load(r.item);
  }, [rows, safeFocus, up, load]);
  /** Tap: focus first (a file previews), the focused row opens / previews again. */
  const tap = useCallback((i) => {
    const r = rows[i];
    if (!r) return;
    if (i !== safeFocus) { focusRow(i, r.kind === 'file'); return; }
    if (r.kind === 'file') preview(r.item); else activate(i);
  }, [rows, safeFocus, focusRow, preview, activate]);
  /** BACK on BROWSE: clears a search, then goes up a folder; false when already at the top (the page closes). */
  const back = useCallback(() => {
    if (query) { setQuery(''); return true; }
    return up();
  }, [query, up]);

  const status = index.status === 'ok' || index.status === 'loading' || index.status === 'idle' ? null : (LOAD_ERRORS[index.status] || 'COULD NOT LOAD');
  return useMemo(() => ({
    index, rows, focus: safeFocus, row, path, query, setQuery, auto, setAuto, busy, note, status, tap, move, activate, back, preview, load,
  }), [index, rows, safeFocus, row, path, query, auto, busy, note, status, tap, move, activate, back, preview, load]);
}
