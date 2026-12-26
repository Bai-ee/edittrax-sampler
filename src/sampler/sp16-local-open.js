// SP-16 virtual unit, OPEN FILE / OPEN FOLDER: a project and its samples read from the user's own computer, in the browser only.
// Nothing is uploaded and no server route is called. A .tpkg (or a .scn with its samples) carries everything; a loose .prj points at
// samples by library ref ($Int0/%Smp/<rel>, $Ext0/%Smp/<rel>), resolved from a folder the user picks the same way USB mode reads a stick.
// Pure helpers: the folder may be a browser directory handle (showDirectoryPicker) or the FileList of an <input webkitdirectory>,
// wrapped by fileListDirectory() into the same few handle methods, so sp16-usb-layout.js reads both and node tests run on plain fakes.
import { findCard, listCard, listDir, nextVersionName, readCardFile, resolvePath, usbSamplePath } from './sp16-usb-layout';
import { UsbSaveError, buildUsbSave } from './sp16-usb-save';
import { cleanEdits } from './sp16-bpm-edit.js';
import { cleanPatternOps, editProjectPayload } from './sp16-pattern-edit.js';
import { parseSampleRef, resolveSamplePath } from './sp16-project-reader.js';
import { patchTpkgPrj } from './sp16-zip-write.js';
import { platformDeflate, platformInflate } from './ember/compression.js';
import { sampleSourceFor } from './sp16-preview-samples';

export const LOCAL_ROOT_ID = 'local';
const KINDS = ['tpkg', 'prj', 'scn']; // what readSp16File reads (its detectKind)
/** The file input's accept list. */
export const LOCAL_FILE_ACCEPT = KINDS.map((k) => `.${k}`).join(',');

const lower = (s) => String(s || '').toLowerCase();
const baseOf = (p) => String(p || '').split('/').pop();

/** 'tpkg' | 'prj' | 'scn' for a file name the reader opens, else null. */
export function localFileKind(name) {
  const ext = /\.([^./\\]+)$/.exec(String(name || ''))?.[1]?.toLowerCase();
  return KINDS.includes(ext) ? ext : null;
}

/** Distinct library refs of a parsed project that its own package does not carry (they need a folder). */
export function libraryRefsOf(parsed) {
  const refs = new Set();
  for (const sc of parsed?.scenes || []) {
    if (sc.empty) continue;
    for (const pad of sc.tracks || []) {
      const src = pad?.sample ? sampleSourceFor(pad, parsed.samples, parsed.members) : null;
      if (src?.kind === 'lib') refs.add(src.ref);
    }
  }
  return [...refs];
}

/**
 * A directory handle over the files of an <input webkitdirectory> (each File carries `webkitRelativePath` "<picked>/<sub>/<name>"; the
 * picked folder's own name is dropped). Files without a relative path (browsers that let the user pick loose files instead) sit at the top.
 * Read-only, like the browser's own. `filesNamed(name)` finds files by name anywhere (for samples picked as loose files).
 */
export function fileListDirectory(files) {
  const mkDir = (name) => ({ name, dirs: new Map(), files: new Map() });
  const top = mkDir('');
  const all = [];
  for (const f of Array.from(files || [])) {
    const parts = String(f.webkitRelativePath || f.name || '').split('/').filter(Boolean);
    if (!parts.length) continue;
    if (parts.length > 1 && !top.name) top.name = parts[0];
    const inner = parts.length > 1 ? parts.slice(1) : parts;
    let d = top;
    for (const seg of inner.slice(0, -1)) {
      if (!d.dirs.has(seg)) d.dirs.set(seg, mkDir(seg));
      d = d.dirs.get(seg);
    }
    d.files.set(inner[inner.length - 1], f);
    all.push([lower(inner[inner.length - 1]), f]);
  }
  const notFound = (name) => Object.assign(new Error(`${name} not found`), { name: 'NotFoundError' });
  const wrapFile = (name, file) => ({ kind: 'file', name, getFile: async () => file });
  const wrapDir = (d) => ({
    kind: 'directory',
    name: d.name,
    async* entries() {
      for (const [n, sub] of d.dirs) yield [n, wrapDir(sub)];
      for (const [n, file] of d.files) yield [n, wrapFile(n, file)];
    },
    async getDirectoryHandle(n) { if (!d.dirs.has(n)) throw notFound(n); return wrapDir(d.dirs.get(n)); },
    async getFileHandle(n) { if (!d.files.has(n)) throw notFound(n); return wrapFile(n, d.files.get(n)); },
  });
  const handle = wrapDir(top);
  let byName = null; // built on the first lookup
  handle.filesNamed = (n) => {
    if (!byName) {
      byName = new Map();
      for (const [k, f] of all) { if (!byName.has(k)) byName.set(k, []); byName.get(k).push(f); }
    }
    return byName.get(lower(n)) || [];
  };
  return handle;
}

/** The SP-16 card folder inside a picked folder (the stick, a folder above it, the card folder itself), else the folder itself. */
export async function folderCard(root) {
  return (await findCard(root).catch(() => null))?.card || root;
}

const NAME_WALK_DEPTH = 4; // how deep a picked folder handle is walked for loose sample names
const NAME_WALK_MAX = 5000; // files indexed at most

/** Files by lower-case name anywhere in a directory handle (a loose .prj + wavs picked with the folder picker), walked once. */
async function handleNameIndex(root) {
  const byName = new Map();
  let seen = 0;
  const walk = async (dir, depth) => {
    for (const e of await listDir(dir)) {
      if (seen >= NAME_WALK_MAX || e.name.startsWith('.')) continue;
      if (e.kind === 'directory') { if (depth < NAME_WALK_DEPTH) await walk(e.handle, depth + 1); continue; }
      seen += 1;
      const k = lower(e.name);
      if (!byName.has(k)) byName.set(k, []);
      byName.get(k).push({ arrayBuffer: async () => (await e.handle.getFile()).arrayBuffer() });
    }
  };
  await walk(root, 0);
  return byName;
}

/**
 * Sample reader over a picked folder: { readSample(ref), hasSample(ref), readPath(path), hasPath(path) }; paths are card-relative
 * ("Samples/<rel>", as SAVE TO USB writes them). `card` = folderCard(root). The folder may hold the SP-16 layout (Samples/ inside its card)
 * or be the Samples folder itself; a file name found once anywhere in the folder also matches (loose samples beside a .prj). Never guesses
 * between two files of the same name. has* only walk the folder; nothing is read.
 */
export function folderSampleReader(root, card) {
  const isSamples = lower(root?.name) === 'samples';
  let index = null; // the handle name index, built on the first name lookup
  const named = async (base) => {
    if (typeof root?.filesNamed === 'function') return root.filesNamed(base);
    if (!index) index = handleNameIndex(root).catch(() => new Map());
    return (await index).get(lower(base)) || [];
  };
  const locate = async (p) => { // the folder + path to try first, and the unique-name fallback, or null
    if (!p || !/^Samples\//.test(p)) return null;
    const hits = await named(baseOf(p));
    return { dir: isSamples ? root : card, path: isSamples ? p.slice('Samples/'.length) : p, named: hits.length === 1 ? hits[0] : null };
  };
  const readPath = async (p) => {
    const at = await locate(p);
    if (!at) return null;
    const hit = await readCardFile(at.dir, at.path);
    if (hit || !at.named) return hit;
    try { return new Uint8Array(await at.named.arrayBuffer()); } catch { return null; }
  };
  const hasPath = async (p) => {
    const at = await locate(p);
    return !!at && (!!at.named || !!(await resolvePath(at.dir, at.path)));
  };
  return {
    readPath,
    hasPath,
    readSample: (ref) => readPath(usbSamplePath(ref)),
    hasSample: (ref) => hasPath(usbSamplePath(ref)),
  };
}

/**
 * The project a picked folder opens: the SP-16 layout's list (Projects, Scenes, top-level .tpkg) as USB mode scans it, else the project
 * files at the folder's top level. Newest first; .scn last. `card` = folderCard(root). Resolves { name, bytes } or null.
 */
export async function folderProject(root, card) {
  let items = (await listCard(card)).items;
  if (!items.length) {
    const tops = (await listDir(root)).filter((e) => e.kind === 'file' && !e.name.startsWith('.') && localFileKind(e.name));
    items = (await Promise.all(tops.map(async (e) => {
      try { return { path: e.name, name: e.name, kind: localFileKind(e.name), mtime: (await e.handle.getFile()).lastModified }; } catch { return null; }
    }))).filter(Boolean);
  }
  const rank = (i) => (i.kind === 'scn' ? 1 : 0);
  const pick = [...items].sort((a, b) => rank(a) - rank(b) || (Number(b.mtime) || 0) - (Number(a.mtime) || 0)
    || String(b.name).localeCompare(String(a.name)))[0];
  if (!pick) return null;
  const bytes = await readCardFile(card, pick.path);
  return bytes ? { name: pick.name, bytes } : null;
}

const isPackage = (name) => ['tpkg', 'scn'].includes(localFileKind(name));

/**
 * SAVE TO FILE's download name: "<stem>-vN.prj" for a .prj, "<stem>-vN.tpkg" / ".scn" for a package (it keeps its samples inside), never
 * the opened file's name nor a name in `taken` (lower case, saved this session).
 */
export function localSaveName(openedName, taken = new Set()) {
  const opened = baseOf(openedName);
  const out = `${opened.replace(/\.[^.]+$/, '') || 'PROJECT'}.${isPackage(opened) ? localFileKind(opened) : 'prj'}`;
  return nextVersionName(out, new Set([...taken, lower(opened), lower(out)]));
}

const NO_STICK = { exists: async () => false, size: async () => 0, read: async () => null };

/** The picked folder as the stick buildUsbSave checks first (card-relative paths); no folder: an empty stick. */
export function readerStick(reader) {
  if (typeof reader?.hasPath !== 'function') return NO_STICK;
  return { exists: (p) => reader.hasPath(p), size: async (p) => ((await reader.hasPath(p)) ? 1 : 0), read: (p) => reader.readPath(p) };
}

/**
 * A package's edit: the .prj member replaced in place and every other member (its samples) copied byte for byte, the way SAVE TO VIRTUAL
 * edits a .tpkg (patchTpkgPrj). Refs the package does not carry stay as they are; those the folder does not hold are `missing`.
 */
async function buildPackageSave({ source, ops, tempo, reader }) {
  const cleanOps = cleanPatternOps(ops || []);
  const cleanTempo = tempo ? cleanEdits(tempo) : undefined;
  if (!cleanOps.length && !cleanTempo) throw new UsbSaveError('NO_CHANGES', 'no edits: nothing was saved');
  let refs = [];
  let memberNames = [];
  let unverified = [];
  const bytes = await patchTpkgPrj(source, async (blob, ctx) => {
    memberNames = ctx.memberNames;
    const r = await editProjectPayload(blob, cleanOps, { inflate: platformInflate, deflate: platformDeflate, tempo: cleanTempo });
    refs = r.refs || [];
    unverified = r.unverified || [];
    return r.bytes;
  });
  const members = new Set(memberNames);
  const missing = [];
  for (const ref of refs) {
    const sample = parseSampleRef(ref);
    if (!sample || resolveSamplePath(sample, { tpkgMembers: members }).where === 'pkgmember') continue;
    if (!(await reader?.hasSample(ref).catch(() => false))) missing.push(ref);
  }
  return { bytes, copies: [], missing, unverified };
}

/**
 * SAVE TO FILE's bytes, built in the browser. A .tpkg / .scn: the package with its .prj edited (buildPackageSave). A .prj: the SAVE TO USB
 * writer (buildUsbSave) with the picked folder as the stick, so the refs are the ones a USB save writes and samples the folder holds keep
 * theirs. Only `bytes` is downloaded; `copies` (samples a stick would get) stay out of the file.
 */
export function buildLocalSave({ name, source, ops, tempo, reader }) {
  if (isPackage(name)) return buildPackageSave({ source, ops, tempo, reader });
  return buildUsbSave({
    name, source, ops, tempo, stick: readerStick(reader), readSample: async (ref) => (await reader?.readSample(ref)) || null,
  });
}

/** The LCD line after SAVE TO FILE. */
export function localSavedText(file, { missing = [], copies = [] } = {}) {
  const extra = [];
  if (copies.length) extra.push(`${copies.length} SAMPLE${copies.length === 1 ? '' : 'S'} NOT IN THE FILE: KEEP THE ORIGINAL`);
  if (missing.length) extra.push(`${missing.length} SAMPLE${missing.length === 1 ? '' : 'S'} MISSING`);
  return `SAVED ${file}${extra.length ? ` (${extra.join(', ')})` : ''}`;
}

/** Short LCD text for a failed SAVE TO FILE (never a USB word: there is no stick). */
export function localSaveErrorText(err) {
  return err?.code === 'NO_CHANGES' ? 'NOTHING TO SAVE' : 'FILE SAVE FAILED';
}
