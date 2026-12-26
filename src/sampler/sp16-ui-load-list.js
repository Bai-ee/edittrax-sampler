// Loop Studio SP-16 PREVIEW unit: the LOAD screen list logic (scene entries, filters, sort, grouping, rows, song names).
import { two, fileBase } from './sp16-lcd-consts.js';

/** Library items newest first (mtime desc, then name). */
export const newestFirst = (items) => [...items].sort((a,
  b) => (Number(b.mtime) || 0) - (Number(a.mtime) || 0) || String(a.name).localeCompare(String(b.name)));

// ── LOAD screen: one row per scene, filter chips (AND), sort, dupes, cycling ──
export const LOAD_FILTERS = ['ALL', 'COMPLETE', 'ARR', 'FULL', 'DRUMS', 'VOX'];
export const LOAD_SORTS = ['SCORE', 'DATE', 'BPM', 'NAME'];
export const DEFAULT_LOAD_PREFS = { filters: [], sort: 'SCORE', dir: 'desc', dupes: false };
const SORT_DEFAULT_DIR = { SCORE: 'desc', DATE: 'desc', BPM: 'asc', NAME: 'asc' };
const DRUM_ROLES = ['kick', 'snare', 'clap', 'hat', 'perc'];
const sumRoles = (roles, keys) => keys.reduce((n, k) => n + (Number(roles?.[k]) || 0), 0);

/**
 * Entries from the library list items and the optional index ({ roots:[{ id, items:{ [path]: { scenes:[...] } } }] }).
 * One entry per non-empty scene of an indexed file; a file the index does not know stays one plain entry (slot null, no metrics).
 */
export function sceneEntries(items, index) {
  const byRoot = new Map((index?.roots || []).map((r) => [r.id, r.items || {}]));
  const out = [];
  for (const it of items) {
    const info = byRoot.get(it.rootId)?.[it.path];
    const scenes = Array.isArray(info?.scenes) ? info.scenes : null;
    if (!scenes) { out.push({ key: `${it.rootId}:${it.path}`, item: it, slot: null, name: it.name, sceneName: '', indexed: false, mtime: it.mtime, score: 0, bpm: 0, arrRows: 0, tags: [], roles: {}, filledPads: 0, resolved: 0, dupOf: null }); continue; }
    for (const sc of scenes) {
      if (!(sc.filledPads > 0 || sc.longestSteps > 0 || sc.patterns > 0)) continue; // empty scene
      out.push({
        key: `${it.rootId}:${it.path}#${sc.slot}`, item: it, slot: sc.slot, name: it.name, sceneName: sc.name || '', indexed: true, mtime: it.mtime,
        score: Number(sc.score) || 0, bpm: Number(sc.bpm) || 0, arrRows: Number(sc.arrRows) || 0, tags: sc.tags || [], roles: sc.roles || {},
        filledPads: sc.filledPads || 0, resolved: sc.resolved || 0, dupOf: sc.dupOf || null,
      });
    }
  }
  return out;
}

/** One chip's test. COMPLETE: score >= 80 and every filled pad resolved; FULL: drums + bass/keys/pad, or vox; DRUMS: drum roles only. */
export function entryMatches(e, key) {
  const r = e.roles || {};
  const drums = sumRoles(r, DRUM_ROLES) > 0;
  const tonal = sumRoles(r, ['bass', 'keys', 'pad']) > 0;
  const vox = (Number(r.vox) || 0) > 0 || e.tags.includes('VOX');
  switch (key) {
    case 'ALL': return true;
    case 'COMPLETE': return e.score >= 80 && e.resolved === e.filledPads;
    case 'ARR': return e.arrRows > 0;
    case 'FULL': return (drums && tonal) || vox || e.tags.includes('FULL');
    case 'DRUMS': return drums && !tonal && !vox && sumRoles(r, ['full', 'loop', 'other']) === 0;
    case 'VOX': return vox;
    default: return true;
  }
}
/** Filters are ANDed (ALL or none = no restriction); `dupes` false hides scenes with dupOf. */
export function filterEntries(entries, { filters = [], dupes = false } = {}) {
  const active = filters.filter((f) => f !== 'ALL');
  return entries.filter((e) => (dupes || !e.dupOf) && active.every((f) => entryMatches(e, f)));
}
/** Sort copy. dir 'desc' | 'asc'; ties fall to name then slot, so the order is stable. */
export function sortEntries(entries, sort = 'SCORE', dir = 'desc') {
  const val = { SCORE: (e) => e.score, DATE: (e) => Number(e.mtime) || 0, BPM: (e) => e.bpm,
    NAME: (e) => String(e.name).toLowerCase() }[sort] || ((e) => e.score);
  const sign = dir === 'asc' ? 1 : -1;
  return [...entries].sort((a, b) => {
    const x = val(a);
    const y = val(b);
    const c = typeof x === 'string' ? x.localeCompare(y) : x - y;
    return sign * c || String(a.name).localeCompare(String(b.name)) || (a.slot ?? 0) - (b.slot ?? 0);
  });
}
/** Tapping the active sort flips its direction; a new sort starts at its own default direction. */
export function nextSortState(prefs, key) {
  if (prefs.sort === key) return { ...prefs, dir: prefs.dir === 'desc' ? 'asc' : 'desc' };
  return { ...prefs, sort: key, dir: SORT_DEFAULT_DIR[key] || 'desc' };
}
/** Chip toggle: ALL clears; any other chip toggles in the AND set. */
export function toggleFilter(filters, key) {
  if (key === 'ALL') return [];
  return filters.includes(key) ? filters.filter((f) => f !== key) : [...filters, key];
}
/** Stored prefs, sanitised (unknown values fall back to defaults). */
export function sanitizeLoadPrefs(raw) {
  const o = raw && typeof raw === 'object' ? raw : {};
  const sort = LOAD_SORTS.includes(o.sort) ? o.sort : DEFAULT_LOAD_PREFS.sort;
  return {
    filters: Array.isArray(o.filters) ? o.filters.filter((f) => LOAD_FILTERS.includes(f) && f !== 'ALL') : [],
    sort, dir: o.dir === 'asc' || o.dir === 'desc' ? o.dir : SORT_DEFAULT_DIR[sort], dupes: o.dupes === true,
  };
}
/** Wrapping step through a list of n rows (n 0 -> 0). */
export const cycleIndex = (i, delta, n) => (n > 0 ? (((i + delta) % n) + n) % n : 0);
/** Count line of the PROJECT list: a SCENE is one file, a SONG is one slot inside it. */
export const countLine = (scenes, songs) => `${scenes} SCENES / ${songs} SONGS`;

// ── SCENE (a project file) > SONG (one of its 16 slots) ──
export const songNo = (slot) => `SONG ${two((Number(slot) || 0) + 1)}`;
/** Name of one song: its own name, else "<file> SONG 04" (slot is zero-based). */
export const songTitle = (fileName, slot, ownName = '') => {
  const own = String(ownName || '').trim();
  if (own) return own;
  const base = fileBase(fileName);
  return Number.isInteger(slot) ? `${base} ${songNo(slot)}` : base;
};
const sceneKeyOf = (e) => `${e.item.rootId}:${e.item.path}`;
const GROUP_VAL = {
  SCORE: (g) => g.bestScore, DATE: (g) => Number(g.mtime) || 0, BPM: (g) => g.bpm, NAME: (g) => String(g.name).toLowerCase(),
};
/**
 * Entries (already filtered and sorted, one per song) -> one SCENE row per file:
 * { key, item, name, songs (by slot), indexed, bestScore, bpm (of the best song), mtime, tags (union) }.
 * Scenes follow the sort: SCORE best song score, DATE file mtime, BPM best song BPM, NAME file name.
 * A file the index does not know has no songs.
 */
export function groupScenes(entries, { sort = 'SCORE', dir = 'desc' } = {}) {
  const by = new Map();
  for (const e of entries) {
    const key = sceneKeyOf(e);
    let g = by.get(key);
    if (!g) { g = { key, item: e.item, name: e.name, songs: [], indexed: false, bestScore: 0, bpm: 0, mtime: e.mtime, tags: [] }; by.set(key, g); }
    if (e.slot !== null) g.songs.push(e);
  }
  const groups = [...by.values()];
  for (const g of groups) {
    g.songs.sort((a, b) => a.slot - b.slot);
    g.indexed = g.songs.length > 0;
    let best = null;
    for (const s of g.songs) if (!best || s.score > best.score) best = s;
    g.bestScore = best ? best.score : 0;
    g.bpm = best ? best.bpm : 0;
    g.tags = [...new Set(g.songs.flatMap((s) => s.tags || []))];
  }
  const val = GROUP_VAL[sort] || GROUP_VAL.SCORE;
  const sign = dir === 'asc' ? 1 : -1;
  return groups.sort((a, b) => {
    const x = val(a);
    const y = val(b);
    const c = typeof x === 'string' ? x.localeCompare(y) : x - y;
    return sign * c || String(a.name).localeCompare(String(b.name));
  });
}
/** The rows on screen: every scene, plus the songs of the one expanded scene. [{ kind:'scene', scene, n } | { kind:'song', entry, scene, n }]. */
export function visibleRows(scenes, expandedKey = null) {
  const out = [];
  scenes.forEach((scene, n) => {
    out.push({ kind: 'scene', scene, n });
    if (scene.key === expandedKey) for (const entry of scene.songs) out.push({ kind: 'song', entry, scene, n });
  });
  return out;
}
/** Short role/type tags for a row, at most `max`: the index tags first, then drums/bass/keys/pad when no tag covers them. */
export function entryTags(e, max = 3) {
  return (e.tags || []).slice(0, max);
}
