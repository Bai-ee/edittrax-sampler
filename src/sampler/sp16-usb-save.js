// SP-16 virtual unit, SAVE TO USB: builds the edited project in the browser (the same isomorphic edit layer SAVE TO VIRTUAL uses on the
// server: editProjectPayload) and writes it to the stick as a NEW "<stem>-vN.prj", the way the unit saves: a project opened from a .tpkg or
// .scn is saved as a .prj too. Safety: never overwrites (each name is checked free right before it is created; the one exception is an
// EMPTY file at a sample path, which only an interrupted save leaves, and is refilled), never renames, writes only after the user pressed
// SAVE TO USB (the caller asks for write access then). Each write is read back and compared. The samples go first and the .prj last, and a
// save that fails removes again exactly the files and folders it created (the File System Access API has no portable rename, so there is no
// temp-name swap; each file's own write commits whole on close in Chrome / Edge). Nothing that was on the stick before is ever deleted.
//
// Samples, so the stick plays on its own (as the unit's own saves show on the card backups):
//   package samples ($Int0/%Tmp members of a .tpkg / .scn) -> Samples/<project stem>/<rate>-<bits>bit/<name>.wav (+ its .wav.dat member),
//                      the pad pointing at $Ext0/%Smp/<same path>. A different file already at that path is never replaced: the copy gets a
//                      content-hash name instead; an identical one is reused.
//   card samples ($Int0 / $Ext0 %Smp) the stick lacks (a sample loaded from the library, or a pad the library filled in) are copied to
//                      Samples/<same path> (only when absent); an $Int0 ref copied this way points at $Ext0 (the stick) afterwards.
import { editProjectPayload, cleanPatternOps } from './sp16-pattern-edit.js';
import { cleanEdits } from './sp16-bpm-edit.js';
import { parseSampleRef, resolveSamplePath, readSp16Members } from './sp16-project-reader.js';
import { wrapVltrgzip } from './sp16-scn-writer.js';
import { SCN_SPID_MEMBER, readUidSpidUrls, fillScnSampleRefs } from './sp16-scn-sources.js';
import { unwrapContainer } from './ember/prj/container.mjs';
import { platformInflate, platformDeflate } from './ember/compression.js';
import {
  listDir, nextVersionName, resolvePath, safeSegments, usbSamplePath,
} from './sp16-usb-layout.js';
import { SAMPLE_NS_EXTERNAL, SAMPLE_NS_INTERNAL, SP16_SAMPLE_RATE } from './sp16-format/constants.js';
import { isLibraryNamespace } from './sp16-format/names.js';
import { sameBytesOrMissing } from './sp16-bytes.js';
import { wavInfo } from './wav-info.js';

export class UsbSaveError extends Error {
  constructor(code, message) { super(message); this.code = code; }
}

export { wavInfo };

/** The unit's per-format sample folder: 44100 / 16 -> "44k1-16bit", 48000 / 24 -> "48k-24bit". */
export function rateFolder(info) {
  const rate = info?.rate || SP16_SAMPLE_RATE;
  const k = rate % 1000 === 0 ? `${rate / 1000}k` : `${Math.floor(rate / 1000)}k${String(rate % 1000).replace(/0+$/, '').slice(0, 1)}`;
  return `${k}-${info?.bits || 16}bit`;
}

/** A FAT-safe folder name for a project's samples: the source stem without any "-vN", never empty. */
export function sampleFolderFor(fileName) {
  const stem = String(fileName || '').split('/').pop().replace(/\.[^.]+$/, '').replace(/-v\d+$/i, '');
  return stem.replace(/[\\/:*?"<>|\x00-\x1f]+/g, '_').replace(/^[ .]+|[ .]+$/g, '').slice(0, 60) || 'PROJECT';
}

async function hash8(bytes) {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  return [...digest.subarray(0, 4)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
const kindOf = (name) => (/\.tpkg$/i.test(name) ? 'tpkg' : /\.scn$/i.test(name) ? 'scn' : /\.(prj|rsm)$/i.test(name) ? 'prj' : null);

/** The project blob (vltrgzip) and package members of a source file. A .scn's pad refs are filled from its uid.spid first. */
async function projectOf(kind, source) {
  if (kind === 'prj') return { blob: source, members: null };
  const all = await readSp16Members(source);
  const prj = all.find((m) => /\.prj$/i.test(m.name));
  if (!prj) throw new UsbSaveError('BAD_SOURCE', 'no project inside the package');
  const members = new Map(all.filter((m) => m !== prj && m.name !== SCN_SPID_MEMBER).map((m) => [m.name, m.data]));
  const spid = all.find((m) => m.name === SCN_SPID_MEMBER);
  if (!spid) return { blob: prj.data, members };
  const { payload } = await unwrapContainer(prj.data, { inflate: platformInflate });
  const filled = fillScnSampleRefs(payload, await readUidSpidUrls(spid.data), { memberNames: [...members.keys()] }).inflated;
  return { blob: await wrapVltrgzip(filled), members };
}

/**
 * Builds the bytes of the edited project as a .prj plus the sample copies the stick needs. Pure apart from the injected readers.
 * @param {object} a
 * @param {string} a.name source file name (decides how it is read: .prj / .rsm, .tpkg, .scn)
 * @param {Uint8Array} a.source source file bytes
 * @param {Array} a.ops the pattern edit list (sp16-pattern-edit.js)
 * @param {object} [a.tempo] tempo edits payload ({ projectBpm?, sceneBpm })
 * @param {{ exists:(path:string)=>Promise<boolean>, read:(path:string)=>Promise<Uint8Array|null> }} a.stick the card folder (card-relative paths)
 * @param {(ref:string)=>Promise<Uint8Array|null>} a.readSample library bytes of a card sample ref (the stick is checked first by the builder)
 * @param {string} [a.sampleFolder] Samples/<this> for package samples (default: from the source name)
 * @returns {Promise<{ bytes: Uint8Array, copies: Array<{path:string,bytes:Uint8Array}>, missing: string[], unverified: string[], fromPackage: number,
 * fromLibrary: number }>}
 */
export async function buildUsbSave({
  name, source, ops, tempo, stick, readSample, sampleFolder, onProgress = () => {},
}) {
  const kind = kindOf(name);
  if (!kind) throw new UsbSaveError('BAD_SOURCE', 'only a .prj, .tpkg or .scn can be saved');
  const cleanOps = cleanPatternOps(ops || []);
  const cleanTempo = tempo ? cleanEdits(tempo) : undefined;
  if (!cleanOps.length && !cleanTempo) throw new UsbSaveError('NO_CHANGES', 'no edits: nothing was saved');
  const io = { inflate: platformInflate, deflate: platformDeflate, tempo: cleanTempo };
  onProgress(0.1, 'SAVING 10%');
  const { blob, members } = await projectOf(kind, source);
  const first = await editProjectPayload(blob, cleanOps, io);
  if (!first.changed && kind === 'prj') throw new UsbSaveError('NO_CHANGES', 'the edits change nothing: nothing was saved');
  const folder = sampleFolder || sampleFolderFor(name);
  const refMap = new Map();
  const copies = new Map(); // path -> bytes
  const missing = [];
  let fromPackage = 0;
  let fromLibrary = 0;
  // an empty file is what an interrupted save leaves behind: it counts as missing, so this save refills it
  const present = async (path) => (typeof stick.size === 'function' ? (await stick.size(path)) > 0 : stick.exists(path));
  const free = async (path, data) => { // 'new' | 'same' | 'taken'
    if (copies.has(path)) return sameBytesOrMissing(copies.get(path), data) ? 'same' : 'taken';
    if (!(await present(path))) return 'new';
    return sameBytesOrMissing(await stick.read(path), data) ? 'same' : 'taken';
  };
  for (const ref of first.refs) {
    const sample = parseSampleRef(ref);
    if (!sample) continue;
    const hit = members ? resolveSamplePath(sample, { tpkgSamples: members }) : { where: 'library' };
    if (hit.where === 'package') {
      const data = members.get(hit.key);
      const info = wavInfo(data);
      const base = sample.relPath.split('/').pop(); // the decoded ref, not the member key (a zip reader shows non-ASCII names byte per char)
      const dir = `Samples/${folder}/${rateFolder(info)}`;
      let path = `${dir}/${base}`;
      let state = await free(path, data);
      if (state === 'taken') { path = `${dir}/${base.replace(/\.[^.]+$/, '')}-${await hash8(data)}.wav`; state = await free(path, data); }
      if (state === 'taken') { missing.push(ref); continue; }
      if (state === 'new') {
        copies.set(path, data);
        const dat = members.get(`${hit.key}.dat`);
        if (dat && !(await present(`${path}.dat`))) copies.set(`${path}.dat`, dat);
        fromPackage += 1;
      }
      refMap.set(ref, `${SAMPLE_NS_EXTERNAL}/${path.slice('Samples/'.length)}`);
      continue;
    }
    if (!isLibraryNamespace(sample.namespace)) { missing.push(ref); continue; }
    const path = usbSamplePath(ref);
    if (!path) { missing.push(ref); continue; }
    if (copies.has(path) || await present(path)) continue; // the stick holds it (as the unit expects): the ref stays as it is
    const data = await readSample(ref);
    if (!data) { missing.push(ref); continue; }
    copies.set(path, data);
    fromLibrary += 1;
    if (sample.namespace === SAMPLE_NS_INTERNAL) refMap.set(ref, `${SAMPLE_NS_EXTERNAL}/${sample.relPath}`);
  }
  const out = refMap.size || kind !== 'prj' ? await editProjectPayload(blob, cleanOps, { ...io, rewriteRefs: refMap }) : first;
  onProgress(0.4, 'SAVING 40%');
  return {
    bytes: out.bytes, copies: [...copies].map(([path, bytes]) => ({ path, bytes })), missing, unverified: first.unverified || [], fromPackage, fromLibrary,
  };
}

const isNotFound = (err) => err && (err.name === 'NotFoundError' || err.name === 'TypeMismatchError');

/** True when `dir` has an entry named `name` (exact, then case-insensitive: FAT sticks ignore case). */
async function entryExists(dir, name) {
  try { await dir.getFileHandle(name); return true; } catch (err) { if (!isNotFound(err)) return true; } // unknown errors count as taken
  try { await dir.getDirectoryHandle(name); return true; } catch { /* free */ }
  return (await listDir(dir)).some((e) => e.name.toLowerCase() === String(name).toLowerCase());
}

/** Writes `bytes` into the file handle and reads it back; a different read-back is a VERIFY error. */
async function writeAndVerify(fh, name, bytes) {
  const w = await fh.createWritable({ keepExistingData: false });
  try { await w.write(bytes); await w.close(); } catch (err) { try { await w.abort(); } catch { /* already closed */ } throw err; }
  const back = new Uint8Array(await (await fh.getFile()).arrayBuffer());
  if (back.length !== bytes.length || !back.every((b, i) => b === bytes[i])) throw new UsbSaveError('VERIFY', `${name} did not read back the same`);
}

/**
 * Writes `bytes` as a NEW file `name` in `dir`; refuses (EXISTS) when the name is taken. Reads it back and compares. `created` (optional)
 * collects the new file the moment it exists, so a failed save can remove it again.
 */
export async function writeNewFile(dir, name, bytes, created) {
  if (await entryExists(dir, name)) throw new UsbSaveError('EXISTS', `${name} already exists`);
  const fh = await dir.getFileHandle(name, { create: true });
  created?.push({ parent: dir, name, kind: 'file' });
  await writeAndVerify(fh, name, bytes);
  return fh;
}

/** True when a file handle holds no bytes. */
async function isEmptyFile(handle) {
  try { return (await handle.getFile()).size === 0; } catch { return false; }
}

/** Walks / creates the folders of a card-relative folder path (creating an existing folder returns it: nothing is replaced). */
async function ensureDirs(card, parts, created) {
  let dir = card;
  for (const p of parts) {
    const hit = (await listDir(dir)).find((e) => e.kind === 'directory' && e.name.toLowerCase() === p.toLowerCase());
    if (hit) { dir = hit.handle; continue; }
    const made = await dir.getDirectoryHandle(p, { create: true });
    created?.push({ parent: dir, name: p, kind: 'directory' });
    dir = made;
  }
  return dir;
}

/**
 * Undoes a failed save, newest first: removes the files and folders it created and empties a file it was refilling (it was empty before).
 * @returns {Promise<string[]>} names it could not undo (left on the stick; the next save repairs an empty sample and picks a new -vN)
 */
async function rollback(created) {
  const left = [];
  for (const c of [...created].reverse()) {
    try {
      if (c.kind === 'refill') {
        const w = await c.handle.createWritable({ keepExistingData: false });
        await w.write(new Uint8Array(0)); await w.close();
      } else if (typeof c.parent.removeEntry === 'function') await c.parent.removeEntry(c.name);
      else left.push(c.name);
    } catch { left.push(c.name); }
  }
  return left;
}

/**
 * Writes a built save to the stick: the sample copies first (each only when absent, or refilling an empty leftover), then the
 * "<stem>-vN.prj" in `dir` (card-relative folder, created when missing). A copy path that could leave the card is not written and is
 * listed in `skipped`. `verify(bytes, file)` (optional) runs after the last write, e.g. a parse of the saved project. Any failure, a
 * throwing `verify` included, removes what this save created and rethrows (err.leftovers = names it could not remove).
 * Returns { file, path, copied, skipped }.
 * @param {FileSystemDirectoryHandle} card the SP-16 folder on the stick
 * @param {{ dir: string, baseName: string }} target e.g. { dir: 'Projects', baseName: 'song.prj' }
 */
export async function writeUsbSave(card, { dir, baseName }, built, { onProgress = () => {}, verify } = {}) {
  const parts = dir ? safeSegments(dir) : [];
  if (!parts) throw new UsbSaveError('BAD_SOURCE', 'save folder is not on the stick');
  const created = [];
  try {
    const at = await ensureDirs(card, parts, created);
    const taken = new Set((await listDir(at)).map((e) => e.name.toLowerCase()));
    const file = nextVersionName(String(baseName || 'PROJECT.prj').replace(/\.[^.]+$/, '.prj'), taken);
    if (!file) throw new UsbSaveError('TOO_MANY_VERSIONS', 'too many versions of this file');
    onProgress(0.5, 'SAVING 50%');
    let copied = 0;
    const skipped = [];
    for (let i = 0; i < built.copies.length; i += 1) {
      const c = built.copies[i];
      const segs = safeSegments(c.path);
      if (!segs) { skipped.push(c.path); continue; }
      const d = await ensureDirs(card, segs.slice(0, -1), created);
      const name = segs[segs.length - 1];
      const there = (await listDir(d)).find((e) => e.name.toLowerCase() === name.toLowerCase());
      if (!there) {
        await writeNewFile(d, name, c.bytes, created);
        copied += 1;
      } else if (there.kind === 'file' && await isEmptyFile(there.handle)) { // never replace a file that is there, unless an interrupted save left it empty
        created.push({ parent: d, name: there.name, kind: 'refill', handle: there.handle });
        await writeAndVerify(there.handle, name, c.bytes);
        copied += 1;
      }
      const f = 0.5 + (0.35 * (i + 1)) / built.copies.length;
      onProgress(f, `SAVING ${Math.round(f * 100)}%`);
    }
    onProgress(0.9, 'SAVING 90%');
    await writeNewFile(at, file, built.bytes, created);
    if (verify) await verify(built.bytes, file);
    return { file, path: [...parts, file].join('/'), copied, skipped };
  } catch (err) {
    const leftovers = await rollback(created);
    if (err && typeof err === 'object') err.leftovers = leftovers;
    throw err;
  }
}

/** Stick reader for buildUsbSave over a card folder handle. */
export function stickReader(card) {
  return {
    exists: async (path) => !!(safeSegments(path) && await resolvePath(card, path)),
    size: async (path) => {
      const hit = safeSegments(path) ? await resolvePath(card, path) : null;
      try { return hit ? (await hit.file.getFile()).size : null; } catch { return null; }
    },
    read: async (path) => {
      const hit = safeSegments(path) ? await resolvePath(card, path) : null;
      return hit ? new Uint8Array(await (await hit.file.getFile()).arrayBuffer()) : null;
    },
  };
}

/** The LCD line after a USB save. */
export function usbSavedText(file, {
  missing = [], unverified = [], copied = 0, skipped = [],
} = {}) {
  const extra = [];
  if (copied) extra.push(`${copied} FILE${copied === 1 ? '' : 'S'} COPIED TO SAMPLES`);
  if (missing.length) extra.push(`${missing.length} SAMPLE${missing.length === 1 ? '' : 'S'} MISSING`);
  if (skipped.length) extra.push(`${skipped.length} SAMPLE${skipped.length === 1 ? '' : 'S'} NOT COPIED: UNSAFE PATH`);
  const flags = unverified.map((u) => String(u).replace(/-/g, ' ').toUpperCase());
  return `SAVED USB/${file}${extra.length ? ` (${extra.join(', ')})` : ''}${flags.length ? ` UNVERIFIED: ${flags.join(', ')}` : ''}`;
}

const ERROR_TEXT = {
  NO_CHANGES: 'NOTHING TO SAVE',
  EXISTS: 'NAME TAKEN: TRY AGAIN',
  VERIFY: 'SAVE DID NOT VERIFY: CHECK THE USB',
  SOURCE_GONE: 'SOURCE NOT ON THE USB',
  TOO_MANY_VERSIONS: 'TOO MANY VERSIONS',
  BAD_SOURCE: 'CANNOT SAVE THIS FILE',
};
/** Short LCD text for a failed save. */
export function usbSaveErrorText(err) {
  const left = err?.leftovers?.length ? ` (${err.leftovers.length} LEFT ON USB)` : '';
  return `${baseErrorText(err)}${left}`;
}
function baseErrorText(err) {
  if (err?.code && ERROR_TEXT[err.code]) return ERROR_TEXT[err.code];
  if (err?.name === 'NotAllowedError' || err?.name === 'SecurityError') return 'USB WRITE NOT ALLOWED';
  if (err?.code === 'FX_REFUSED' || err?.code === 'TRACK_REFUSED') return `EDIT REFUSED: ${String(err.message || '').toUpperCase().slice(0, 60)}`;
  return `USB SAVE FAILED: ${String(err?.message || err || '').toUpperCase().slice(0, 50)}`;
}
