// Loop Studio — SP-16 PREVIEW "VOX" browser: pure helpers (no React, no network). The index comes from the
// read-only /api/sp16-samples route (schema v1, see sp16-samples-client.js); this file turns it into rows.
//
// Pipeline: prepareItems(index) -> filterItems(items, view) -> sortItems -> groupItems -> visibleRows(groups, expandedKey) -> windowRange(...)
// The list is grouped by project like SCENE -> SONG in the PROJECT list: one project open at a time.

import { fileBase } from './sp16-lcd-consts.js';
import { showVocalFolderTag, vocalTagLabel } from './sp16-edition.js';

export const VOX_ROW_H = 17;
const VOX_OVERSCAN = 6;
export const VOX_PREVIEW_SECONDS = 45;
const VOX_PCM_HEADER_SLACK = 64 * 1024; // chunk headers (bext, smpl, LIST ...) before the audio data
const VOX_PCM_CAP_BYTES = 24 * 1024 * 1024;
const VOX_PCM_UNKNOWN_CAP_BYTES = 8 * 1024 * 1024;
export const VOX_PCM_RETRY_HEADER_SLACK = 1024 * 1024; // second try when the chunk headers outgrew VOX_PCM_HEADER_SLACK
const VOX_MP3_RANGE_BYTES = 3 * 1024 * 1024; // ~45 s at 320k; a cut mp3 decodes fine
const VOX_M4A_MAX_BYTES = 6 * 1024 * 1024; // m4a cannot be cut (moov may sit at the end): whole file or no preview

const PCM_EXTS = new Set(['wav', 'aif', 'aiff']);

export const extOf = (name) => {
  const m = /\.([A-Za-z0-9]+)$/.exec(String(name || ''));
  return m ? m[1].toLowerCase() : '';
};
export const isPcmExt = (ext) => PCM_EXTS.has(ext);

/** m:ss, or '' when the duration is unknown. */
export function fmtDuration(ms) {
  if (!Number.isFinite(ms) || ms <= 0) return '';
  const s = Math.round(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

const dirLabel = (dir) => String(dir || '').split('/').filter(Boolean).slice(-2).join(' / ');

/**
 * Index (v1, client projection) -> flat rows with everything the list needs, computed once per fetch.
 * `hay` is the pre-lowercased search string (name + track + project + dir).
 */
export function prepareItems(index) {
  const dirs = Array.isArray(index?.dirs) ? index.dirs : [];
  const projects = Array.isArray(index?.projects) ? index.projects : [];
  const raw = Array.isArray(index?.items) ? index.items : [];
  const out = [];
  for (const r of raw) {
    if (!r || typeof r.id !== 'string' || typeof r.n !== 'string') continue;
    const dir = dirs[r.d] ?? '';
    const project = Number.isInteger(r.p) ? (projects[r.p] ?? null) : null;
    const track = typeof r.t === 'string' ? r.t : '';
    const cat = r.c || 'other';
    const tags = [];
    if (r.aj && showVocalFolderTag) tags.push(vocalTagLabel);
    if (r.q === 1) tags.push('MAYBE');
    if (r.f) tags.push(String(r.f).toUpperCase());
    if (r.s) tags.push(String(r.s).toUpperCase());
    tags.push(cat.toUpperCase());
    out.push({
      id: r.id,
      name: r.n,
      ext: extOf(r.n),
      dir,
      project,
      track,
      cat,
      q: Number.isFinite(r.q) ? r.q : 3,
      aj: r.aj && showVocalFolderTag ? 1 : 0,
      bpm: Number.isFinite(r.bpm) && r.bpm > 0 ? r.bpm : 0,
      sr: Number.isFinite(r.sr) ? r.sr : 0,
      ch: Number.isFinite(r.ch) ? r.ch : 0,
      bits: Number.isFinite(r.b) ? r.b : 0,
      ms: Number.isFinite(r.ms) ? r.ms : 0,
      size: Number.isFinite(r.z) ? r.z : 0,
      mtime: Number.isFinite(r.m) ? r.m : 0,
      groupKey: project !== null ? `p:${r.p}` : `d:${r.d}`,
      groupLabel: project !== null ? project : (dirLabel(dir) || 'NO FOLDER'),
      tags: [...new Set(tags)],
      hay: `${r.n} ${track} ${project || ''} ${dir}`.toLowerCase(),
    });
  }
  return out;
}

/**
 * view: { tab:'vox'|'all', vtag:boolean, maybe:boolean, query:string }.
 * VOX tab = vocals with confidence 2+, plus confidence 1 when MAYBE is on. ALL tab shows every row (MAYBE does not apply).
 */
export function filterItems(items, view) {
  const { tab = 'vox', vtag = false, maybe = false } = view || {};
  const terms = String(view?.query || '').toLowerCase().split(/\s+/).filter(Boolean);
  return items.filter((it) => {
    if (tab === 'vox' && (it.cat !== 'vocal' || (it.q < 2 && !maybe))) return false;
    if (vtag && !it.aj) return false;
    for (const t of terms) if (!it.hay.includes(t)) return false;
    return true;
  });
}

/** One sort: vocal-tag first, then newest, then name. */
export function sortItems(items) {
  return [...items].sort((a, b) => (b.aj - a.aj) || (b.mtime - a.mtime) || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
}

/**
 * Sorted items -> groups [{ key, label, items, vtag (count), newest }], ordered like the items (vocal-tag first, then newest).
 * Items with no project fall into their folder.
 */
export function groupItems(sorted) {
  const map = new Map();
  for (const it of sorted) {
    let g = map.get(it.groupKey);
    if (!g) { g = { key: it.groupKey, label: it.groupLabel, items: [], vtag: 0, newest: 0 }; map.set(it.groupKey, g); }
    g.items.push(it);
    if (it.aj) g.vtag += 1;
    if (it.mtime > g.newest) g.newest = it.mtime;
  }
  return [...map.values()].sort((a, b) => ((b.vtag > 0) - (a.vtag > 0)) || (b.newest - a.newest) || (a.label < b.label ? -1 : a.label > b.label ? 1 : 0));
}

/**
 * Rows of the list: every group header, plus the items of the expanded group only.
 * Group rows: { kind:'project', n, group }; item rows: { kind:'item', i (ordinal among item rows), item, group }.
 */
export function visibleRows(groups, expandedKey) {
  const rows = [];
  let i = 0;
  groups.forEach((g, n) => {
    rows.push({ kind: 'project', n, group: g });
    if (g.key === expandedKey) for (const item of g.items) { rows.push({ kind: 'item', i, item, group: g }); i += 1; }
  });
  return rows;
}

/** Row index range [start, end) to render for a scroll position; never more than the viewport plus overscan. */
export function windowRange({ scrollTop = 0, viewportH = 0, rowH = VOX_ROW_H, total = 0, overscan = VOX_OVERSCAN } = {}) {
  if (total <= 0 || rowH <= 0) return { start: 0, end: 0 };
  const first = Math.floor(Math.max(0, scrollTop) / rowH);
  const last = Math.ceil((Math.max(0, scrollTop) + Math.max(0, viewportH)) / rowH);
  return { start: Math.max(0, first - overscan), end: Math.min(total, last + overscan) };
}

/** scrollTop that brings row `idx` fully into view, or the current one when it already is. */
export function scrollForRow(idx, { scrollTop = 0, viewportH = 0, rowH = VOX_ROW_H } = {}) {
  const top = idx * rowH;
  if (top < scrollTop) return top;
  if (top + rowH > scrollTop + viewportH) return Math.max(0, top + rowH - viewportH);
  return scrollTop;
}

/** "N PROJECTS / M VOCALS" (ALL tab: SAMPLES). */
export function voxCountLine(groups, items, tab = 'vox') {
  const g = groups.length;
  const n = items.length;
  const noun = tab === 'vox' ? (n === 1 ? 'VOCAL' : 'VOCALS') : (n === 1 ? 'SAMPLE' : 'SAMPLES');
  return `${g} ${g === 1 ? 'PROJECT' : 'PROJECTS'} / ${n} ${noun}`;
}

/** The one tag shown on a row (VOX tab: vocal-tag, MAYBE, flavour or source; ALL tab: the category) and the full list for its hover title. */
export function itemTags(item, tab = 'vox') {
  const cat = item.cat.toUpperCase();
  const all = tab === 'all' ? [cat, ...item.tags.filter((t) => t !== cat)] : item.tags;
  return { shown: all[0] || cat, all };
}

/** m4a needs the whole file to decode; past VOX_M4A_MAX_BYTES (or an unknown size) it is not previewed. */
export const previewTooBig = (item) => item?.ext === 'm4a' && !(Number.isFinite(item.size) && item.size > 0 && item.size <= VOX_M4A_MAX_BYTES);

/** Last byte (inclusive) to request for a preview, or null for "the whole file". headerSlack > the default is the retry after a header overrun. */
export function previewRangeEnd(item, { headerSlack = VOX_PCM_HEADER_SLACK } = {}) {
  const size = Number.isFinite(item?.size) && item.size > 0 ? item.size : 0;
  let cap;
  if (isPcmExt(item?.ext)) {
    const bps = item.sr > 0 && item.ch > 0 && item.bits > 0 ? item.sr * item.ch * Math.ceil(item.bits / 8) : 0;
    cap = bps ? Math.min(VOX_PCM_CAP_BYTES, Math.ceil(bps * VOX_PREVIEW_SECONDS) + headerSlack) : VOX_PCM_UNKNOWN_CAP_BYTES;
  } else if (item?.ext === 'm4a') return null;
  else cap = VOX_MP3_RANGE_BYTES;
  if (size && size <= cap) return null;
  return cap - 1;
}

/** The tail-of-name shown for the playing row in the top bar. */
export { fileBase as baseName };
