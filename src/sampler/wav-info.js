// WAV header readers for the SP-16 format modules, built on the chunk iterator in audio-header.js.
// Three policies on purpose: lenient (null / byte count on bad input), throwing, and the verifier's own strict reader (stays in sp16-project-verify.js).

import { chunksOf, fourCC } from './audio-header.js';

/** { frames, rate, bits } of a PCM/float WAV, or null when the header is not a readable RIFF/WAVE. The data size is clamped to the file. */
export function wavInfo(bytes) {
  if (!bytes || bytes.length < 44) return null;
  if (fourCC(bytes, 0) !== 'RIFF' || fourCC(bytes, 8) !== 'WAVE') return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let fmt = null;
  for (const { id, size, pos } of chunksOf(bytes, { little: true })) {
    if (id === 'fmt ' && pos + 24 <= bytes.length) fmt = { channels: view.getUint16(pos + 10, true), rate: view.getUint32(pos + 12, true),
      bits: view.getUint16(pos + 22, true) };
    if (id === 'data') {
      if (!fmt || !fmt.channels || !fmt.bits || !fmt.rate) return null;
      return { frames: Math.floor(Math.min(size, bytes.length - pos - 8) / (fmt.channels * (fmt.bits / 8))), rate: fmt.rate, bits: fmt.bits };
    }
  }
  return null;
}

/** Size of the `data` chunk as the header states it. Throws on a file with no RIFF tag, shorter than `minLength`, or with no data chunk. */
export function wavDataBytes(bytes, minLength = 12) {
  if (bytes.length < minLength || fourCC(bytes, 0) !== 'RIFF') throw new Error('sample is not a RIFF/WAVE file');
  for (const { id, size } of chunksOf(bytes, { little: true })) if (id === 'data') return size;
  throw new Error('sample has no data chunk');
}

/** Frame count of a 16-bit stereo WAV (data size / 4); throws like `wavDataBytes` (44-byte minimum). */
export const wavFramesStereo16 = (bytes) => wavDataBytes(bytes, 44) / 4;

/** Data size clamped to the file; the whole length when the file is not a RIFF or has no data chunk. Never throws. */
export function wavDataBytesLenient(bytes) {
  if (bytes.length < 12 || fourCC(bytes, 0) !== 'RIFF') return bytes.length;
  for (const { id, size } of chunksOf(bytes, { little: true })) if (id === 'data') return Math.min(size, bytes.length);
  return bytes.length;
}
