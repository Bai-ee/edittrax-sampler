// ZIP readers for SP-16 `.tpkg` and `.scn` archives. All of them walk the central directory; they differ in policy. sp16-zip-policy.test.js pins
// the verifier's twin of the strict reader; sp16-zip-modules.test.js pins that this strict reader equals it:
//   readSp16Zip(bytes, errors)    strict: needs the end record at the very end, refuses data descriptors, encryption and non-ASCII names,
//                                  checks CRC, sizes, duplicates, local/central agreement. Policy problems go to `errors`; names decode as true latin-1.
//   readZipTolerant(bytes, warns)  device archives (data descriptors): sizes from the central directory, no CRC check, no policy. Names decode with
//                                  TextDecoder('latin1'), which is windows-1252 (bytes 0x80-0x9f differ from the other two).
//   listZipMembers(bytes, fail)    lazy members `{ name, get() }` for scene transplant: skips folder entries, refuses unknown methods, reports through `fail`.
// `readZipMembers(bytes, { strict })` picks the first two.

import { crc32, latin1 } from './sp16-bytes.js';
import { inflateRaw } from './compress.js';

export const LOCAL_SIG = 0x04034b50;
export const CENTRAL_SIG = 0x02014b50;
export const EOCD_SIG = 0x06054b50;
export const DESC_SIG = 0x08074b50;

/** The end record is 22 bytes plus a comment of at most 65535 bytes. */
const EOCD_SEARCH_BYTES = 65557;

const WIN1252 = new TextDecoder('latin1');
const viewOf = (bytes) => new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

/**
 * Offset of the end-of-central-directory record, or -1. Searches back from the end, at most `maxBack` bytes (`Infinity` = whole file).
 * `exactEnd` accepts only a record whose comment runs to the last byte of the file.
 */
export function findEocd(bytes, view, { maxBack = EOCD_SEARCH_BYTES, exactEnd = false } = {}) {
  for (let p = bytes.length - 22; p >= Math.max(0, bytes.length - maxBack); p -= 1) {
    if (view.getUint32(p, true) === EOCD_SIG && (!exactEnd || p + 22 + view.getUint16(p + 20, true) === bytes.length)) return p;
  }
  return -1;
}

/** The fields of the central-directory entry at `p`; `next` is where the following entry starts. */
export function centralEntry(view, bytes, p) {
  const nameLen = view.getUint16(p + 28, true);
  return {
    flags: view.getUint16(p + 8, true),
    method: view.getUint16(p + 10, true),
    crc: view.getUint32(p + 16, true),
    packedSize: view.getUint32(p + 20, true),
    size: view.getUint32(p + 24, true),
    local: view.getUint32(p + 42, true),
    nameBytes: bytes.subarray(p + 46, p + 46 + nameLen),
    next: p + 46 + nameLen + view.getUint16(p + 30, true) + view.getUint16(p + 32, true),
  };
}

/** Where a member's data starts, from its local header at `local`. */
export const localDataStart = (view, local) => local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true);

/** Strict reader (see the header). Returns `{ name, method, data, flags, packed }[]`; problems are pushed to `errors`. */
export async function readSp16Zip(bytes, errors) {
  const view = viewOf(bytes);
  const eocd = findEocd(bytes, view, { exactEnd: true });
  if (eocd < 0) { errors.push('ZIP: end-of-central-directory not found'); return []; }
  if (view.getUint16(eocd + 4, true) || view.getUint16(eocd + 6, true)) errors.push('ZIP: multi-disk archive');
  const count = view.getUint16(eocd + 10, true);
  if (view.getUint16(eocd + 8, true) !== count) errors.push('ZIP: entry counts disagree');
  let p = view.getUint32(eocd + 16, true);
  const dirEnd = p + view.getUint32(eocd + 12, true);
  if (dirEnd !== eocd) errors.push('ZIP: central directory does not end at EOCD');
  const members = [];
  const seen = new Set();
  for (let i = 0; i < count; i += 1) {
    if (p + 46 > bytes.length || view.getUint32(p, true) !== CENTRAL_SIG) { errors.push(`ZIP: bad central entry ${i}`); break; }
    const entry = centralEntry(view, bytes, p);
    const { flags, method, crc, packedSize, size, local } = entry;
    const name = latin1(entry.nameBytes);
    p = entry.next;
    if (seen.has(name)) errors.push(`ZIP: duplicate member "${name}"`);
    seen.add(name);
    if (/[^\x20-\x7e]/.test(name)) errors.push(`ZIP: member name ${JSON.stringify(name)} is not plain ASCII`);
    if (flags & 8) { errors.push(`ZIP: "${name}" uses a data descriptor (flag bit 3), which is not supported`); continue; }
    if (flags & 1) { errors.push(`ZIP: "${name}" is encrypted`); continue; }
    if (![0, 8].includes(method)) { errors.push(`ZIP: "${name}" uses unsupported method ${method}`); continue; }
    if (local + 30 > bytes.length || view.getUint32(local, true) !== LOCAL_SIG) { errors.push(`ZIP: "${name}" local header missing`); continue; }
    const localName = latin1(bytes.subarray(local + 30, local + 30 + view.getUint16(local + 26, true)));
    if (localName !== name) errors.push(`ZIP: "${name}" local/central names differ`);
    if (view.getUint32(local + 14, true) !== crc) errors.push(`ZIP: "${name}" local/central CRC differ`);
    const start = localDataStart(view, local);
    if (start + packedSize > dirEnd) { errors.push(`ZIP: "${name}" data overruns the archive`); continue; }
    let data;
    try {
      const packed = bytes.subarray(start, start + packedSize);
      data = method === 8 ? await inflateRaw(packed) : packed;
    } catch (error) { errors.push(`ZIP: "${name}" will not inflate (${error.message})`); continue; }
    if (data.length !== size) errors.push(`ZIP: "${name}" size ${data.length} != recorded ${size}`);
    if (crc32(data) !== crc) errors.push(`ZIP: "${name}" CRC mismatch`);
    members.push({ name, method, data, flags, packed: bytes.subarray(start, start + packedSize) });
  }
  if (p !== dirEnd) errors.push('ZIP: central directory not fully consumed');
  return members;
}

/** Tolerant reader (see the header). Returns `{ name, data }[]`; problems are pushed to `warnings`. */
export async function readZipTolerant(bytes, warnings) {
  const view = viewOf(bytes);
  const eocd = findEocd(bytes, view);
  if (eocd < 0) { warnings.push('ZIP: end-of-central-directory not found'); return []; }
  const count = view.getUint16(eocd + 10, true);
  let p = view.getUint32(eocd + 16, true);
  const members = [];
  for (let i = 0; i < count; i += 1) {
    if (p + 46 > bytes.length || view.getUint32(p, true) !== CENTRAL_SIG) { warnings.push(`ZIP: bad central entry ${i}`); break; }
    const entry = centralEntry(view, bytes, p);
    const { method, packedSize, local } = entry;
    const name = WIN1252.decode(entry.nameBytes);
    p = entry.next;
    if (local + 30 > bytes.length || view.getUint32(local, true) !== LOCAL_SIG) { warnings.push(`ZIP: "${name}" local header missing`); continue; }
    const start = localDataStart(view, local);
    const packed = bytes.subarray(start, start + packedSize);
    try {
      let data = packed;
      if (method === 8) data = await inflateRaw(packed);
      else if (method !== 0) throw new Error(`unsupported method ${method}`);
      members.push({ name, data });
    } catch (error) { warnings.push(`ZIP: "${name}" will not inflate (${error.message})`); }
  }
  return members;
}

/**
 * Lazy reader for scene transplant: `{ name, get() }[]` without folder entries; `get()` resolves to the member's bytes. No CRC, encryption or
 * descriptor checks. Bad structure is reported by calling `fail(message)`, which must throw.
 */
export function listZipMembers(bytes, fail = (message) => { throw new Error(message); }) {
  const view = viewOf(bytes);
  const eocd = findEocd(bytes, view);
  if (eocd < 0) fail('ZIP: end-of-central-directory not found');
  const count = view.getUint16(eocd + 10, true);
  let p = view.getUint32(eocd + 16, true);
  const members = [];
  for (let i = 0; i < count; i += 1) {
    if (p + 46 > bytes.length || view.getUint32(p, true) !== CENTRAL_SIG) fail(`ZIP: bad central entry ${i}`);
    const entry = centralEntry(view, bytes, p);
    const { method, packedSize, local } = entry;
    const name = latin1(entry.nameBytes);
    p = entry.next;
    if (name.endsWith('/')) continue;
    if (local + 30 > bytes.length || view.getUint32(local, true) !== LOCAL_SIG) fail(`ZIP: "${name}" local header missing`);
    const start = localDataStart(view, local);
    const packed = bytes.subarray(start, start + packedSize);
    if (![0, 8].includes(method)) fail(`ZIP: "${name}" uses unsupported method ${method}`);
    members.push({ name, get: () => (method === 8 ? inflateRaw(packed) : Promise.resolve(packed)) });
  }
  return members;
}

/** `strict` (default): `readSp16Zip`, problems in `errors`. Otherwise `readZipTolerant`, problems in `errors` as warnings. */
export function readZipMembers(bytes, { strict = true, errors = [] } = {}) {
  return strict ? readSp16Zip(bytes, errors) : readZipTolerant(bytes, errors);
}
