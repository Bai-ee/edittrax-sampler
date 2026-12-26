// SP-16 TLV documents: field encoders, the parser and the splice helper.
// A node is `key\0` + a leaf list + a container list (grammar in sp16-scn-writer.js). Every leaf and node reports the byte range it occupies,
// so a patch is an exact splice and every untouched byte survives verbatim.

import { asciiLatin1 as ascii, concat } from './sp16-bytes.js';
import { MARKER } from './sp16-format/enums.js';

const { INT: TYPE_INT, TRUE: TYPE_TRUE, FALSE: TYPE_FALSE, DOUBLE: TYPE_DOUBLE, STRING: TYPE_STRING } = MARKER;

/** `key\0` as bytes. */
export function keyBytes(key) {
  return concat([ascii(key), new Uint8Array([0x00])]);
}

// ── Leaf field encoders ──────────────────────────────────────────────────
// Each returns the bytes from the field MARKER through the payload — exactly
// the range `parseTlv` reports as `[fieldStart, end)`, so an encoded field can
// be spliced straight over the one it replaces.

/** `01 05 01 <int32le>` */
export function encodeIntField(value) {
  const out = new Uint8Array(7);
  out[0] = 0x01; out[1] = 0x05; out[2] = TYPE_INT;
  new DataView(out.buffer).setInt32(3, Number.isFinite(value) ? Math.trunc(value) : 0, true);
  return out;
}

/** `01 09 04 <f64le>` */
export function encodeDoubleField(value) {
  const out = new Uint8Array(11);
  out[0] = 0x01; out[1] = 0x09; out[2] = TYPE_DOUBLE;
  new DataView(out.buffer).setFloat64(3, Number.isFinite(value) ? value : 0, true);
  return out;
}

/** `01 01 02|03` — the type byte itself carries the value. */
export function encodeBoolField(enabled) {
  return new Uint8Array([0x01, 0x01, enabled ? TYPE_TRUE : TYPE_FALSE]);
}

/** `01 <len> 05 <ascii> 00`, len = type byte + string + NUL. */
export function encodeStringField(value) {
  const body = ascii(String(value ?? ''));
  const len = body.length + 2; // type byte + trailing NUL
  if (len > 0xff) throw new Error(`string too long for an SP-16 field (${body.length} chars)`);
  return concat([new Uint8Array([0x01, len, TYPE_STRING]), body, new Uint8Array([0x00])]);
}

// ── Parser ───────────────────────────────────────────────────────────────

function readKey(bytes, p) {
  let end = p;
  while (end < bytes.length && bytes[end] !== 0x00) end += 1;
  if (end >= bytes.length) throw new Error(`unterminated key at ${p}`);
  let key = '';
  for (let i = p; i < end; i += 1) key += String.fromCharCode(bytes[i]);
  return { key, next: end + 1 };
}

function readListCount(bytes, p) {
  if (bytes[p] === 0x00) return { count: 0, next: p + 1 };
  if (bytes[p] === 0x01) return { count: bytes[p + 1], next: p + 2 };
  throw new Error(`unexpected list marker 0x${(bytes[p] ?? 0).toString(16)} at ${p}`);
}

function readLeaf(bytes, view, keyStart, key, fieldStart) {
  const marker = bytes[fieldStart];
  let type;
  let valueStart;
  let end;
  if (marker === 0x00) {
    // Null field — the key is present with no value at all (seen on the
    // factory projects' arrangement `topValue`/`bottomValue`). One byte total.
    return { key, kind: 'leaf', keyStart, fieldStart, valueStart: fieldStart + 1, end: fieldStart + 1, marker, type: null, value: null };
  }
  if (marker === 0x01) {
    type = bytes[fieldStart + 2];
    valueStart = fieldStart + 3;
    end = fieldStart + 2 + bytes[fieldStart + 1];
  } else if (marker === 0x02) {
    // Like the short form, len16 counts TYPE+PAYLOAD. The marker and
    // two-byte length prefix are excluded; omitting them truncates zlib.
    type = bytes[fieldStart + 3];
    valueStart = fieldStart + 4;
    end = fieldStart + 3 + view.getUint16(fieldStart + 1, true);
  } else {
    throw new Error(`unexpected field marker 0x${(marker ?? 0).toString(16)} for "${key}" at ${fieldStart}`);
  }
  if (end > bytes.length || end <= fieldStart) throw new Error(`field "${key}" overruns the buffer at ${fieldStart}`);

  let value = null;
  if (type === TYPE_INT) value = view.getInt32(valueStart, true);
  else if (type === TYPE_TRUE) value = true;
  else if (type === TYPE_FALSE) value = false;
  else if (type === TYPE_DOUBLE) value = view.getFloat64(valueStart, true);
  else if (type === TYPE_STRING) {
    let s = '';
    for (let i = valueStart; i < end - 1; i += 1) s += String.fromCharCode(bytes[i]);
    value = s;
  }
  return { key, kind: 'leaf', keyStart, fieldStart, valueStart, end, marker, type, value };
}

function parseContainer(bytes, view, p) {
  const { key, next } = readKey(bytes, p);
  const node = {
    key, kind: 'node', keyStart: p, end: 0, leaves: [], containers: [], leafByKey: new Map(), containerByKey: new Map(),
  };
  let pos = next;
  // Offsets of the two list-count bytes, so tooling that adds or removes a
  // block can fix the count without re-deriving where it sits. `null` when the
  // list is the empty `0x00` form (no count byte exists to patch).
  node.leafCountAt = bytes[pos] === 0x01 ? pos + 1 : null;
  const leafList = readListCount(bytes, pos);
  pos = leafList.next;
  for (let i = 0; i < leafList.count; i += 1) {
    const k = readKey(bytes, pos);
    const leaf = readLeaf(bytes, view, pos, k.key, k.next);
    node.leaves.push(leaf);
    if (!node.leafByKey.has(leaf.key)) node.leafByKey.set(leaf.key, leaf);
    pos = leaf.end;
  }
  node.contCountAt = bytes[pos] === 0x01 ? pos + 1 : null;
  const contList = readListCount(bytes, pos);
  pos = contList.next;
  for (let i = 0; i < contList.count; i += 1) {
    const child = parseContainer(bytes, view, pos);
    node.containers.push(child);
    if (!node.containerByKey.has(child.key)) node.containerByKey.set(child.key, child);
    pos = child.end;
  }
  node.end = pos;
  return node;
}

/**
 * Parses an inflated SP-16 TLV document (a scene blob, a `uid.spid`, a
 * `.wav.dat`) into a tree of containers and leaves, each carrying the byte
 * range it occupies. Throws if the bytes don't consume exactly — a partial
 * parse means the grammar assumption broke, and silently patching a document
 * we only half understand is how you brick a scene.
 */
export function parseTlv(bytes) {
  const buf = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes || []);
  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  const root = parseContainer(buf, view, 0);
  if (root.end !== buf.length) {
    throw new Error(`TLV parse consumed ${root.end} of ${buf.length} bytes`);
  }
  return root;
}

/** Depth-first lookup of the first container whose key satisfies `match` (string or predicate). */
export function findContainer(node, match) {
  const test = typeof match === 'function' ? match : (k) => k === match;
  for (const child of node.containers) {
    if (test(child.key)) return child;
    const deep = findContainer(child, test);
    if (deep) return deep;
  }
  return null;
}

/** The leaf named `key` on `node` or on one of its containers, searched depth-first. */
export function findLeaf(node, key) {
  const own = node.leafByKey.get(key);
  if (own) return own;
  for (const child of node.containers) {
    const deep = findLeaf(child, key);
    if (deep) return deep;
  }
  return null;
}

/**
 * Splices `patches` (`{ start, end, bytes }`, offsets into `bytes` as it was
 * parsed) into a new buffer in one pass. Patches may be given in any order but
 * must not overlap — overlapping edits mean two writers disagree about a field.
 */
export function applyPatches(bytes, patches) {
  const src = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes || []);
  const list = [...patches].sort((a, b) => a.start - b.start);
  const chunks = [];
  let cursor = 0;
  for (const patch of list) {
    if (patch.start < cursor) throw new Error(`overlapping SP-16 patch at ${patch.start}`);
    if (patch.end > src.length || patch.start < 0) throw new Error(`SP-16 patch out of range at ${patch.start}`);
    chunks.push(src.subarray(cursor, patch.start), patch.bytes);
    cursor = patch.end;
  }
  chunks.push(src.subarray(cursor));
  return concat(chunks);
}
