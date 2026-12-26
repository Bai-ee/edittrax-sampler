// Loop Studio: the "vltrgzip" envelope (header + zlib) the .scn blobs use, and the platform compression checks behind it.

import { VLTRGZIP_MAGIC } from './sp16-format/constants.js';
import { asciiLatin1 as ascii, concat } from './sp16-bytes.js';
import { pipeBytes } from './compress.js';

const VLTRGZIP = VLTRGZIP_MAGIC;
export const HEADER_BYTES = VLTRGZIP.length;

// ── vltrgzip wrapper ─────────────────────────────────────────────────────

/** True when the platform has the compression primitives this writer needs. */
export function isScnWriterSupported() {
  return typeof CompressionStream === 'function' && typeof DecompressionStream === 'function';
}

export function requireCompression() {
  if (!isScnWriterSupported()) {
    throw new Error('This browser cannot build .scn files (CompressionStream unavailable) — use Chrome, Edge or Opera.');
  }
}

/** zlib-deflates `bytes` (the container `vltrgzip` wraps). Unlike compress.js's `deflateZlib`, it first checks the platform and throws a readable error. */
export async function deflateZlib(bytes) {
  requireCompression();
  return pipeBytes(bytes, new CompressionStream('deflate'));
}

export async function deflateRaw(bytes) {
  requireCompression();
  return pipeBytes(bytes, new CompressionStream('deflate-raw'));
}

/** Strips the `vltrgzip` header and inflates the zlib stream behind it. */
export async function unwrapVltrgzip(bytes) {
  requireCompression();
  const buf = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes || []);
  let header = '';
  for (let i = 0; i < HEADER_BYTES && i < buf.length; i += 1) header += String.fromCharCode(buf[i]);
  if (header !== VLTRGZIP) throw new Error('not an SP-16 blob (missing "vltrgzip" header)');
  return pipeBytes(buf.subarray(HEADER_BYTES), new DecompressionStream('deflate'));
}

/** `"vltrgzip"` + zlib stream — the envelope both inner blobs use. */
export async function wrapVltrgzip(bytes) {
  return concat([ascii(VLTRGZIP), await deflateZlib(bytes)]);
}
