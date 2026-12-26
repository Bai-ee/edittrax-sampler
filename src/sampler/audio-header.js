// Chunk walking for RIFF/WAVE and FORM/AIFF headers. Callers read the chunk fields they need; this module only steps through them.

/** Byte offset of the first chunk in a RIFF or FORM file. */
const FIRST_CHUNK_OFFSET = 12;

/** The four-character tag at byte `o`. */
export const fourCC = (bytes, o) => String.fromCharCode(bytes[o], bytes[o + 1], bytes[o + 2], bytes[o + 3]);

/**
 * Container kind from the 12-byte header: 'wav' (RIFF/WAVE), 'aiff' (FORM/AIFF or AIFC) or null.
 * Chunk sizes are little-endian in WAV and big-endian in AIFF.
 */
export function containerOf(bytes) {
  if (bytes.length < FIRST_CHUNK_OFFSET) return null;
  const outer = fourCC(bytes, 0);
  const inner = fourCC(bytes, 8);
  if (outer === 'RIFF' && inner === 'WAVE') return 'wav';
  if (outer === 'FORM' && (inner === 'AIFF' || inner === 'AIFC')) return 'aiff';
  return null;
}

/**
 * Walks every chunk whose 8-byte id and size header fits in `bytes`: yields `{ id, size, pos, body }`,
 * where `body = pos + 8`. A chunk is padded to an even size. The body may run past the end of the buffer; callers clamp it.
 * @param {Uint8Array} bytes
 * @param {{ little: boolean }} opts  byte order of the chunk size field
 */
export function* chunksOf(bytes, { little }) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  for (let pos = FIRST_CHUNK_OFFSET; pos + 8 <= bytes.length;) {
    const size = view.getUint32(pos + 4, little);
    yield { id: fourCC(bytes, pos), size, pos, body: pos + 8 };
    pos += 8 + size + (size & 1);
  }
}
