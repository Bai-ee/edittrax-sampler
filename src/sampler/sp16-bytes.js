// Byte helpers shared by the SP-16 format modules (writers, readers, transplant, USB save).
// Plain typed-array code, no DOM. The three `ascii*` encoders differ on purpose; pick by what the caller must reject.

export function concat(chunks) {
  let total = 0;
  chunks.forEach((c) => { total += c.length; });
  const out = new Uint8Array(total);
  let at = 0;
  chunks.forEach((c) => { out.set(c, at); at += c.length; });
  return out;
}

/** Bytes as a string, one char per byte (true latin-1, 0x80-0xff map to U+0080-U+00FF). */
export const latin1 = (bytes) => { let s = ''; for (let i = 0; i < bytes.length; i += 1) s += String.fromCharCode(bytes[i]); return s; };

const UTF8_STRICT = new TextDecoder('utf-8', { fatal: true });
/** UTF-8 text, or one char per byte (latin1) when the bytes are not valid UTF-8, so no byte is ever replaced. ASCII reads the same either way. */
export const utf8OrLatin1 = (bytes) => { try { return UTF8_STRICT.decode(bytes); } catch { return latin1(bytes); } };

export const toHex = (bytes) => Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');

/** Same length and same bytes. Both arguments must be defined. */
export function sameBytes(a, b) {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) if (a[i] !== b[i]) return false;
  return true;
}

/** `sameBytes` that is false when either side is missing (a file that was not found). */
export const sameBytesOrMissing = (a, b) => !!a && !!b && a.length === b.length && a.every((x, i) => x === b[i]);

/** Plain 7-bit ASCII only: throws on any character above 0x7f (the writer's name policy). */
export const asciiStrict = (s) => Uint8Array.from(String(s), (ch) => {
  if (ch.charCodeAt(0) > 0x7f) throw new Error(`non-ASCII character in SP-16 name: ${JSON.stringify(s)}`);
  return ch.charCodeAt(0);
});

/** Latin-1 bytes: accepts 0x80-0xff, throws above 0xff (the TLV field policy). */
export function asciiLatin1(str) {
  const s = String(str ?? '');
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i += 1) {
    const code = s.charCodeAt(i);
    if (code > 0xff) throw new Error(`non-latin1 character in SP-16 field: ${JSON.stringify(s)}`);
    out[i] = code;
  }
  return out;
}

/** Low byte of every char, never throws (zip member names in the store-zip builder). */
export function asciiTruncating(str) {
  const s = typeof str === 'string' ? str : String(str ?? '');
  const bytes = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i += 1) bytes[i] = s.charCodeAt(i) & 0xff;
  return bytes;
}

/** `key\0` as bytes, characters copied without any range check. */
export const keyedBytes = (key) => Uint8Array.from([...key].map((c) => c.charCodeAt(0)).concat(0));

/** Lower-case hex digest of `bytes` (`algo` is a SubtleCrypto name, e.g. 'SHA-1'). */
export async function digestHex(algo, bytes) {
  if (!globalThis.crypto?.subtle) throw new Error('crypto.subtle unavailable; use a secure context');
  return toHex(new Uint8Array(await globalThis.crypto.subtle.digest(algo, bytes)));
}

export async function sha256Hex(bytes) {
  if (!globalThis.crypto?.subtle) throw new Error('SHA-256 unavailable; use a secure browser context');
  return toHex(new Uint8Array(await globalThis.crypto.subtle.digest('SHA-256', bytes)));
}

let crcTable = null;
function getCrcTable() {
  if (crcTable) return crcTable;
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    table[n] = c >>> 0;
  }
  crcTable = table;
  return table;
}

/** Standard table-based CRC-32 (polynomial 0xEDB88320) over `bytes`, as an unsigned 32-bit integer. */
export function crc32(bytes) {
  const table = getCrcTable();
  const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes || []);
  let crc = 0xffffffff;
  for (let i = 0; i < arr.length; i += 1) crc = table[(crc ^ arr[i]) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}
