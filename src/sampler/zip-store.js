// Store-only ("method 0") ZIP builder for Loop Studio downloads. Pure: plain typed arrays in, one Uint8Array out.
import { asciiTruncating, crc32 } from './sp16-bytes.js';
import { buildZip } from './sp16-zip-write.js';

/**
 * Builds an uncompressed ("store", method 0) ZIP archive from
 * `entries: [{ name, data: Uint8Array }, ...]` — no dependency on a
 * compression library, since Loop Studio's WAV slices are already compact
 * and store-mode ZIPs are trivially correct to construct and verify.
 * Produces a standard local-file-header + central-directory + EOCD layout
 * that opens in macOS Archive Utility and `unzip`.
 */
export function buildStoreZip(entries) {
  const list = Array.isArray(entries) ? entries : [];
  return buildZip(list.map((e) => {
    const data = e?.data instanceof Uint8Array ? e.data : new Uint8Array(0);
    return { name: asciiTruncating(e?.name), payload: data, method: 0, crc: crc32(data), usize: data.length };
  }));
}
