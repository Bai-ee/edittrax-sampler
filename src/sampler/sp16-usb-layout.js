// SP-16 virtual unit, USB mode: the SP-16 folder layout on a USB stick the user plugs into their computer (browser File System Access API).
// Pure helpers over a directory handle (the browser's FileSystemDirectoryHandle, or any object with the same few methods), so node tests
// run them on plain mocks. Read-only: nothing here writes, renames or deletes; writing lives in sp16-usb-save.js.
//
// Layout (the unit's own, as on the card backups): <stick>/PIONEER DJ SAMPLER/{Projects, Scenes, Samples}. Projects holds .prj / .tpkg one
// level deep plus one subfolder level, Scenes holds .scn, .tpkg may also sit at the top of the SP-16 folder (same rules as the library list).
// EMBER16 (third-party app for the unit, from its public README): it runs from a stick whose root holds `autoexec.bin`, and keeps its extras in
// a companion `<name>.prj.sp16x` next to the project. Either marks the stick as an EMBER stick.

import { LIBRARY_SAMPLE_REF_RE } from './sp16-format/names.js';

export const USB_ROOT_ID = 'usb';
const USB_LABEL = 'USB';
const CARD_FOLDER = 'PIONEER DJ SAMPLER';
const EMBER_BOOT_FILE = 'autoexec.bin';
const EMBER_COMPANION = /\.prj\.sp16x$/i;
const PROJECT_KIND = { '.prj': 'prj', '.tpkg': 'tpkg' };

const lower = (s) => String(s || '').toLowerCase();
const extOf = (name) => { const m = /\.[^.]+$/.exec(String(name || '')); return m ? m[0].toLowerCase() : ''; };
const hidden = (name) => String(name || '').startsWith('.');

/** [{ name, kind, handle }] of a directory (never throws: an unreadable folder lists as empty). */
export async function listDir(dir) {
  const out = [];
  if (!dir || typeof dir.entries !== 'function') return out;
  try {
    for await (const [name, handle] of dir.entries()) out.push({ name, kind: handle.kind, handle });
  } catch { /* unreadable: empty */ }
  return out;
}

/** The child of `entries` named `name`, case-insensitive (FAT sticks ignore case), of `kind`, or null. */
function childNamed(entries, name, kind) {
  return entries.find((e) => e.kind === kind && lower(e.name) === lower(name)) || null;
}

/**
 * Scans the folder the user picked the way the unit scans a stick: the PIONEER DJ SAMPLER folder in it, or up to two levels down (the user
 * may pick the stick root, a folder above it, or the SP-16 folder itself), else a folder that holds Projects / Scenes directly (a copy).
 * Returns { card, cardPath, ember, rootName } or null when no SP-16 layout is there. `cardPath` = the card folder's path inside the picked
 * folder ('' when the picked folder IS the card). `ember`: autoexec.bin next to the card folder or in the picked folder.
 */
export async function findCard(root, { depth = 2 } = {}) {
  const top = await listDir(root);
  const rootBoot = !!childNamed(top, EMBER_BOOT_FILE, 'file');
  if (lower(root?.name) === lower(CARD_FOLDER) && (childNamed(top, 'Projects', 'directory') || childNamed(top, 'Scenes', 'directory'))) {
    return { card: root, cardPath: '', ember: rootBoot, rootName: root?.name || '' };
  }
  // breadth first: the shallowest PIONEER DJ SAMPLER wins
  let level = [{ dir: root, entries: top, path: '' }];
  for (let d = 0; d <= depth && level.length; d += 1) {
    const next = [];
    for (const at of level) {
      const sub = childNamed(at.entries, CARD_FOLDER, 'directory');
      if (sub) {
        return { card: sub.handle, cardPath: `${at.path}${sub.name}`, ember: rootBoot || !!childNamed(at.entries, EMBER_BOOT_FILE, 'file'),
          rootName: root?.name || '' };
      }
      if (d < depth) {
        for (const e of at.entries) {
          if (e.kind === 'directory' && !hidden(e.name)) next.push({ dir: e.handle, entries: await listDir(e.handle), path: `${at.path}${e.name}/` });
        }
      }
    }
    level = next;
  }
  if (childNamed(top, 'Projects', 'directory') || childNamed(top, 'Scenes', 'directory')) {
    return { card: root, cardPath: '', ember: rootBoot, rootName: root?.name || '' };
  }
  return null;
}

async function statItem(handle, path, kind) {
  try {
    const f = await handle.getFile();
    return { path, name: handle.name || path.split('/').pop(), kind, size: f.size, mtime: f.lastModified };
  } catch { return null; }
}

/**
 * Lists the projects of a card folder like the library route lists a root: Projects/ (one level + one subfolder level, .prj / .tpkg),
 * Scenes/*.scn, top-level *.tpkg. Never Samples/. A .prj with a `.prj.sp16x` companion gets `ember: true`.
 * @returns {Promise<{ items: Array<{path,name,kind,size,mtime,ember?}>, ember: boolean }>} items newest first
 */
export async function listCard(card) {
  const top = await listDir(card);
  const cands = []; // [handle, path, kind]
  const companions = new Set(); // lower-case paths of the .prj each .sp16x belongs to
  const scanProjects = (entries, prefix) => {
    for (const e of entries) {
      if (hidden(e.name) || e.kind !== 'file') continue;
      if (EMBER_COMPANION.test(e.name)) { companions.add(lower(`${prefix}${e.name.replace(/\.sp16x$/i, '')}`)); continue; }
      const k = PROJECT_KIND[extOf(e.name)];
      if (k) cands.push([e.handle, `${prefix}${e.name}`, k]);
    }
  };
  const projects = childNamed(top, 'Projects', 'directory');
  if (projects) {
    const level1 = await listDir(projects.handle);
    scanProjects(level1, `${projects.name}/`);
    for (const e of level1) {
      if (e.kind === 'directory' && !hidden(e.name)) scanProjects(await listDir(e.handle), `${projects.name}/${e.name}/`);
    }
  }
  const scenes = childNamed(top, 'Scenes', 'directory');
  if (scenes) {
    for (const e of await listDir(scenes.handle)) {
      if (e.kind === 'file' && !hidden(e.name) && extOf(e.name) === '.scn') cands.push([e.handle, `${scenes.name}/${e.name}`, 'scn']);
    }
  }
  for (const e of top) {
    if (e.kind === 'file' && !hidden(e.name) && extOf(e.name) === '.tpkg') cands.push([e.handle, e.name, 'tpkg']);
  }
  const items = (await Promise.all(cands.map(([h, p, k]) => statItem(h, p, k)))).filter(Boolean);
  for (const it of items) if (it.kind === 'prj' && companions.has(lower(it.path))) it.ember = true;
  items.sort((a, b) => b.mtime - a.mtime);
  return { items, ember: companions.size > 0 };
}

/** Splits a card-relative path into clean segments, or null for anything that could leave the card ('..', '.', empty, absolute, NUL). */
export function safeSegments(path) {
  const s = String(path || '').replace(/\\/g, '/');
  if (!s || s.startsWith('/') || s.includes('\0')) return null;
  const parts = s.split('/');
  if (parts.some((p) => !p || p === '.' || p === '..')) return null;
  return parts;
}

/** Walks `path` (card-relative) from `card`, case-insensitive. Returns { dir, file } handles (file null for a folder path), or null. */
export async function resolvePath(card, path, { kind = 'file' } = {}) {
  const parts = safeSegments(path);
  if (!parts) return null;
  // The exact name first (one call per segment); a miss falls back to a case-insensitive scan of that folder.
  const step = async (d, name, k) => {
    try {
      const h = k === 'file' ? await d.getFileHandle(name) : await d.getDirectoryHandle(name);
      if (h) return { handle: h };
    } catch { /* not found, or a case difference */ }
    return childNamed(await listDir(d), name, k);
  };
  let dir = card;
  for (let i = 0; i < parts.length - 1; i += 1) {
    const hit = await step(dir, parts[i], 'directory');
    if (!hit) return null;
    dir = hit.handle;
  }
  const last = await step(dir, parts[parts.length - 1], kind);
  if (!last) return null;
  return kind === 'file' ? { dir, file: last.handle } : { dir: last.handle, file: null };
}

/** Reads a card-relative file into a Uint8Array, or null. */
export async function readCardFile(card, path) {
  const hit = await resolvePath(card, path);
  if (!hit) return null;
  try { return new Uint8Array(await (await hit.file.getFile()).arrayBuffer()); } catch { return null; }
}

/** Sample ref -> card-relative path under Samples/ (`$Int0/%Smp/<rel>` and `$Ext0/%Smp/<rel>`, as the library route maps them), or null. */
export function usbSamplePath(ref) {
  const m = LIBRARY_SAMPLE_REF_RE.exec(String(ref || '').replace(/\\/g, '/'));
  if (!m) return null;
  const path = `Samples/${m[1]}`;
  return safeSegments(path) ? path : null;
}

/**
 * The next free "-vN" name for a save next to `fileName`: "song.prj" -> "song-v2.prj"; "song-v2.prj" -> "song-v3.prj". Any "-vN" the stem
 * already carries is dropped first, then the first N >= 2 whose name `taken` (lower-case names in the folder) does not hold wins.
 * @returns {string|null} null when 999 versions are taken
 */
export function nextVersionName(fileName, taken) {
  const name = String(fileName || 'PROJECT.prj').split('/').pop();
  const ext = extOf(name);
  const stem = (ext ? name.slice(0, -ext.length) : name).replace(/-v\d+$/i, '') || 'PROJECT';
  const has = (n) => (taken instanceof Set ? taken.has(lower(n)) : false);
  for (let n = 2; n < 1000; n += 1) {
    const candidate = `${stem}-v${n}${ext}`;
    if (!has(candidate)) return candidate;
  }
  return null;
}

/** USB root for the PROJECT list: { id: 'usb', label: 'USB', items } (items carry the same fields as library items). */
export function usbRoot(items) {
  return { id: USB_ROOT_ID, label: USB_LABEL, items: items || [] };
}

/** True when this browser can open a folder (File System Access API: Chrome / Edge on a computer). */
export function usbSupported(win = typeof window !== 'undefined' ? window : undefined) {
  return !!win && typeof win.showDirectoryPicker === 'function';
}

/** "/mnt/<device>/PIONEER DJ SAMPLER/Projects/x.prj" (the unit's own path) -> "Projects/x.prj" on the card, or null. */
export function cardPathOf(unitPath) {
  const m = /(?:^|\/)PIONEER DJ SAMPLER\/(.+)$/i.exec(String(unitPath || '').replace(/\\/g, '/'));
  return m && safeSegments(m[1]) ? m[1] : null;
}

/**
 * The project the unit opens on wake. The unit keeps its live state in System/data.rsm (a full project whose `projectFilePath` names the
 * file it came from, seen on the card backups): that file when it is on the stick, else the resume state itself (saved back to that name).
 * Without a data.rsm: the most recently modified .prj / .tpkg (then .scn); ties fall to the name, last first.
 * @param {(path:string)=>Promise<string|null>} readUnitPath projectFilePath of a card-relative .rsm, or null
 * @returns {Promise<object|null>} a list item (resume items carry { resume: true, savePath })
 */
export async function wakeProject(card, items, readUnitPath) {
  const rsm = await resolvePath(card, 'System/data.rsm');
  if (rsm) {
    const unitPath = await readUnitPath('System/data.rsm').catch(() => null);
    const rel = cardPathOf(unitPath);
    const hit = rel ? items.find((i) => lower(i.path) === lower(rel)) : null;
    if (hit) return hit;
    const name = (rel || 'Projects/RESUME.prj').split('/').pop();
    if (/\.prj$/i.test(name)) {
      let mtime = 0;
      try { mtime = (await rsm.file.getFile()).lastModified; } catch { /* no time */ }
      return { path: 'System/data.rsm', name, kind: 'prj', size: 0, mtime, resume: true, savePath: rel || 'Projects/RESUME.prj' };
    }
  }
  const rank = (i) => (i.kind === 'scn' ? 1 : 0);
  const sorted = [...items].sort((a, b) => rank(a) - rank(b) || (Number(b.mtime) || 0) - (Number(a.mtime) || 0) || String(b.name)
    .localeCompare(String(a.name)));
  return sorted[0] || null;
}
