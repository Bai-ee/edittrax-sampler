// SP-16 preview, EMBER BROWSE: the sample list (pure, no React, no network). Two sources:
//   CARD     the unit card's sample folder as the read-only sample index sees it (any ".../PIONEER DJ SAMPLER/Samples/..." folder). A file there is
//            assigned as "$Int0/%Smp/<path under Samples>", the ref the unit itself writes; the library route serves it from any root that holds it.
//   PROJECT  the samples the open project's pads already use (any scene), assigned by their own ref (package members included).
// Rows: browseRows(items, { path, query }) -> [{ kind: 'up' | 'folder' | 'file', key, label, count?, item? }].
import { isAssignableRef } from './sp16-sample-edit.js';

const PROJECT_FOLDER = 'PROJECT';
const SEARCH_CAP = 200;
const CARD_DIR_RE = /(?:^|\/)PIONEER DJ SAMPLER\/Samples(?:\/(.*))?$/;
const AUDIO_RE = /\.(wav|aif|aiff)$/i;
const baseOf = (p) => String(p).split('/').pop();
export const stemOf = (name) => String(name).replace(/\.[A-Za-z0-9]+$/, '');

/** Card samples from the sample index (v1 client projection: { dirs, items: [{ id, n, d, ms, sr, ch }] }), one per path under Samples/, sorted by path. */
export function cardItems(index) {
  const dirs = Array.isArray(index?.dirs) ? index.dirs : [];
  const seen = new Map();
  for (const it of Array.isArray(index?.items) ? index.items : []) {
    if (!it || typeof it.n !== 'string' || !AUDIO_RE.test(it.n)) continue;
    const m = CARD_DIR_RE.exec(dirs[it.d] ?? '');
    if (!m) continue;
    const folder = (m[1] || '').replace(/\/+$/, '');
    const rel = folder ? `${folder}/${it.n}` : it.n;
    if (seen.has(rel)) continue;
    const ref = `$Int0/%Smp/${rel}`;
    seen.set(rel, {
      id: it.id, name: it.n, folder, rel, ref, ms: Number.isFinite(it.ms) ? it.ms : 0, sr: Number.isFinite(it.sr) ? it.sr : 0,
        assignable: isAssignableRef(ref), source: 'card',
    });
  }
  return [...seen.values()].sort((a, b) => (a.rel < b.rel ? -1 : a.rel > b.rel ? 1 : 0));
}

/** The samples the project's pads use, one per ref, in scene / track order. */
export function projectItems(scenes) {
  const seen = new Map();
  for (const sc of Array.isArray(scenes) ? scenes : []) {
    for (const pad of sc?.tracks || []) {
      const ref = pad?.sample?.raw;
      if (!ref || seen.has(ref)) continue;
      const name = baseOf(pad.sample.relPath || ref);
      seen.set(ref,
        { id: `p:${ref}`, name, folder: PROJECT_FOLDER, rel: `${PROJECT_FOLDER}/${name}`, ref, ms: 0, sr: 0,
        assignable: isAssignableRef(ref), source: 'project' });
    }
  }
  return [...seen.values()];
}

const words = (q) => String(q || '').toLowerCase().split(/\s+/).filter(Boolean);
const byLabel = (a, b) => a.label.localeCompare(b.label, 'en', { numeric: true, sensitivity: 'base' });

/**
 * The rows of one folder (`path` '' = the top: PROJECT first, then the card folders), or, with a `query`, every file whose path holds all its
 * words (at most SEARCH_CAP). Folders first (with their file counts), then files.
 */
export function browseRows(items, { path = '', query = '' } = {}) {
  const q = words(query);
  if (q.length) {
    const hits = [];
    for (const it of items) {
      const hay = it.rel.toLowerCase();
      if (q.every((w) => hay.includes(w))) { hits.push({ kind: 'file', key: `f:${it.id}`, label: stemOf(it.name), item: it }); if (hits.length >= SEARCH_CAP) break; }
    }
    return hits;
  }
  const rows = path ? [{ kind: 'up', key: 'up', label: 'UP' }] : [];
  const folders = new Map();
  const files = [];
  const prefix = path ? `${path}/` : '';
  for (const it of items) {
    if (path && it.folder !== path && !it.folder.startsWith(prefix)) continue;
    const rest = path ? (it.folder === path ? '' : it.folder.slice(prefix.length)) : it.folder;
    if (!rest) { files.push({ kind: 'file', key: `f:${it.id}`, label: stemOf(it.name), item: it }); continue; }
    const top = rest.split('/')[0];
    folders.set(top, (folders.get(top) || 0) + 1);
  }
  const folderRows = [...folders].map(([name, count]) => ({ kind: 'folder', key: `d:${prefix}${name}`, label: name, path: `${prefix}${name}`, count }));
  folderRows.sort((a, b) => (a.label === PROJECT_FOLDER ? -1 : b.label === PROJECT_FOLDER ? 1 : byLabel(a, b)));
  files.sort(byLabel);
  return [...rows, ...folderRows, ...files];
}

/** Top-line title of a folder: "SAMPLES", "SAMPLES > XD5 > KICKS" (the last two levels on phone). */
export function browseTitle(path, query, phone = false) {
  if (words(query).length) return 'SEARCH';
  const parts = ['SAMPLES', ...String(path || '').split('/').filter(Boolean)];
  return (phone ? parts.slice(-2) : parts).join(' > ');
}

/** The folder above `path` ('' at the top). */
export const parentPath = (path) => String(path || '').split('/').slice(0, -1).join('/');

/** m:ss.s of a duration in ms ('' when unknown). */
export function msText(ms) {
  if (!Number.isFinite(ms) || ms <= 0) return '';
  const s = ms / 1000;
  return s < 60 ? `${s.toFixed(s < 10 ? 2 : 1)}S` : `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;
}
