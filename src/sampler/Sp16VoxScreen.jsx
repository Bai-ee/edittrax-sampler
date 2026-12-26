'use client';

// Loop Studio — SP-16 PREVIEW "VOX" screen: browse and audition vocal stems from the read-only sample index.
// Opened from the pinned VOX row on FOLDERS. Presentation + list state only: the index comes from sp16-samples-client.js,
// the pure list logic from sp16-vox-ui.js, and the audition from the controller Sp16Preview owns (sp16-vox-preview.js).
// Picks (star per row, PICKS tab, localStorage) and SAVE VOX TO SP16 (sequential, to the server library SP16/VOX folder) live in sp16-vox-save.js.
import React, {
  forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState,
} from 'react';
import { fetchSampleIndex } from './sp16-samples-client';
import {
  readPicks, writePicks, togglePick, pickRows, runSaveVox, saveSummary, makeVoxSaveDeps, VOX_PICKS_CAP,
} from './sp16-vox-save';
import { storeKey } from './sp16-library-client';
import StepScroll from './Sp16StepScroll';
import Sp16PeekButton from './Sp16PeekButton';
import { PHONE_ROW_H } from './sp16-lcd-scroll';
import { cycleIndex, middleEllipsis } from './sp16-preview-ui';
import {
  VOX_ROW_H, prepareItems, filterItems, sortItems, groupItems, visibleRows, windowRange, scrollForRow,
  voxCountLine, itemTags, fmtDuration, baseName,
} from './sp16-vox-ui';

import { VOX_CSS } from './sp16-vox-css.js';
import { libraryWord, showVocalFolderTag, vocalTagLabel } from './sp16-edition.js';
export { VOX_CSS };
const EMPTY = { status: 'loading', builtAt: 0, items: [] };
const PREVIEW_ERRORS = { locked: 'LIBRARY LOCKED', load: 'COULD NOT LOAD', toobig: 'TOO BIG TO PREVIEW' };
const LOAD_ERRORS = { net: 'NO CONNECTION', locked: 'LOCKED', off: 'SAMPLES OFF' };
const NOW_MAX_CHARS = 64;
const SEARCH_DEBOUNCE_MS = 150;
const SAVE_NOTE_FADE_MS = 6000; // a success or picks-full note clears after this long
const RESULT_TAGS = { saved: 'SAVED', failed: 'FAILED', skipped: 'SKIPPED' };
// Phone = touch-first and small: decoded audio is float in memory, so saving long files is skipped there.
const isPhone = () => typeof window !== 'undefined' && !!window.matchMedia && window.matchMedia('(pointer: coarse)').matches && Math.min(window.screen?.width || 9999, window.screen?.height || 9999) < 600;

const toState = (res, prev) => {
  if (res.error) return { ...prev, status: res.error };
  if (prev.items.length && res.builtAt && res.builtAt === prev.builtAt) return { ...prev, status: 'ok' }; // same snapshot: keep the prepared rows
  return { status: 'ok', builtAt: res.builtAt || 0, items: prepareItems(res) };
};

const Sp16VoxScreen = forwardRef(function Sp16VoxScreen({ controller, preview, phone = false }, ref) {
  const rowH = phone ? PHONE_ROW_H : VOX_ROW_H;
  const [tab, setTab] = useState('vox');
  const [vtag, setVtag] = useState(false);
  const [maybe, setMaybe] = useState(false);
  const [queryDraft, setQueryDraft] = useState('');
  const [query, setQuery] = useState('');
  const [data, setData] = useState({ vox: EMPTY, all: { ...EMPTY, status: 'idle' } });
  const [busy, setBusy] = useState({ vox: false, all: false });
  const [expandedKey, setExpandedKey] = useState(null);
  const [cursor, setCursor] = useState(0);
  const [scrollTop, setScrollTop] = useState(0);
  const [viewportH, setViewportH] = useState(170);
  const [keyDraft, setKeyDraft] = useState('');
  const [keyMsg, setKeyMsg] = useState('');
  const [picks, setPicksState] = useState([]);
  const [saving, setSaving] = useState(false);
  const [saveMsg, setSaveMsg] = useState({ text: '', tone: '' });
  const [results, setResults] = useState({}); // id -> { status, reason } for this session
  const stopRef = useRef(false);
  const picksRef = useRef([]);
  picksRef.current = picks;
  const listRef = useRef(null);
  const dataRef = useRef(data);
  dataRef.current = data;

  // Index fetch: the HTTP cache revalidates by etag; an unchanged builtAt keeps the prepared rows (no re-parse, no re-render of the list).
  const load = useCallback(async (scope, key) => {
    setBusy((b) => ({ ...b, [scope]: true }));
    const res = await fetchSampleIndex(scope, key);
    setData((d) => ({ ...d, [scope]: toState(res, d[scope]) }));
    setBusy((b) => ({ ...b, [scope]: false }));
    return res;
  }, []);

  useEffect(() => { setPicksState(readPicks(typeof localStorage !== 'undefined' ? localStorage : null)); }, []);
  useEffect(() => () => { stopRef.current = true; }, []);
  useEffect(() => { // success and the picks-full note fade; failures stay until the next save
    if (saving || !(saveMsg.tone === 'ok' || saveMsg.text.startsWith('PICKS FULL'))) return undefined;
    const t = setTimeout(() => setSaveMsg({ text: '', tone: '' }), SAVE_NOTE_FADE_MS);
    return () => clearTimeout(t);
  }, [saveMsg, saving]);
  useEffect(() => { load('vox'); }, [load]); // every open re-checks the index (it grows while the indexer runs)
  useEffect(() => { if ((tab === 'all' || tab === 'picks') && dataRef.current.all.status === 'idle') load('all'); }, [tab, load]);
  useEffect(() => {
    const t = setTimeout(() => setQuery(queryDraft), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(t);
  }, [queryDraft]);
  useEffect(() => { // a different filter is a different list: back to the top, nothing open
    setExpandedKey(null); setCursor(0); setScrollTop(0);
    if (listRef.current) listRef.current.scrollTop = 0;
  }, [tab, vtag, maybe, query]);
  useEffect(() => {
    const el = listRef.current;
    if (el && el.clientHeight) setViewportH(el.clientHeight);
  }, [data, tab]);

  const allKnown = useMemo(() => { // every row either index has seen (picks may come from either tab)
    const m = new Map();
    for (const it of data.vox.items) m.set(it.id, it);
    for (const it of data.all.items) m.set(it.id, it);
    return [...m.values()];
  }, [data.vox.items, data.all.items]);
  const judged = data.all.status === 'ok'; // MISSING is only claimed once the full index has answered
  const pickById = useMemo(() => new Map(picks.map((p) => [p.id, p])), [picks]);
  const pickList = useMemo(() => pickRows(picks, allKnown), [picks, allKnown]);
  const pickItems = useMemo(() => pickList.map(({ pick, item, missing }) => item || {
    id: pick.id, name: pick.n, ext: '', dir: '', project: pick.proj || null, track: '', cat: 'other', q: 3, aj: 0, bpm: 0, sr: 0, ch: 0,
      bits: 0, ms: pick.ms, size: pick.z, mtime: 0,
    groupKey: 'p:picks-unavailable', groupLabel: 'UNAVAILABLE', tags: [], hay: `${pick.n} ${pick.proj}`.toLowerCase(), unavailable: missing, judged,
  }), [pickList, judged]);
  const cur = tab === 'picks' ? { ...data.all, items: pickItems, status: judged ? 'ok' : data.all.status } : data[tab];
  const filtered = useMemo(() => filterItems(cur.items, { tab, vtag, maybe, query }), [cur.items, tab, vtag, maybe, query]);
  const groups = useMemo(() => groupItems(sortItems(filtered)), [filtered]);
  const rows = useMemo(() => visibleRows(groups, expandedKey), [groups, expandedKey]);
  const safeCursor = Math.min(cursor, Math.max(0, rows.length - 1));
  const win = windowRange({ scrollTop, viewportH: phone ? Math.max(viewportH, 8 * PHONE_ROW_H) : viewportH, rowH, total: rows.length });

  useEffect(() => {
    const el = listRef.current;
    if (!el) return;
    const next = scrollForRow(safeCursor, { scrollTop: el.scrollTop, viewportH: el.clientHeight || viewportH, rowH });
    if (next !== el.scrollTop) el.scrollTop = next;
  }, [safeCursor, viewportH, rowH]);

  const toggleGroup = useCallback((key) => {
    const next = expandedKey === key ? null : key;
    setExpandedKey(next);
    setCursor(visibleRows(groups, next).findIndex((r) => r.kind === 'project' && r.group.key === key));
  }, [expandedKey, groups]);

  const setPicks = useCallback((next) => {
    picksRef.current = next;
    setPicksState(next);
    writePicks(typeof localStorage !== 'undefined' ? localStorage : null, next);
  }, []);

  const flipPick = useCallback((item) => {
    const r = togglePick(picksRef.current, item);
    if (r.full) { setSaveMsg({ text: `PICKS FULL ${VOX_PICKS_CAP}`, tone: 'bad' }); return; }
    setPicks(r.picks);
  }, [setPicks]);

  const onSave = useCallback(async () => {
    if (saving || !picks.length) return;
    setSaving(true);
    stopRef.current = false;
    setSaveMsg({ text: 'CHECKING PICKS', tone: '' });
    let known = allKnown;
    if (dataRef.current.all.status !== 'ok') { // picks may live in the ALL index: resolve them before judging MISSING
      const res = await load('all');
      if (!res.error) known = prepareItems(res).concat(dataRef.current.vox.items);
    }
    const entries = pickRows(picksRef.current, known).map(({ pick, item }) => ({ pick, item }));
    // Each saved pick is marked as it lands (persisted), so leaving the screen mid-save never causes a duplicate on the next press.
    const stamp = (r) => {
      if (r.status === 'saved') setPicks(picksRef.current.map((p) => (p.id === r.id ? { ...p, savedAs: `${r.folder}/${r.file}`, savedAt: Date.now() } : p)));
      else setResults((prev) => ({ ...prev, [r.id]: r }));
    };
    const out = await runSaveVox(entries, makeVoxSaveDeps(),
      ({ index, total }) => setSaveMsg({ text: `SAVING ${index}/${total}`, tone: '' }),
      { phone: isPhone(), shouldStop: () => stopRef.current, onResult: stamp });
    if (stopRef.current) return; // left the screen: the run stopped after the item in flight; what saved stays marked
    const sum = saveSummary(out);
    setSaveMsg({ text: sum.text, tone: sum.ok ? 'ok' : 'bad' });
    setSaving(false);
  }, [saving, picks, allKnown, load]);

  const playItem = useCallback((item) => {
    if (!controller || item.unavailable) return;
    controller.prime();
    controller.toggle({ id: item.id, ext: item.ext, size: item.size, sr: item.sr, ch: item.ch, bits: item.bits, name: item.name });
  }, [controller]);

  const pressRow = useCallback((row) => {
    if (!row) return;
    if (row.kind === 'project') toggleGroup(row.group.key); else playItem(row.item);
  }, [toggleGroup, playItem]);

  useImperativeHandle(ref, () => ({
    move: (delta) => setCursor(cycleIndex(safeCursor, delta, rows.length)),
    press: () => pressRow(rows[safeCursor]),
  }), [safeCursor, rows, pressRow]);

  const onListKey = (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setCursor(cycleIndex(safeCursor, 1, rows.length)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setCursor(cycleIndex(safeCursor, -1, rows.length)); }
    else if ((e.key === 'Enter' || e.key === ' ') && !e.repeat) { e.preventDefault(); pressRow(rows[safeCursor]); }
    else if (e.key === 'ArrowRight' && rows[safeCursor]?.kind === 'project' && rows[safeCursor].group.key !== expandedKey) { e.preventDefault(); toggleGroup(rows[safeCursor].group.key); }
    else if (e.key === 'ArrowLeft' && expandedKey) { e.preventDefault(); toggleGroup(expandedKey); }
  };

  const submitKey = async (e) => {
    e.preventDefault();
    const key = keyDraft.trim();
    if (!key) return;
    const res = await load('vox', key); // the key is stored only once the route accepts it (it is shared with the library)
    if (!res.error) { storeKey(key); setKeyDraft(''); setKeyMsg(''); } else if (res.error === 'locked') setKeyMsg('WRONG KEY');
  };

  const status = data.vox.status; // the gate answer comes from the first (VOX) fetch
  const curRow = rows[safeCursor];
  const curItem = curRow?.kind === 'item' ? curRow.item : null;
  const playingId = preview?.status === 'playing' || preview?.status === 'loading' ? preview.id : null;
  const dash = '-';

  let body;
  if (status === 'locked') {
    body = (
      <div id="sp16-preview-vox-state">
        <span id="sp16-preview-vox-state-text">{keyMsg || 'KEY'}</span>
        <form id="sp16-preview-vox-unlock-form" onSubmit={submitKey}>
          <input id="sp16-preview-vox-key" type="password" autoComplete="off" value={keyDraft} aria-label="SP-16 samples key"
            onChange={(e) => setKeyDraft(e.target.value)} />
          <button id="sp16-preview-vox-unlock" type="submit" className="sp16-lcd-btn">UNLOCK</button>
        </form>
      </div>
    );
  } else if (status === 'off' || status === 'net') {
    body = (
      <div id="sp16-preview-vox-state">
        <span id="sp16-preview-vox-state-text">{status === 'off' ? 'SAMPLES OFF' : 'NO CONNECTION'}</span>
        {status === 'net' && <button id="sp16-preview-vox-retry" type="button" className="sp16-lcd-btn" onClick={() => load('vox')}>RETRY</button>}
      </div>
    );
  } else {
    const empty = cur.status === 'loading' || cur.status === 'idle' ? '...' : LOAD_ERRORS[cur.status] || (cur.items.length === 0 ? (tab === 'picks' ? 'NO PICKS. TAP A STAR' : 'INDEXING... TAP REFRESH') : 'NO MATCHES');
    body = (
      <>
        <div id="sp16-preview-vox-controls">
          <button id="sp16-preview-vox-tab-vox" type="button" className="sp16-chip" aria-pressed={tab === 'vox'} onClick={() => setTab('vox')}>VOX</button>
          <button id="sp16-preview-vox-tab-all" type="button" className="sp16-chip" aria-pressed={tab === 'all'} onClick={() => setTab('all')}>ALL</button>
          <button id="sp16-preview-vox-tab-picks" type="button" className="sp16-chip" aria-pressed={tab === 'picks'}
            onClick={() => setTab('picks')}>{picks.length ? `PICKS ${picks.length}` : 'PICKS'}</button>
          <span className="sp16-chip-gap" />
          {showVocalFolderTag ? <button id="sp16-preview-vox-chip-vtag" type="button" className="sp16-chip" aria-pressed={vtag} onClick={() => setVtag((v) => !v)}>{vocalTagLabel}</button> : null}
          <button id="sp16-preview-vox-chip-maybe" type="button" className="sp16-chip" aria-pressed={maybe && tab === 'vox'}
            disabled={tab !== 'vox'} onClick={() => setMaybe((v) => !v)}>MAYBE</button>
          <input
            id="sp16-preview-vox-search" type="search" autoComplete="off" autoCapitalize="off" spellCheck={false} placeholder="SEARCH"
              aria-label="Search vocals"
            value={queryDraft} onChange={(e) => setQueryDraft(e.target.value)}
          />
          <button id="sp16-preview-vox-refresh" type="button" className="sp16-chip" disabled={busy[tab]}
            onClick={() => load(tab)}>{busy[tab] ? '...' : 'REFRESH'}</button>
        </div>
        <div id="sp16-preview-vox-count">{rows.length || groups.length ? voxCountLine(groups, filtered, tab) : empty}</div>
        <StepScroll
          id="sp16-preview-vox-list" scrollRef={listRef} role="list" tabIndex={0} aria-label="Vocal stems"
          onKeyDown={onListKey} onScroll={(e) => setScrollTop(e.currentTarget.scrollTop)} pitch={phone ? PHONE_ROW_H : undefined} rowCount={rows.length}
        >
          <div id="sp16-preview-vox-list-body" style={{ height: rows.length * rowH }}>
            {rows.slice(win.start, win.end).map((r, k) => {
              const idx = win.start + k;
              const style = { top: idx * rowH, height: rowH };
              if (r.kind === 'project') {
                const g = r.group;
                const open = g.key === expandedKey;
                return (
                  <div
                    key={`g:${g.key}`} id={`sp16-preview-vox-project-${r.n}`} className="sp16-browser-item sp16-vox-line" style={style} role="presentation"
                    data-cursor={idx === safeCursor ? '1' : undefined} data-open={open ? '1' : undefined}
                  >
                    <button
                      id={`sp16-preview-vox-project-toggle-${r.n}`} type="button" className="sp16-row-cell" aria-expanded={open}
                      title={open ? 'Hide vocals' : 'Show vocals'} onClick={() => toggleGroup(g.key)}
                    >
                      {open ? '▾' : '▸'}
                    </button>
                    <button id={`sp16-preview-vox-project-row-${r.n}`} type="button" className="sp16-vox-row" role="listitem"
                      title={g.label} onClick={() => toggleGroup(g.key)}>
                      <span>{middleEllipsis(g.label, 36)}</span>
                      <span data-col="dim">{`${g.items.length} ${g.items.length === 1 ? 'ITEM' : 'ITEMS'}`}</span>
                      <span />
                      <span />
                      <span data-col="tag">{showVocalFolderTag && g.vtag ? vocalTagLabel : ''}</span>
                    </button>
                  </div>
                );
              }
              const it = r.item;
              const ps = playingId === it.id ? preview.status : preview?.status === 'error' && preview.id === it.id ? 'error' : 'idle';
              const tags = itemTags(it, tab === 'vox' ? 'vox' : 'all');
              const pk = pickById.get(it.id);
              const res = pk?.savedAs ? { status: 'saved' } : results[it.id];
              const resTag = res ? (res.reason && res.reason.length <= 9 ? res.reason : RESULT_TAGS[res.status]) : null;
              const tagText = it.unavailable ? (it.judged ? 'MISSING' : '...') : resTag || tags.shown;
              const rowTitle = `${it.name}${it.track ? ` / ${it.track}` : ''} / ${pk?.savedAs ? `SAVED ${pk.savedAs}` : res?.reason ? `${RESULT_TAGS[res.status]} ${res.reason}` : it.unavailable ? tagText : tags.all.join(' ')}`;
              const on = !!pk;
              return (
                <div
                  key={`i:${it.id}`} id={`sp16-preview-vox-item-shell-${r.i}`} className="sp16-browser-item sp16-vox-line sp16-vox-item"
                    style={style} role="presentation"
                  data-cursor={idx === safeCursor ? '1' : undefined} data-peek={ps === 'idle' ? undefined : ps}
                >
                  <Sp16PeekButton
                    id={`sp16-preview-vox-play-${r.i}`} state={ps} pressed={ps === 'playing' || ps === 'loading'} error={preview?.error} errors={PREVIEW_ERRORS}
                    noun="vocal" labelled={false} disabled={!!it.unavailable} onClick={() => { setCursor(idx); playItem(it); }}
                  />
                  <button
                    id={`sp16-preview-vox-fav-${r.i}`} type="button" className="sp16-row-cell sp16-row-fav" aria-pressed={on} data-on={on ? '1' : '0'}
                    aria-label={on ? 'Remove from picks' : 'Add to picks'} title={on ? 'Remove from picks' : 'Add to picks'}
                    onClick={() => { setCursor(idx); flipPick(it); }}
                  >
                    {on ? '\u2605' : '\u2606'}
                  </button>
                  <button
                    id={`sp16-preview-vox-item-${r.i}`} type="button" className="sp16-vox-row" role="listitem" title={rowTitle}
                      data-missing={it.unavailable ? '1' : undefined}
                    aria-current={ps === 'playing' ? 'true' : undefined} onClick={() => setCursor(idx)}
                  >
                    <span>{middleEllipsis(baseName(it.name), 34)}</span>
                    <span data-col="dim">{it.track ? middleEllipsis(it.track, 20) : ''}</span>
                    <span data-col="dim">{fmtDuration(it.ms) || dash}</span>
                    <span data-col="dim">{it.bpm ? Math.round(it.bpm) : dash}</span>
                    <span data-col="tag" data-result={res && !it.unavailable ? res.status : undefined}>{tagText}</span>
                  </button>
                </div>
              );
            })}
          </div>
        </StepScroll>
        <div id="sp16-preview-vox-bar">
          {saveMsg.text ? (
            <span id="sp16-preview-vox-save-status" role="status" data-tone={saveMsg.tone || undefined} title={saveMsg.text}>{saveMsg.text}</span>
          ) : (
            <span id="sp16-preview-vox-now" title={curItem ? `${curItem.dir ? `${curItem.dir}/` : ''}${curItem.name}` : undefined}>{curItem ? middleEllipsis(`${curItem.dir ? `${curItem.dir}/` : ''}${curItem.name}`, NOW_MAX_CHARS) : ''}</span>
          )}
          <button
            id="sp16-preview-vox-save" type="button" className="sp16-lcd-btn" disabled={saving || !picks.length}
            title={`Save the picked vocals as 44.1 kHz 16-bit WAV into the ${libraryWord} SP16/VOX folder`} onClick={onSave}
          >
            SAVE VOX TO SP16
          </button>
        </div>
      </>
    );
  }
  return <div id="sp16-preview-vox-shell">{body}</div>;
});

export default Sp16VoxScreen;
