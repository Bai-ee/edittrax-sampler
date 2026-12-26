// ZIP writers for SP-16 archives: a fresh archive from prepared members, and two in-place rewriters that copy every untouched member
// byte for byte (replace the `.prj` member; append members). Zip64 and encrypted archives are refused (UNSUPPORTED).

import { crc32, latin1 } from './sp16-bytes.js';
import { deflateRaw, inflateRaw } from './compress.js';
import { Sp16BpmEditError } from './sp16-edit-error.js';
import {
  CENTRAL_SIG, DESC_SIG, EOCD_SIG, LOCAL_SIG, centralEntry, findEocd,
} from './sp16-zip-read.js';

// Fixed, valid DOS date/time (Jan 1 1980, 00:00:00): a header needs some value and nothing downstream reads it.
const DOS_TIME = 0;
const DOS_DATE = 0x21;

/**
 * Builds a ZIP archive from prepared members `{ name: Uint8Array, payload: Uint8Array, method: 0 | 8, crc, usize }`, where `payload` is the
 * bytes as stored (raw deflate for method 8) and `crc` / `usize` describe the uncompressed data. Local headers first, then the central
 * directory, then the end record; no extra fields, no comments, flags 0.
 */
export function buildZip(prepped) {
  const offsets = [];
  let localSize = 0;
  prepped.forEach((p) => {
    offsets.push(localSize);
    localSize += 30 + p.name.length + p.payload.length;
  });
  let centralSize = 0;
  prepped.forEach((p) => { centralSize += 46 + p.name.length; });

  const out = new Uint8Array(localSize + centralSize + 22);
  const view = new DataView(out.buffer);
  let pos = 0;

  prepped.forEach((p) => {
    view.setUint32(pos, LOCAL_SIG, true); pos += 4;
    view.setUint16(pos, 20, true); pos += 2; // version needed
    view.setUint16(pos, 0, true); pos += 2; // flags
    view.setUint16(pos, p.method, true); pos += 2;
    view.setUint16(pos, DOS_TIME, true); pos += 2;
    view.setUint16(pos, DOS_DATE, true); pos += 2;
    view.setUint32(pos, p.crc, true); pos += 4;
    view.setUint32(pos, p.payload.length, true); pos += 4;
    view.setUint32(pos, p.usize, true); pos += 4;
    view.setUint16(pos, p.name.length, true); pos += 2;
    view.setUint16(pos, 0, true); pos += 2; // extra length
    out.set(p.name, pos); pos += p.name.length;
    out.set(p.payload, pos); pos += p.payload.length;
  });

  prepped.forEach((p, i) => {
    view.setUint32(pos, CENTRAL_SIG, true); pos += 4;
    view.setUint16(pos, 20, true); pos += 2; // version made by
    view.setUint16(pos, 20, true); pos += 2; // version needed
    view.setUint16(pos, 0, true); pos += 2; // flags
    view.setUint16(pos, p.method, true); pos += 2;
    view.setUint16(pos, DOS_TIME, true); pos += 2;
    view.setUint16(pos, DOS_DATE, true); pos += 2;
    view.setUint32(pos, p.crc, true); pos += 4;
    view.setUint32(pos, p.payload.length, true); pos += 4;
    view.setUint32(pos, p.usize, true); pos += 4;
    view.setUint16(pos, p.name.length, true); pos += 2;
    view.setUint16(pos, 0, true); pos += 2; // extra length
    view.setUint16(pos, 0, true); pos += 2; // comment length
    view.setUint16(pos, 0, true); pos += 2; // disk number
    view.setUint16(pos, 0, true); pos += 2; // internal attrs
    view.setUint32(pos, 0, true); pos += 4; // external attrs
    view.setUint32(pos, offsets[i], true); pos += 4;
    out.set(p.name, pos); pos += p.name.length;
  });

  view.setUint32(pos, EOCD_SIG, true); pos += 4;
  view.setUint16(pos, 0, true); pos += 2;
  view.setUint16(pos, 0, true); pos += 2;
  view.setUint16(pos, prepped.length, true); pos += 2;
  view.setUint16(pos, prepped.length, true); pos += 2;
  view.setUint32(pos, centralSize, true); pos += 4;
  view.setUint32(pos, localSize, true); pos += 4;
  view.setUint16(pos, 0, true); pos += 2;
  return out;
}

function findPrj(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const eocd = findEocd(bytes, view);
  if (eocd < 0) throw new Sp16BpmEditError('BAD_SOURCE', 'zip: end of central directory not found');
  const count = view.getUint16(eocd + 10, true);
  const cdSize = view.getUint32(eocd + 12, true);
  const cdStart = view.getUint32(eocd + 16, true);
  if (count === 0xffff || cdSize === 0xffffffff || cdStart === 0xffffffff) throw new Sp16BpmEditError('UNSUPPORTED', 'zip64 archives are not supported');
  const entries = [];
  let p = cdStart;
  for (let i = 0; i < count; i += 1) {
    if (p + 46 > bytes.length || view.getUint32(p, true) !== CENTRAL_SIG) throw new Sp16BpmEditError('BAD_SOURCE', `zip: bad central entry ${i}`);
    const entry = centralEntry(view, bytes, p);
    entries.push({
      at: p, name: latin1(entry.nameBytes), flags: entry.flags, method: entry.method, csize: entry.packedSize, usize: entry.size, local: entry.local,
    });
    p = entry.next;
  }
  const prj = entries.filter((e) => /\.prj$/i.test(e.name) && !e.name.endsWith('/'));
  if (!prj.length) throw new Sp16BpmEditError('BAD_SOURCE', 'no .prj member in the archive');
  return { view, eocd, cdStart, entries, prj: prj[0] };
}

/**
 * Rewrites a `.tpkg` with its `.prj` member replaced by `patch(blob, { memberNames })` (async, returns the new member bytes).
 * Every other member is copied verbatim. When `patch` returns bytes equal to the original member, the ORIGINAL archive is returned untouched.
 * @returns {Promise<Uint8Array>}
 */
export async function patchTpkgPrj(input, patch) {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  if (bytes.length < 22) throw new Sp16BpmEditError('BAD_SOURCE', 'not a zip');
  const { view, eocd, entries, prj } = findPrj(bytes);
  if (prj.flags & 1) throw new Sp16BpmEditError('UNSUPPORTED', 'encrypted members are not supported');
  if (![0, 8].includes(prj.method)) throw new Sp16BpmEditError('UNSUPPORTED', `.prj uses zip method ${prj.method}`);
  const lo = prj.local;
  if (lo + 30 > bytes.length || view.getUint32(lo, true) !== LOCAL_SIG) throw new Sp16BpmEditError('BAD_SOURCE', 'zip: .prj local header missing');
  const dataStart = lo + 30 + view.getUint16(lo + 26, true) + view.getUint16(lo + 28, true);
  const dataEnd = dataStart + prj.csize;
  if (dataEnd > bytes.length) throw new Sp16BpmEditError('BAD_SOURCE', 'zip: .prj data overruns the file');
  let oldEnd = dataEnd;
  let hasDesc = false;
  if (prj.flags & 8) { // sizes live in a data descriptor after the data (signature optional)
    hasDesc = true;
    oldEnd = dataEnd + (view.getUint32(dataEnd, true) === DESC_SIG ? 16 : 12);
  }
  const packed = bytes.subarray(dataStart, dataEnd);
  const blob = prj.method === 8 ? await inflateRaw(packed) : packed;
  const patched = await patch(blob, { memberNames: entries.map((e) => e.name) });
  if (patched.length === blob.length && patched.every((b, i) => b === blob[i])) return bytes; // nothing changed: the archive stays byte-identical
  const payload = prj.method === 8 ? await deflateRaw(patched) : patched;
  const crc = crc32(patched);

  const head = bytes.slice(lo, dataStart); // local header + name + extra, patched below
  const hv = new DataView(head.buffer);
  hv.setUint32(14, crc, true); hv.setUint32(18, payload.length, true); hv.setUint32(22, patched.length, true);
  let tailDesc = new Uint8Array(0);
  if (hasDesc) {
    const sig = view.getUint32(dataEnd, true) === DESC_SIG;
    tailDesc = new Uint8Array(sig ? 16 : 12);
    const dv = new DataView(tailDesc.buffer);
    let o = 0;
    if (sig) { dv.setUint32(0, DESC_SIG, true); o = 4; }
    dv.setUint32(o, crc, true); dv.setUint32(o + 4, payload.length, true); dv.setUint32(o + 8, patched.length, true);
  }
  const replaced = head.length + payload.length + tailDesc.length;
  const delta = replaced - (oldEnd - lo);

  const out = new Uint8Array(bytes.length + delta);
  out.set(bytes.subarray(0, lo), 0);
  let at = lo;
  out.set(head, at); at += head.length;
  out.set(payload, at); at += payload.length;
  out.set(tailDesc, at); at += tailDesc.length;
  out.set(bytes.subarray(oldEnd), at);
  // Everything after the member moved by `delta`: central entries pointing past it, and the central directory offset.
  const ov = new DataView(out.buffer);
  for (const e of entries) {
    const p = e.at + delta; // the whole central directory sits after every local entry
    if (e === prj) {
      ov.setUint32(p + 16, crc, true); ov.setUint32(p + 20, payload.length, true); ov.setUint32(p + 24, patched.length, true);
    } else if (e.local > lo) {
      ov.setUint32(p + 42, e.local + delta, true);
    }
  }
  ov.setUint32(eocd + delta + 16, view.getUint32(eocd + 16, true) + delta, true);
  return out;
}

/**
 * Adds members to a `.tpkg` without touching the existing ones: the new local entries go where the central directory was, then the old
 * central entries (byte for byte) plus one per new member, then the end record. `members` = [{ name, data, deflated? }] (`deflated` = raw
 * deflate of `data`, stored when absent). A name the archive already holds is refused (BAD_SOURCE), and so is a name outside printable
 * ASCII: the unit's own packages and the strict reader take plain ASCII names only, and masking a character to one byte would write a
 * different name than the pad points at (callers map names to ASCII first, as the virtual save does).
 * @returns {Uint8Array}
 */
export function appendTpkgMembers(input, members) {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  if (!members?.length) return bytes;
  const { view, eocd, cdStart, entries } = findPrj(bytes);
  const taken = new Set(entries.map((e) => e.name));
  const cdEnd = cdStart + view.getUint32(eocd + 12, true);
  const prepped = members.map((m) => {
    if (taken.has(m.name)) throw new Sp16BpmEditError('BAD_SOURCE', `zip: ${m.name} is already in the archive`);
    if (/[^\x20-\x7e]/.test(m.name)) throw new Sp16BpmEditError('BAD_SOURCE', `zip: member name ${JSON.stringify(m.name)} is not plain ASCII`);
    taken.add(m.name);
    const name = Uint8Array.from(m.name, (c) => c.charCodeAt(0));
    const payload = m.deflated instanceof Uint8Array ? m.deflated : m.data;
    return { name, payload, method: m.deflated ? 8 : 0, crc: crc32(m.data), usize: m.data.length };
  });
  let localSize = 0;
  let centralSize = 0;
  for (const p of prepped) { localSize += 30 + p.name.length + p.payload.length; centralSize += 46 + p.name.length; }
  const oldCentral = bytes.subarray(cdStart, cdEnd);
  const out = new Uint8Array(cdStart + localSize + oldCentral.length + centralSize + 22);
  const ov = new DataView(out.buffer);
  out.set(bytes.subarray(0, cdStart), 0);
  let at = cdStart;
  const head = (p) => { // the fields local and central headers share, from "version needed" on
    ov.setUint16(at, 20, true); ov.setUint16(at + 2, 0, true); ov.setUint16(at + 4, p.method, true);
    ov.setUint16(at + 6, DOS_TIME, true); ov.setUint16(at + 8, DOS_DATE, true);
    ov.setUint32(at + 10, p.crc, true); ov.setUint32(at + 14, p.payload.length, true); ov.setUint32(at + 18, p.usize, true);
    ov.setUint16(at + 22, p.name.length, true); ov.setUint16(at + 24, 0, true);
    at += 26;
  };
  for (const p of prepped) {
    p.local = at;
    ov.setUint32(at, LOCAL_SIG, true); at += 4;
    head(p);
    out.set(p.name, at); at += p.name.length;
    out.set(p.payload, at); at += p.payload.length;
  }
  const newCdStart = at;
  out.set(oldCentral, at); at += oldCentral.length;
  for (const p of prepped) {
    ov.setUint32(at, CENTRAL_SIG, true); ov.setUint16(at + 4, 20, true); at += 6; // version made by, then the shared fields
    head(p);
    ov.setUint16(at, 0, true); ov.setUint16(at + 2, 0, true); ov.setUint16(at + 4, 0, true); ov.setUint32(at + 6, 0, true); // comment, disk, attrs
    ov.setUint32(at + 10, p.local, true); at += 14;
    out.set(p.name, at); at += p.name.length;
  }
  const total = entries.length + prepped.length;
  if (total > 0xfffe || at > 0xfffffff0) throw new Sp16BpmEditError('UNSUPPORTED', 'zip: archive too large');
  ov.setUint32(at, EOCD_SIG, true); ov.setUint16(at + 4, 0, true); ov.setUint16(at + 6, 0, true);
  ov.setUint16(at + 8, total, true); ov.setUint16(at + 10, total, true);
  ov.setUint32(at + 12, at - newCdStart, true); ov.setUint32(at + 16, newCdStart, true); ov.setUint16(at + 20, 0, true);
  return out;
}
