// From pair (commit 889c7bf). Copyright (C) 2026 Bai-ee. SPDX-License-Identifier: AGPL-3.0-only
// "vltrgzip" + zlib container for SP-16 projects (pure ESM, no dependencies).
//
//   file := "vltrgzip" (8 bytes) | zlib stream | trailer (optional, kept verbatim)
//
// Some modified firmware appends a 280-byte trailer after the zlib stream. We keep
// whatever follows the stream and re-emit it unchanged.
//
// Compression is injected so the module runs in node (node:zlib) and the browser
// (CompressionStream wrappers, fflate, ...). Both functions may be sync or async:
//   inflate(zlibBytes) -> Uint8Array   (must accept trailing bytes or throw; see findStreamEnd)
//   deflate(bytes, level) -> Uint8Array  (zlib-wrapped, i.e. node deflateSync)

export const MAGIC = 'vltrgzip';
export const MAGIC_BYTES = new Uint8Array([...MAGIC].map((c) => c.charCodeAt(0)));
export const KNOWN_TRAILER_BYTES = 280;

export function adler32(bytes) {
  let a = 1; let b = 0;
  for (let i = 0; i < bytes.length; i += 1) {
    a = (a + bytes[i]) % 65521;
    b = (b + a) % 65521;
  }
  return ((b << 16) | a) >>> 0;
}

function hasMagic(bytes) {
  if (bytes.length < MAGIC_BYTES.length) return false;
  return MAGIC_BYTES.every((c, i) => bytes[i] === c);
}

function startsWithAscii(bytes, text) {
  return bytes.length >= text.length && [...text].every((c, i) => bytes[i] === c.charCodeAt(0));
}

function sameBytes(a, b) {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) if (a[i] !== b[i]) return false;
  return true;
}

/** FLEVEL (header bits 6-7) mapped to a typical zlib level: 0 -> 1, 1 -> 5, 2 -> 6, 3 -> 9. */
export function levelFromZlibHeader(flg) {
  return [1, 5, 6, 9][(flg >> 6) & 3];
}

async function tryInflate(inflate, bytes) {
  try { return await inflate(bytes); } catch { return null; }
}

/**
 * Finds where the zlib stream ends inside `z` (zlib stream + any trailer).
 * Strategy: (1) whole buffer is the stream, (2) the stream's Adler-32 footer of the
 * inflated output sits somewhere inside (inflaters that ignore trailing bytes),
 * (3) the known 280-byte trailer, (4) a trailer starting with "SP16MUS1".
 * Returns { end, payload } or throws.
 */
export async function findStreamEnd(z, inflate) {
  const whole = await tryInflate(inflate, z);
  if (whole) {
    const want = adler32(whole);
    const foot = (i) => ((z[i] << 24) | (z[i + 1] << 16) | (z[i + 2] << 8) | z[i + 3]) >>> 0;
    if (z.length >= 6 && foot(z.length - 4) === want) return { end: z.length, payload: whole };
    for (let i = 2; i + 4 <= z.length - 1; i += 1) {
      if (foot(i) !== want) continue;
      const cut = await tryInflate(inflate, z.subarray(0, i + 4));
      if (cut && cut.length === whole.length) return { end: i + 4, payload: cut };
    }
    // The inflater tolerated the bytes but no Adler-32 footer matches the output: the
    // stream is truncated or corrupt. Never treat the whole buffer as the stream.
    throw new Error('zlib stream corrupt or truncated (no Adler-32 footer matches the inflated data)');
  }
  const candidates = [];
  if (z.length > KNOWN_TRAILER_BYTES + 6) candidates.push(z.length - KNOWN_TRAILER_BYTES);
  const tag = [...'SP16MUS1'].map((c) => c.charCodeAt(0));
  for (let i = 6; i + tag.length <= z.length; i += 1) {
    if (tag.every((c, k) => z[i + k] === c)) candidates.push(i);
  }
  for (const end of candidates) {
    const payload = await tryInflate(inflate, z.subarray(0, end));
    if (!payload) continue;
    const want = adler32(payload);
    const f = end - 4;
    const got = ((z[f] << 24) | (z[f + 1] << 16) | (z[f + 2] << 8) | z[f + 3]) >>> 0;
    if (got === want) return { end, payload };
  }
  throw new Error('zlib stream corrupt or truncated');
}

/**
 * Unwraps a project file.
 * Returns { payload, meta } where meta = { zlibHeader:[cmf,flg], level, zlibStream, trailer }.
 * zlibStream/trailer are COPIES of the original bytes (never views of the caller's buffer),
 * so an unedited project can be re-wrapped byte-identically without recompressing.
 * meta.payloadLength / meta.payloadAdler describe the inflated payload at unwrap time; they
 * (not a byte compare against a payload that may be aliased and mutated) decide reuse.
 */
export async function unwrapContainer(bytes, { inflate } = {}) {
  if (typeof inflate !== 'function') throw new Error('unwrapContainer: inflate function required');
  const buf = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  if (!hasMagic(buf)) {
    // Some projects on real sticks are a bare uncompressed ValueTree (no wrapper at all).
    if (startsWithAscii(buf, 'ProjectData\0')) {
      return { payload: buf, meta: { raw: true, zlibHeader: null, level: null, zlibStream: null, trailer: new Uint8Array(0) } };
    }
    throw new Error('not a vltrgzip file (bad magic)');
  }
  const z = buf.subarray(MAGIC_BYTES.length);
  if (z.length < 6) throw new Error('truncated: no zlib stream');
  const { end, payload } = await findStreamEnd(z, inflate);
  const copy = (a) => Uint8Array.prototype.slice.call(a); // Buffer.slice would be a view
  const zlibStream = copy(z.subarray(0, end));
  return {
    payload,
    meta: {
      zlibHeader: [zlibStream[0], zlibStream[1]],
      level: levelFromZlibHeader(zlibStream[1]),
      zlibStream,
      trailer: copy(z.subarray(end)),
      payloadLength: payload.length,
      payloadAdler: adler32(payload),
    },
  };
}

/**
 * Wraps a payload. With `meta` from unwrapContainer:
 *   - payload unchanged -> the original zlib stream is re-emitted verbatim (whole-file identity);
 *   - payload changed   -> deflate(payload, level), trailer re-emitted verbatim.
 * "Unchanged" = `unedited` is not false AND payload length and Adler-32 equal the values captured
 * at unwrap. saveProject passes `unedited` from the tree's root dirty flag. `unedited: false`
 * forces a recompress. Options: { deflate, meta, level, trailer, unedited }; level/trailer
 * override meta.
 */
export async function wrapContainer(payload, { deflate, meta, level, trailer, unedited } = {}) {
  if (meta?.raw) return payload; // bare ValueTree file: no wrapper to rebuild
  const tail = trailer ?? meta?.trailer ?? new Uint8Array(0);
  const same = unedited !== false && meta?.zlibStream
    && payload.length === meta.payloadLength && adler32(payload) === meta.payloadAdler;
  let stream = same ? meta.zlibStream : null;
  if (!stream) {
    if (typeof deflate !== 'function') throw new Error('wrapContainer: deflate function required');
    stream = await deflate(payload, level ?? meta?.level ?? 1);
  }
  const out = new Uint8Array(MAGIC_BYTES.length + stream.length + tail.length);
  out.set(MAGIC_BYTES, 0);
  out.set(stream, MAGIC_BYTES.length);
  out.set(tail, MAGIC_BYTES.length + stream.length);
  return out;
}

export { sameBytes };
