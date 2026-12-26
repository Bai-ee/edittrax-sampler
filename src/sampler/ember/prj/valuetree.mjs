// From pair (commit 889c7bf). Copyright (C) 2026 Bai-ee. SPDX-License-Identifier: AGPL-3.0-only
// Lossless JUCE binary ValueTree codec (pure ESM, no dependencies).
//
// Wire format (P0-SPEC sections 2.1 and 7):
//   tree  := type\0  <count> prop*  <count> tree*
//   prop  := name\0 var
//   var   := <size> [marker payload]        size counts marker + payload; 0 = void
//   <count>/<size> are JUCE compressed ints: one byte N (low 7 bits = byte count,
//   bit 7 = negative) then N little-endian magnitude bytes. 0 is the single byte 00.
//   markers: 1 int32, 2 true, 3 false, 4 double, 5 string (UTF-8 + NUL),
//            6 int64, 7 array (count + vars), 8 binary. Anything else is kept raw.
//
// Lossless rule: every node, property name and var keeps the exact byte span it was
// parsed from. serialize() copies those spans verbatim and only encodes what was
// edited or created, so untouched content (including non-canonical encodings) survives.

const TEXT_DEC = new TextDecoder('utf-8');
const TEXT_ENC = new TextEncoder();

export const MARKER = { INT: 1, TRUE: 2, FALSE: 3, DOUBLE: 4, STRING: 5, INT64: 6, ARRAY: 7, BINARY: 8 };

// ---------------------------------------------------------------- compressed ints

/** Reads a compressed int at `pos`. Any byte width 0..7 is accepted (JUCE itself writes 0..4). */
export function readCompressedInt(bytes, pos) {
  if (pos >= bytes.length) throw new Error(`compressed int past end at ${pos}`);
  const head = bytes[pos];
  const width = head & 0x7f;
  if (width > 7) throw new Error(`compressed int width ${width} at ${pos}`);
  if (pos + 1 + width > bytes.length) throw new Error(`compressed int overruns buffer at ${pos}`);
  let n = 0;
  for (let i = width - 1; i >= 0; i -= 1) n = n * 256 + bytes[pos + 1 + i];
  return { value: head & 0x80 ? -n : n, next: pos + 1 + width };
}

/** Canonical (JUCE) encoding: minimal byte count, little endian, bit 7 of the head = negative. */
export function encodeCompressedInt(value) {
  if (!Number.isSafeInteger(value)) throw new Error(`compressed int must be a safe integer: ${value}`);
  let un = Math.abs(value);
  const mag = [];
  while (un > 0) { mag.push(un % 256); un = Math.floor(un / 256); }
  const out = new Uint8Array(1 + mag.length);
  out[0] = mag.length | (value < 0 ? 0x80 : 0);
  mag.forEach((b, i) => { out[1 + i] = b; });
  return out;
}

// ---------------------------------------------------------------- byte helpers

function concat(chunks) {
  let total = 0;
  for (const c of chunks) total += c.length;
  const out = new Uint8Array(total);
  let at = 0;
  for (const c of chunks) { out.set(c, at); at += c.length; }
  return out;
}

function readCString(bytes, pos) {
  let end = pos;
  while (end < bytes.length && bytes[end] !== 0) end += 1;
  if (end >= bytes.length) throw new Error(`unterminated string at ${pos}`);
  return { text: TEXT_DEC.decode(bytes.subarray(pos, end)), next: end + 1 };
}

function cstring(text) {
  const body = TEXT_ENC.encode(String(text));
  const out = new Uint8Array(body.length + 1);
  out.set(body);
  return out;
}

// ---------------------------------------------------------------- vars
// Parsed vars are frozen (replace via setVar only; binary values are copies you may edit and
// hand back through setVar). var = { type, value, raw }.  type: void|int|int64|double|bool|string|array|binary|unknown
//   raw    = exact original bytes (size prefix included); null for new/edited vars
//   array  : value = var[]
//   binary : value = Uint8Array
//   int64  : value = BigInt
//   unknown: value = null, marker = original marker byte (payload only in raw)

function decodeVarPayload(bytes, start, end) {
  // bytes[start] is the marker; [start+1, end) is the payload.
  const marker = bytes[start];
  const len = end - start - 1;
  const view = new DataView(bytes.buffer, bytes.byteOffset + start + 1, Math.max(len, 0));
  switch (marker) {
    case MARKER.INT: if (len === 4) return { type: 'int', value: view.getInt32(0, true) }; break;
    case MARKER.TRUE: if (len === 0) return { type: 'bool', value: true }; break;
    case MARKER.FALSE: if (len === 0) return { type: 'bool', value: false }; break;
    case MARKER.DOUBLE: if (len === 8) return { type: 'double', value: view.getFloat64(0, true) }; break;
    case MARKER.INT64: if (len === 8) return { type: 'int64', value: view.getBigInt64(0, true) }; break;
    case MARKER.STRING: {
      let stop = start + 1;
      while (stop < end && bytes[stop] !== 0) stop += 1;
      return { type: 'string', value: TEXT_DEC.decode(bytes.subarray(start + 1, stop)) };
    }
    // A copy, never a view (Buffer.slice is a view, hence the explicit Uint8Array.slice): an in-place write must not alias (or silently diverge from) the raw spans.
    case MARKER.BINARY: return { type: 'binary', value: Uint8Array.prototype.slice.call(bytes, start + 1, end) };
    case MARKER.ARRAY: {
      try {
        const count = readCompressedInt(bytes, start + 1);
        const items = [];
        let pos = count.next;
        for (let i = 0; i < count.value; i += 1) {
          const item = parseVar(bytes, pos, end);
          items.push(item.v);
          pos = item.next;
        }
        if (count.value >= 0 && pos === end) return { type: 'array', value: items };
      } catch { /* fall through to raw */ }
      break;
    }
    default: break;
  }
  return { type: 'unknown', value: null, marker };
}

function parseVar(bytes, pos, limit) {
  const size = readCompressedInt(bytes, pos);
  const start = size.next;
  const end = start + size.value;
  if (size.value < 0 || end > limit) throw new Error(`var overruns buffer at ${pos}`);
  const raw = bytes.subarray(pos, end);
  // Parsed vars are frozen: replace a var via setVar only, never mutate it in place
  // (encodeVar re-emits `raw` for parsed vars, so an in-place edit would be silently dropped).
  if (size.value === 0) return { v: Object.freeze({ type: 'void', value: null, raw }), next: end };
  const d = decodeVarPayload(bytes, start, end);
  if (d.type === 'array') Object.freeze(d.value);
  return { v: Object.freeze({ ...d, raw }), next: end };
}

function encodePayload(v) {
  switch (v.type) {
    case 'int': { const b = new Uint8Array(5); b[0] = MARKER.INT; new DataView(b.buffer).setInt32(1, v.value | 0, true); return b; }
    case 'bool': return new Uint8Array([v.value ? MARKER.TRUE : MARKER.FALSE]);
    case 'double': { const b = new Uint8Array(9); b[0] = MARKER.DOUBLE; new DataView(b.buffer).setFloat64(1, Number(v.value), true); return b; }
    case 'int64': { const b = new Uint8Array(9); b[0] = MARKER.INT64; new DataView(b.buffer).setBigInt64(1, BigInt(v.value), true); return b; }
    case 'string': return concat([new Uint8Array([MARKER.STRING]), cstring(v.value)]);
    case 'binary': return concat([new Uint8Array([MARKER.BINARY]), v.value]);
    case 'array': return concat([new Uint8Array([MARKER.ARRAY]), encodeCompressedInt(v.value.length), ...v.value.map(encodeVar)]);
    default: throw new Error(`cannot encode var type ${v.type}`);
  }
}

/** Full var bytes including the size prefix. Unedited vars return their original span. */
export function encodeVar(v) {
  if (v.raw) return v.raw;
  if (v.type === 'void') return new Uint8Array([0]);
  if (v.type === 'unknown') throw new Error('unknown var without raw bytes');
  const payload = encodePayload(v);
  return concat([encodeCompressedInt(payload.length), payload]);
}

/** Builds a new (raw-less) var. type: int|int64|double|bool|string|binary|array|void. */
export function makeVar(type, value) {
  if (type === 'void') return { type, value: null, raw: null };
  if (type === 'array') return { type, value: value.map((x) => (x && x.type ? x : inferVar(x))), raw: null };
  if (type === 'binary') return { type, value: value instanceof Uint8Array ? value : new Uint8Array(value), raw: null };
  if (type === 'int64') return { type, value: BigInt(value), raw: null };
  if (!['int', 'double', 'bool', 'string'].includes(type)) throw new Error(`unknown var type ${type}`);
  return { type, value, raw: null };
}

function inferVar(x) {
  if (typeof x === 'boolean') return makeVar('bool', x);
  if (typeof x === 'string') return makeVar('string', x);
  if (typeof x === 'bigint') return makeVar('int64', x);
  if (typeof x === 'number') return makeVar('double', x);
  throw new Error('cannot infer var type');
}

/** Shorthands: V.int(5), V.double(1.5), V.string('x'), V.bool(true), V.binary(u8), V.array([...]), V.int64(5n). */
export const V = {
  int: (x) => makeVar('int', x),
  int64: (x) => makeVar('int64', x),
  double: (x) => makeVar('double', x),
  bool: (x) => makeVar('bool', x),
  string: (x) => makeVar('string', x),
  binary: (x) => makeVar('binary', x),
  array: (x) => makeVar('array', x),
  void: () => makeVar('void'),
};

// ---------------------------------------------------------------- tree

function parseNode(bytes, pos) {
  const start = pos;
  const type = readCString(bytes, pos);
  const typeRaw = bytes.subarray(pos, type.next);
  const pc = readCompressedInt(bytes, type.next);
  if (pc.value < 0) throw new Error(`negative property count at ${type.next}`);
  const propCountRaw = bytes.subarray(type.next, pc.next);
  pos = pc.next;
  const props = [];
  for (let i = 0; i < pc.value; i += 1) {
    const name = readCString(bytes, pos);
    const nameRaw = bytes.subarray(pos, name.next);
    const v = parseVar(bytes, name.next, bytes.length);
    props.push({ name: name.text, nameRaw, var: v.v });
    pos = v.next;
  }
  const cc = readCompressedInt(bytes, pos);
  if (cc.value < 0) throw new Error(`negative child count at ${pos}`);
  const childCountRaw = bytes.subarray(pos, cc.next);
  pos = cc.next;
  const children = [];
  for (let i = 0; i < cc.value; i += 1) {
    const child = parseNode(bytes, pos);
    children.push(child.node);
    pos = child.next;
  }
  return {
    node: {
      type: type.text, typeRaw, propCountRaw, childCountRaw, props, children,
      raw: bytes.subarray(start, pos), dirty: false,
    },
    next: pos,
  };
}

/**
 * Parses a raw ValueTree byte stream. Returns the root node. Bytes after the root
 * (not expected) are kept in `root.tail` and re-emitted by serialize().
 */
export function parse(bytes) {
  const buf = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const { node, next } = parseNode(buf, 0);
  node.tail = next < buf.length ? buf.subarray(next) : new Uint8Array(0);
  return node;
}

function emitNode(node, out) {
  if (!node.dirty && node.raw) { out.push(node.raw); return; }
  out.push(node.typeRaw || cstring(node.type));
  const pcKeep = node.propCountRaw && readCompressedInt(node.propCountRaw, 0).value === node.props.length;
  out.push(pcKeep ? node.propCountRaw : encodeCompressedInt(node.props.length));
  for (const p of node.props) {
    out.push(p.nameRaw || cstring(p.name));
    out.push(encodeVar(p.var));
  }
  const ccKeep = node.childCountRaw && readCompressedInt(node.childCountRaw, 0).value === node.children.length;
  out.push(ccKeep ? node.childCountRaw : encodeCompressedInt(node.children.length));
  for (const c of node.children) emitNode(c, out);
}

/** Re-emits the tree; untouched nodes and vars are copied byte for byte. */
export function serialize(root) {
  const out = [];
  emitNode(root, out);
  if (root.tail && root.tail.length) out.push(root.tail);
  return concat(out);
}

// ---------------------------------------------------------------- paths
// Path = node type names joined by "/", first segment is the root type
// ("ProjectData/SceneData3"). Duplicate type names: "Name[1]" picks the second.

function splitSeg(seg) {
  const m = /^(.*)\[(\d+)\]$/.exec(seg);
  return m ? { name: m[1], nth: Number(m[2]) } : { name: seg, nth: 0 };
}

function walk(root, path) {
  const segs = String(path).split('/').filter((s) => s.length);
  if (!segs.length) throw new Error('empty path');
  const first = splitSeg(segs[0]);
  if (root.type !== first.name) return null;
  const chain = [root];
  let cur = root;
  for (const seg of segs.slice(1)) {
    const { name, nth } = splitSeg(seg);
    let seen = 0;
    let next = null;
    for (const c of cur.children) {
      if (c.type === name) { if (seen === nth) { next = c; break; } seen += 1; }
    }
    if (!next) return null;
    chain.push(next);
    cur = next;
  }
  return chain;
}

function mustWalk(root, path) {
  const chain = walk(root, path);
  if (!chain) throw new Error(`no such node: ${path}`);
  return chain;
}

const markDirty = (chain) => { for (const n of chain) n.dirty = true; };

export function getNode(root, path) {
  const chain = walk(root, path);
  return chain ? chain[chain.length - 1] : null;
}

export function getProp(root, path, name) {
  const node = getNode(root, path);
  return node ? node.props.find((p) => p.name === name) || null : null;
}

/** The var for property `name` on the node at `path`, or null. */
export function getVar(root, path, name) {
  const p = getProp(root, path, name);
  return p ? p.var : null;
}

/** Plain JS value of a var (int/double/bool/string number etc; array -> values; binary -> Uint8Array). */
export function varValue(v) {
  if (!v) return undefined;
  return v.type === 'array' ? v.value.map(varValue) : v.value;
}

/**
 * Sets (or appends, when absent) property `name`. `v` is a var from V.* / makeVar.
 * Only the node chain is marked dirty; sibling nodes and other vars stay raw.
 */
export function setVar(root, path, name, v, { index } = {}) {
  const chain = mustWalk(root, path);
  const node = chain[chain.length - 1];
  const existing = node.props.find((p) => p.name === name);
  if (existing) {
    existing.var = v;
  } else {
    const prop = { name, nameRaw: null, var: v };
    if (index === undefined || index >= node.props.length) node.props.push(prop);
    else node.props.splice(Math.max(index, 0), 0, prop);
  }
  markDirty(chain);
  return v;
}

export function removeVar(root, path, name) {
  const chain = mustWalk(root, path);
  const node = chain[chain.length - 1];
  const i = node.props.findIndex((p) => p.name === name);
  if (i < 0) return false;
  node.props.splice(i, 1);
  markDirty(chain);
  return true;
}

/** Builds a new node: makeNode('SceneData16', { bpm: V.double(120) }, [childNodes]). */
export function makeNode(type, props = {}, children = []) {
  return {
    type, typeRaw: null, propCountRaw: null, childCountRaw: null,
    props: Object.entries(props).map(([name, v]) => ({ name, nameRaw: null, var: v })),
    children: [...children], raw: null, dirty: true,
  };
}

/** Inserts `child` into the node at `parentPath` (append when `index` omitted). */
export function insertChild(root, parentPath, child, index) {
  const chain = mustWalk(root, parentPath);
  const parent = chain[chain.length - 1];
  if (index === undefined || index >= parent.children.length) parent.children.push(child);
  else parent.children.splice(Math.max(index, 0), 0, child);
  markDirty(chain);
  return child;
}

export function removeChild(root, path) {
  const chain = mustWalk(root, path);
  if (chain.length < 2) throw new Error('cannot remove the root');
  const parent = chain[chain.length - 2];
  parent.children.splice(parent.children.indexOf(chain[chain.length - 1]), 1);
  markDirty(chain.slice(0, -1));
  return true;
}

/** Counts nodes and properties (diagnostics). */
export function countTree(node) {
  let nodes = 1; let props = node.props.length;
  for (const c of node.children) { const r = countTree(c); nodes += r.nodes; props += r.props; }
  return { nodes, props };
}
