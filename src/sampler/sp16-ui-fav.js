// Loop Studio SP-16 PREVIEW unit: FAV folders, FAVORITES, FOLDERS slots, build and save progress, and screen texts of those flows.
import { two, fileBase } from './sp16-lcd-consts.js';
import { clamp, middleEllipsis } from './sp16-ui-format.js';
import { cycleIndex, songNo } from './sp16-ui-load-list.js';

// ── FAV folders: a favourite is one scene (a song); a folder is a master project of up to 16 of them ──
export const FAV_MAX = 16;
export const FAV_RAM_WARN_MB = 200;
const favCount = (folder) => `${two(folder?.items?.length || 0)}/${FAV_MAX}`;
export const favCountText = favCount;
const favName = (folder) => middleEllipsis(String(folder?.name || 'MASTER').toUpperCase(), 14);

/** The folder with `id`, else the first one (a stored id of a deleted folder falls back), else null. */
export function pickFavFolder(doc, id) {
  const list = Array.isArray(doc?.folders) ? doc.folders : [];
  return list.find((f) => f.id === id) || list[0] || null;
}

/** What FAV would save for the loaded scene; null (key disabled) when it has no library file (in-memory preview or built folder). */
export function favRefFor({
  fileRef, slot, pattern, songName, bpm,
} = {}) {
  if (!fileRef || !fileRef.rootId || !fileRef.path || fileRef.preview || fileRef.local || !Number.isInteger(slot) || slot < 0 || slot > 15) return null;
  const ref = {
    rootId: fileRef.rootId, path: fileRef.path, slot, songName: String(songName || '').slice(0, 64), bpm: Number.isFinite(bpm) ? Number(bpm) : null,
  };
  if (Number.isInteger(pattern) && pattern >= 0 && pattern <= 255) ref.pattern = pattern;
  return ref;
}

/** The folder item that is this scene (same file and scene slot), else null. */
export const findFavItem = (folder,
  ref) => (ref && folder ? (folder.items || []).find((i) => i.rootId === ref.rootId && i.path === ref.path && i.slot === ref.slot) || null : null);

/** The FAVORITES (unlimited) entry that is this scene (same file and scene slot), else null. */
export const findStar = (doc,
  ref) => (ref && Array.isArray(doc?.stars) ? doc.stars.find((i) => i.rootId === ref.rootId && i.path === ref.path && i.slot === ref.slot) || null : null);

/** True when the folder holds FAV_MAX songs and none of them is `ref`: the slot icon cannot add (disabled with a title). */
export const folderBlocksAdd = (folder, ref) => !!folder && (folder.items || []).length >= FAV_MAX && !findFavItem(folder, ref);

/** OSD text of a FAVORITES (star) press: kind add | remove; `doc` is the doc AFTER the change. */
export const starFlash = (kind, doc) => `${kind === 'remove' ? 'UNSTARRED' : 'STARRED'} ${doc?.stars?.length || 0}`;

/** The peek entry of a FAVORITES row (a library file + scene slot; the key never collides with a PROJECT list key). */
export function starPeekEntry(star) {
  const name = String(star?.path || '').split('/').pop() || '';
  const kind = (name.match(/\.([A-Za-z0-9]+)$/) || [])[1]?.toLowerCase() || 'prj';
  return { key: `star:${star?.id}`, item: { rootId: star?.rootId, path: star?.path, name, kind, size: 0 },
    slot: Number.isInteger(star?.slot) ? star.slot : null };
}

/** Peek entry of a FOLDERS slot item (same ref shape as a star); keyed by the item id so it never collides with a star or a list row. */
export function folderPeekEntry(item) {
  const e = starPeekEntry(item);
  return { ...e, key: `slot:${item?.id}` };
}

/** OSD text of a FAV press: kind add | remove | full | folder. `folder` is the folder AFTER the change. */
export function favFlash(kind, folder) {
  if (kind === 'full') return `${favName(folder)} FULL`;
  if (kind === 'folder') return `FOLDER ${favName(folder)} ${favCount(folder)}`;
  return `${kind === 'remove' ? 'UNFAV' : 'FAV'} ${favName(folder)} ${favCount(folder)}`;
}

/** Screen text for a failed FAV request ({ status, code, error }); status 0 = network. */
export function favErrorText(res, folder) {
  const code = res?.code;
  if (code === 'FULL') return `${favName(folder)} FULL`;
  if (code === 'FOLDERS_FULL') return 'FOLDERS FULL';
  if (code === 'STARS_FULL') return 'FAVORITES FULL';
  if (code === 'REV') return 'FAV CHANGED, TRY AGAIN';
  if (res?.status === 401) return 'FAV LOCKED';
  if (res?.status === 404 && !code) return 'FAV OFF';
  if (res?.status === 0) return 'FAV OFFLINE';
  if (code === 'BAD_REQUEST' && res.error) return String(res.error).toUpperCase().slice(0, 40);
  return 'FAV ERROR';
}

/** NEW folder: "FOLDER 2", "FOLDER 3"... the lowest number (from 2) not taken. */
export function autoFolderName(doc) {
  const taken = new Set((doc?.folders || []).map((f) => String(f.name).trim().toUpperCase()));
  let n = 2;
  while (taken.has(`FOLDER ${n}`)) n += 1;
  return `FOLDER ${n}`;
}

/** Id of the folder `delta` steps from the active one (wraps). */
export function nextFavFolderId(doc, currentId, delta = 1) {
  const list = doc?.folders || [];
  if (!list.length) return null;
  const at = Math.max(0, list.findIndex((f) => f.id === pickFavFolder(doc, currentId)?.id));
  return list[cycleIndex(at, delta, list.length)].id;
}

/** One FOLDERS slot row: "05 SONG NAME 124" or "05 --". `i` is zero-based. */
export function slotLabel(item, i, max = 16) {
  const no = two(i + 1);
  if (!item) return `${no} --`;
  const file = fileBase(String(item.path || '').split('/').pop());
  const own = fileBase(item.songName);
  // A song with no name of its own (none stored, or just the file name) reads "<file> SONG 04".
  const unnamed = Number.isInteger(item.slot) && (!own || own.toLowerCase() === file.toLowerCase());
  const name = unnamed ? `${middleEllipsis(file || 'SONG', max - 3)} ${songNo(item.slot)}` : middleEllipsis(own || file || 'SONG', max);
  return `${no} ${name} ${Number.isFinite(item.bpm) && item.bpm > 0 ? Math.round(item.bpm) : '--'}`;
}

/** Index a slot moves to for dir -1 (up) / +1 (down) among `count` filled slots; null when it cannot move. */
export function slotMoveTarget(sel, dir, count) {
  if (!Number.isInteger(sel) || sel < 0 || sel >= count) return null;
  const to = sel + dir;
  return to < 0 || to >= count ? null : to;
}

/**
 * Slot index under a point. `rects` are the slot boxes in the same coordinate space as x/y (any scale).
 * Inside a box -> that slot; in a gap but inside the list bounds -> the nearest slot; outside the list -> -1.
 */
export function slotIndexFromPoint(x, y, rects) {
  if (!Array.isArray(rects) || !rects.length || !Number.isFinite(x) || !Number.isFinite(y)) return -1;
  let left = Infinity; let top = Infinity; let right = -Infinity; let bottom = -Infinity;
  for (let i = 0; i < rects.length; i += 1) {
    const r = rects[i];
    if (!r) continue;
    if (x >= r.left && x <= r.right && y >= r.top && y <= r.bottom) return i;
    left = Math.min(left, r.left); top = Math.min(top, r.top); right = Math.max(right, r.right); bottom = Math.max(bottom, r.bottom);
  }
  if (x < left || x > right || y < top || y > bottom) return -1;
  let best = -1; let bestD = Infinity;
  for (let i = 0; i < rects.length; i += 1) {
    const r = rects[i];
    if (!r) continue;
    const dx = x - (r.left + r.right) / 2; const dy = y - (r.top + r.bottom) / 2;
    const dd = dx * dx + dy * dy;
    if (dd < bestD) { bestD = dd; best = i; }
  }
  return best;
}

/** The list as it would read with item `from` dropped at index `to` (a copy; `to` past the end means the end). */
export function previewOrder(items, from, to) {
  const list = Array.isArray(items) ? items.slice() : [];
  if (!Number.isInteger(from) || from < 0 || from >= list.length || !Number.isInteger(to)) return list;
  const dest = clamp(to, 0, list.length - 1);
  if (dest === from) return list;
  const [it] = list.splice(from, 1);
  list.splice(dest, 0, it);
  return list;
}

/** Build progress: feed each master-builder event, show buildProgressText. */
export const BUILD_PROGRESS_START = { item: 0, total: 0, samples: 0 };
export function buildProgressNext(prev, e) {
  const s = prev || BUILD_PROGRESS_START;
  if (!e) return s;
  const total = Number.isInteger(e.total) ? e.total : s.total;
  if (e.phase === 'item') return { ...s, total, item: (Number(e.itemIndex) || 0) + 1 };
  if (e.phase === 'sample') return { ...s, total, samples: Number.isInteger(e.samples) ? e.samples : s.samples + 1 };
  return { ...s, total };
}
export const buildProgressText = (st) => `BUILD ${st.item}/${st.total} SAMPLES ${st.samples}`;
/** Build fraction for the load panel bar: items done over total (a started item counts a little more with each sample it read). */
export const buildProgressFrac = (st) => (st.total > 0 ? Math.min(1,
  Math.max(0, (Math.max(0, st.item - 1) + st.itemSamples / (st.itemSamples + 8)) / st.total)) : null);

/**
 * SAVE progress (server stream events -> one number). Weights: reading the songs 0..70%, packing 70..75%, writing the file 75..98% by bytes
 * (the last 2% is the rename and the reply). The fraction never goes backwards. Feed each event to saveProgressNext.
 */
export const SAVE_PROGRESS_START = { item: 0, total: 0, itemSamples: 0, frac: 0 };
export function saveProgressNext(prev, e) {
  const s = prev || SAVE_PROGRESS_START;
  if (!e) return s;
  const total = Number.isInteger(e.total) ? e.total : s.total;
  let next = { ...s, total };
  if (e.phase === 'item') next = { ...next, item: (Number(e.itemIndex) || 0) + 1, itemSamples: 0 };
  else if (e.phase === 'sample') next = { ...next, itemSamples: s.itemSamples + 1 };
  let frac = s.frac;
  if (e.phase === 'item' || e.phase === 'sample') { const f = buildProgressFrac(next); if (f !== null) frac = 0.7 * f; }
  else if (e.phase === 'build') frac = 0.72;
  else if (e.phase === 'done') frac = 0.75;
  else if (e.phase === 'write' && e.size > 0) frac = 0.75 + 0.23 * Math.min(1, e.written / e.size);
  return { ...next, frac: Math.max(s.frac, Math.min(0.98, Number.isFinite(frac) ? frac : s.frac)) };
}
export const saveProgressText = (st) => `SAVING ${Math.round((st?.frac || 0) * 100)}%`;
export const saveProgressView = (st) => ({ text: saveProgressText(st), frac: st.frac });

/** Screen lines for a finished build: missing songs, RAM over the warning size, bpm and sample notes. */
export function buildReportLines(report) {
  const out = [];
  for (const m of report?.missing || []) out.push(`MISSING ${String(m.songName || 'SONG').toUpperCase()}: ${String(m.reason || 'NOT FOUND').toUpperCase()}`);
  if (Number(report?.ramMB) > FAV_RAM_WARN_MB) out.push(`RAM ${Math.round(report.ramMB)} MB OVER ${FAV_RAM_WARN_MB} MB`);
  let samplesGone = 0;
  for (const w of report?.warnings || []) {
    const text = String(w);
    const bpmMatch = text.match(/^(?:slot (\d+): )?bpm differs.*\(([\d.]+) BPM in the source\).*plays at ([\d.]+) BPM/i);
    const gone = text.match(/(\d+) sample\(s\) not found/i);
    if (/Sample RAM/i.test(text)) continue; // the RAM line above says it
    if (bpmMatch) out.push(`BPM ${bpmMatch[1] ? `SONG ${Number(bpmMatch[1]) + 1} ` : ''}${bpmMatch[2]} TO ${bpmMatch[3]}`);
    else if (gone) samplesGone += Number(gone[1]);
    else out.push(text.toUpperCase().slice(0, 70));
  }
  if (samplesGone) out.push(`${samplesGone} SAMPLES NOT FOUND`);
  return out;
}

/** "<NAME>.tpkg" with characters a file name cannot hold replaced. */
export const folderExportName = (name) => `${String(name || 'MASTER').replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').trim() || 'MASTER'}.tpkg`;

/** Screen text for a failed SAVE TO SP16 ({ status, error }): 404 = the server has no export folder, 409 = another save is running. */
export function saveErrorText(res) {
  if (res?.status === 404) return 'SAVE OFF';
  if (res?.status === 409) return 'BUSY';
  if (res?.status === 401) return 'FAV LOCKED';
  if (res?.status === 0) return 'FAV OFFLINE';
  return String(res?.error || 'SAVE FAILED').toUpperCase().slice(0, 60);
}

/** Library mtime (ms) -> "MM/DD/YY" in local time; '' when unknown. */
export function shortDate(ms) {
  const n = Number(ms);
  if (!Number.isFinite(n) || n <= 0) return '';
  const d = new Date(n);
  const p2 = (v) => String(v).padStart(2, '0');
  return `${p2(d.getMonth() + 1)}/${p2(d.getDate())}/${p2(d.getFullYear() % 100)}`;
}
