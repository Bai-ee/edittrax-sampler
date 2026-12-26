// Loop Studio — WAV byte encoding. Pure binary construction (same
// module tier as loop-engine.js: no DOM, no Web Audio,
// no fetch/File — every export takes plain typed-array input and returns a
// Uint8Array). Directly testable under node:test by inspecting the emitted
// bytes. The store-zip builder lives in zip-store.js and CRC-32 in sp16-bytes.js;
// both are re-exported here for existing importers.

import { crc32 } from './sp16-bytes.js';

export { buildStoreZip } from './zip-store.js';

const WAV_HEADER_BYTES = 44;
const BITS_PER_SAMPLE = 16;
const BYTES_PER_SAMPLE = 2;

function writeAscii(view, offset, str) {
  for (let i = 0; i < str.length; i += 1) view.setUint8(offset + i, str.charCodeAt(i) & 0xff);
}

/**
 * Encodes a slice of decoded audio (`channelData` — one Float32Array per
 * channel, as returned by `AudioBuffer.getChannelData`) as a complete,
 * self-contained 16-bit PCM RIFF/WAVE file. `[startSample, endSample)`
 * selects the slice (defaults to the whole buffer's length when `endSample`
 * is omitted); the source channel count and sample rate are preserved
 * exactly — this never resamples or downmixes.
 *
 * Each sample is clamped to [-1, 1], then scaled to a signed 16-bit
 * integer with the standard asymmetric int16 range
 * (`x < 0 ? x * 0x8000 : x * 0x7fff`), interleaved channel-by-channel per
 * frame, little-endian.
 */
export function encodeWavPcm16({ channelData, sampleRate, startSample = 0, endSample }) {
  const channels = Array.isArray(channelData) ? channelData : [];
  const numChannels = Math.max(1, channels.length);
  const sr = Number.isFinite(sampleRate) && sampleRate > 0 ? Math.round(sampleRate) : 44100;

  const sourceLength = channels[0] && typeof channels[0].length === 'number' ? channels[0].length : 0;
  const start = Number.isFinite(startSample) ? Math.max(0, Math.floor(startSample)) : 0;
  const end = Number.isFinite(endSample) ? Math.min(sourceLength, Math.floor(endSample)) : sourceLength;
  const frameCount = Math.max(0, end - start);

  const blockAlign = numChannels * BYTES_PER_SAMPLE;
  const byteRate = sr * blockAlign;
  const dataSize = frameCount * blockAlign;

  const buffer = new ArrayBuffer(WAV_HEADER_BYTES + dataSize);
  const view = new DataView(buffer);
  const bytes = new Uint8Array(buffer);

  writeAscii(view, 0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true); // chunk size = file size - 8
  writeAscii(view, 8, 'WAVE');

  writeAscii(view, 12, 'fmt ');
  view.setUint32(16, 16, true); // fmt subchunk size (PCM)
  view.setUint16(20, 1, true); // audio format: 1 = PCM
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sr, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, BITS_PER_SAMPLE, true);

  writeAscii(view, 36, 'data');
  view.setUint32(40, dataSize, true);

  let offset = WAV_HEADER_BYTES;
  for (let i = 0; i < frameCount; i += 1) {
    for (let ch = 0; ch < numChannels; ch += 1) {
      const src = channels[ch] || channels[0];
      const raw = src ? src[start + i] : 0;
      const clamped = Number.isFinite(raw) ? Math.max(-1, Math.min(1, raw)) : 0;
      const scaled = clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff;
      view.setInt16(offset, Math.round(scaled), true);
      offset += 2;
    }
  }

  return bytes;
}

// ── export-quality encoders (24-bit PCM, 32-bit float, 16-bit + TPDF dither) ─────────────────────────────
// Plain `fmt ` chunks (no WAVE_FORMAT_EXTENSIBLE: some hardware players reject it). Each builder returns
// `parts` (header + ~4 MB data chunks) so a caller can hand them to `new Blob(parts)` without a second
// full-size copy; `concatParts` joins them for callers that want one Uint8Array.

const PART_FRAMES = 1 << 19; // frames per data chunk

export function concatParts(parts) {
  let n = 0;
  for (const p of parts) n += p.length;
  const out = new Uint8Array(n);
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}

function pcmHeader({ format, channels, sampleRate, bits, frames }) {
  const blockAlign = channels * (bits / 8);
  const dataSize = frames * blockAlign;
  const fmtSize = format === 3 ? 18 : 16;
  const factBytes = format === 3 ? 12 : 0;
  const pad = dataSize % 2;
  const head = new Uint8Array(12 + 8 + fmtSize + factBytes + 8);
  const v = new DataView(head.buffer);
  writeAscii(v, 0, 'RIFF');
  v.setUint32(4, head.length - 8 + dataSize + pad, true);
  writeAscii(v, 8, 'WAVE');
  writeAscii(v, 12, 'fmt ');
  v.setUint32(16, fmtSize, true);
  v.setUint16(20, format, true);
  v.setUint16(22, channels, true);
  v.setUint32(24, sampleRate, true);
  v.setUint32(28, sampleRate * blockAlign, true);
  v.setUint16(32, blockAlign, true);
  v.setUint16(34, bits, true);
  let o = 36;
  if (format === 3) {
    v.setUint16(o, 0, true); o += 2; // cbSize
    writeAscii(v, o, 'fact'); v.setUint32(o + 4, 4, true); v.setUint32(o + 8, frames, true); o += 12;
  }
  writeAscii(v, o, 'data');
  v.setUint32(o + 4, dataSize, true);
  return { head, pad, blockAlign };
}

function srOf(sampleRate) { return Number.isFinite(sampleRate) && sampleRate > 0 ? Math.round(sampleRate) : 48000; }
function chansOf(channelData) { return (Array.isArray(channelData) ? channelData : []).filter((c) => c && typeof c.length === 'number'); }
const fin = (x) => (x === x && x !== Infinity && x !== -Infinity ? x : 0);

/** 24-bit PCM parts: x clamped to [-1, 1] then round(x * 8388607). No dither (float -> 24-bit). */
function wavPartsPcm24({ channelData, sampleRate }) {
  const chs = chansOf(channelData);
  const nc = Math.max(1, chs.length);
  const frames = chs.length ? chs[0].length : 0;
  const { head, pad } = pcmHeader({ format: 1, channels: nc, sampleRate: srOf(sampleRate), bits: 24, frames });
  const parts = [head];
  for (let f0 = 0; f0 < frames; f0 += PART_FRAMES) {
    const n = Math.min(PART_FRAMES, frames - f0);
    const out = new Uint8Array(n * nc * 3);
    let o = 0;
    for (let i = 0; i < n; i += 1) {
      for (let c = 0; c < nc; c += 1) {
        const x = fin(chs[c][f0 + i]);
        let q = Math.round((x > 1 ? 1 : x < -1 ? -1 : x) * 8388607);
        if (q < 0) q += 0x1000000;
        out[o] = q & 255; out[o + 1] = (q >> 8) & 255; out[o + 2] = (q >> 16) & 255;
        o += 3;
      }
    }
    parts.push(out);
  }
  if (pad) parts.push(new Uint8Array(1));
  return parts;
}

/** 32-bit IEEE float parts: format 3, 18-byte fmt + fact chunk. Samples are stored as-is (no clamp). */
function wavPartsFloat32({ channelData, sampleRate }) {
  const chs = chansOf(channelData);
  const nc = Math.max(1, chs.length);
  const frames = chs.length ? chs[0].length : 0;
  const { head } = pcmHeader({ format: 3, channels: nc, sampleRate: srOf(sampleRate), bits: 32, frames });
  const parts = [head];
  for (let f0 = 0; f0 < frames; f0 += PART_FRAMES) {
    const n = Math.min(PART_FRAMES, frames - f0);
    const f32 = new Float32Array(n * nc); // interleaved, little-endian platforms (every browser / Node target here)
    let o = 0;
    for (let i = 0; i < n; i += 1) for (let c = 0; c < nc; c += 1) { f32[o] = fin(chs[c][f0 + i]); o += 1; }
    const out = new Uint8Array(f32.buffer);
    parts.push(out);
  }
  return parts;
}

/** Seeded xorshift32 -> U[0,1). Reproducible dither. */
function xorshift(seed) {
  let s = (seed >>> 0) || 0x9e3779b9;
  return () => {
    s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0;
    return s / 4294967296;
  };
}

/**
 * 16-bit PCM parts with TPDF dither: (r1 + r2 - 1) LSB added before rounding. One independent seeded stream per
 * channel (seed + channel * large odd). Dither once, at this final word-length reduction.
 */
export function wavPartsPcm16Dither({ channelData, sampleRate, seed = 0x1234abcd }) {
  const chs = chansOf(channelData);
  const nc = Math.max(1, chs.length);
  const frames = chs.length ? chs[0].length : 0;
  const { head } = pcmHeader({ format: 1, channels: nc, sampleRate: srOf(sampleRate), bits: 16, frames });
  const rnd = chs.map((_, c) => xorshift(seed + c * 0x9e3779b1));
  const parts = [head];
  for (let f0 = 0; f0 < frames; f0 += PART_FRAMES) {
    const n = Math.min(PART_FRAMES, frames - f0);
    const out = new Uint8Array(n * nc * 2);
    const view = new DataView(out.buffer);
    let o = 0;
    for (let i = 0; i < n; i += 1) {
      for (let c = 0; c < nc; c += 1) {
        const x = fin(chs[c][f0 + i]);
        const cl = x > 1 ? 1 : x < -1 ? -1 : x;
        const scaled = cl * 32767 + (rnd[c]() + rnd[c]() - 1); // symmetric scale, like the 24-bit path
        const q = Math.max(-32767, Math.min(32767, Math.round(scaled)));
        view.setInt16(o, q, true); o += 2;
      }
    }
    parts.push(out);
  }
  return parts;
}

export const encodeWavPcm24 = (args) => concatParts(wavPartsPcm24(args));
export const encodeWavFloat32 = (args) => concatParts(wavPartsFloat32(args));
export const encodeWavPcm16Dither = (args) => concatParts(wavPartsPcm16Dither(args));

/** bits: 24 | 32 (float) | 16 (TPDF dither) -> parts. */
export function wavParts({ channelData, sampleRate, bits = 24, seed }) {
  if (bits === 32) return wavPartsFloat32({ channelData, sampleRate });
  if (bits === 16) return wavPartsPcm16Dither({ channelData, sampleRate, seed });
  return wavPartsPcm24({ channelData, sampleRate });
}

/** Linear resample for export-only compatibility paths. Preserves channel count. */
export function resampleChannelData(channelData, sourceRate, targetRate, startSample = 0, endSample) {
  const channels = Array.isArray(channelData) ? channelData : [];
  const srcRate = Number.isFinite(sourceRate) && sourceRate > 0 ? sourceRate : targetRate;
  const dstRate = Number.isFinite(targetRate) && targetRate > 0 ? targetRate : srcRate;
  const sourceLength = channels[0] && typeof channels[0].length === 'number' ? channels[0].length : 0;
  const start = Number.isFinite(startSample) ? Math.max(0, Math.floor(startSample)) : 0;
  const end = Number.isFinite(endSample) ? Math.min(sourceLength, Math.floor(endSample)) : sourceLength;
  const frameCount = Math.max(0, end - start);
  if (!frameCount) return channels.map(() => new Float32Array(0));
  if (Math.round(srcRate) === Math.round(dstRate)) {
    return channels.map((ch) => ch.slice(start, end));
  }

  const ratio = srcRate / dstRate;
  const outFrames = Math.max(1, Math.round(frameCount / ratio));
  return channels.map((ch) => {
    const out = new Float32Array(outFrames);
    for (let i = 0; i < outFrames; i += 1) {
      const srcPos = start + i * ratio;
      const lo = Math.floor(srcPos);
      const hi = Math.min(end - 1, lo + 1);
      const t = srcPos - lo;
      const a = ch?.[lo] ?? 0;
      const b = ch?.[hi] ?? a;
      out[i] = a + (b - a) * t;
    }
    return out;
  });
}

export { crc32 };
