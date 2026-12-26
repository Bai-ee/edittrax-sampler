// Loop Studio — SP-16 PREVIEW VOX: decode the audio of a PARTIAL wav / aiff download (a ranged read cuts the file off,
// so the declared data size is larger than what arrived and decodeAudioData is not reliable). Pure: bytes in, planar float out.

const f80 = (v, o) => { // 80-bit extended (AIFF sample rate)
  const exp = ((v.getUint8(o) & 0x7f) << 8) | v.getUint8(o + 1);
  const hi = v.getUint32(o + 2);
  const lo = v.getUint32(o + 6);
  if (exp === 0 && hi === 0 && lo === 0) return 0;
  return (hi * 2 ** 32 + lo) * 2 ** (exp - 16383 - 63);
};
const tag = (v, o) => String.fromCharCode(v.getUint8(o), v.getUint8(o + 1), v.getUint8(o + 2), v.getUint8(o + 3));

function sampleReader(v, bits, kind, little) {
  if (kind === 'float') {
    if (bits === 32) return (o) => v.getFloat32(o, little);
    if (bits === 64) return (o) => v.getFloat64(o, little);
    return null;
  }
  if (bits === 8) return little ? (o) => (v.getUint8(o) - 128) / 128 : (o) => v.getInt8(o) / 128;
  if (bits === 16) return (o) => v.getInt16(o, little) / 32768;
  if (bits === 24) {
    return little
      ? (o) => (((v.getUint8(o + 2) << 24) | (v.getUint8(o + 1) << 16) | (v.getUint8(o) << 8)) >> 8) / 8388608
      : (o) => (((v.getUint8(o) << 24) | (v.getUint8(o + 1) << 16) | (v.getUint8(o + 2) << 8)) >> 8) / 8388608;
  }
  if (bits === 32) return (o) => v.getInt32(o, little) / 2147483648;
  return null;
}

function deinterleave(v, start, avail, { channels, bits, kind, little, maxFrames }) {
  const bytes = Math.ceil(bits / 8);
  const read = sampleReader(v, bits, kind, little);
  if (!read) throw new Error('unsupported sample format');
  const frames = Math.min(Math.floor(avail / (bytes * channels)), maxFrames);
  if (frames <= 0) throw new Error('no audio data');
  const out = Array.from({ length: Math.min(channels, 2) }, () => new Float32Array(frames));
  for (let f = 0; f < frames; f += 1) {
    const base = start + f * bytes * channels;
    for (let c = 0; c < out.length; c += 1) out[c][f] = read(base + c * bytes);
  }
  return out;
}

/**
 * @param {Uint8Array|ArrayBuffer} input  the first bytes of a .wav / .aif / .aiff
 * @param {{maxSeconds?:number}} [opts]
 * @returns {{sampleRate:number, channels:Float32Array[], bits:number}}  1 or 2 planar channels, at most maxSeconds long
 */
export function decodePcmPartial(input, { maxSeconds = 45 } = {}) {
  const u8 = input instanceof Uint8Array ? input : new Uint8Array(input);
  const v = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  if (u8.byteLength < 12) throw new Error('too short');
  const form = tag(v, 0);
  const kindTag = tag(v, 8);
  const wav = form === 'RIFF' && kindTag === 'WAVE';
  const aiff = form === 'FORM' && (kindTag === 'AIFF' || kindTag === 'AIFC');
  if (!wav && !aiff) throw new Error('not wav or aiff');
  let fmt = null;
  let pos = 12;
  while (pos + 8 <= u8.byteLength) {
    const id = tag(v, pos);
    const declared = wav ? v.getUint32(pos + 4, true) : v.getUint32(pos + 4, false);
    const body = pos + 8;
    const isData = wav ? id === 'data' : id === 'SSND';
    if (isData) {
      if (!fmt) throw new Error('data before format');
      const skip = aiff ? 8 + v.getUint32(body, false) : 0; // SSND: offset + blockSize, then the sound
      const avail = Math.max(0, Math.min(declared, u8.byteLength - body) - skip);
      const maxFrames = Math.floor(fmt.sampleRate * maxSeconds);
      const channels = deinterleave(v, body + skip, wav && declared === 0 ? u8.byteLength - body : avail, { ...fmt, maxFrames });
      return { sampleRate: fmt.sampleRate, channels, bits: fmt.bits };
    }
    if (body + declared > u8.byteLength) { const e = new Error('truncated before audio'); e.code = 'truncated'; throw e; }
    if (wav && id === 'fmt ') {
      let format = v.getUint16(body, true);
      const ch = v.getUint16(body + 2, true);
      const sampleRate = v.getUint32(body + 4, true);
      const bits = v.getUint16(body + 14, true);
      if (format === 0xfffe && declared >= 26) format = v.getUint16(body + 24, true); // WAVE_FORMAT_EXTENSIBLE sub-format
      if ((format !== 1 && format !== 3) || !ch || !sampleRate) throw new Error('unsupported wav format');
      fmt = { channels: ch, sampleRate, bits, kind: format === 3 ? 'float' : 'int', little: true };
    } else if (aiff && id === 'COMM') {
      const ch = v.getUint16(body, false);
      const bits = v.getUint16(body + 6, false);
      const sampleRate = Math.round(f80(v, body + 8));
      let kind = 'int';
      let little = false;
      if (kindTag === 'AIFC') {
        const comp = tag(v, body + 18);
        if (comp === 'sowt') little = true;
        else if (comp === 'fl32' || comp === 'FL32') kind = 'float';
        else if (comp === 'in24' || comp === 'in32') { /* big-endian integer PCM, same as AIFF */ }
        else if (comp !== 'NONE' && comp !== 'none' && comp !== 'twos') throw new Error('compressed aifc');
      }
      if (!ch || !sampleRate) throw new Error('bad aiff');
      fmt = { channels: ch, sampleRate, bits: kind === 'float' ? 32 : bits, kind, little };
    }
    pos = body + declared + (declared & 1);
  }
  throw new Error('no audio data');
}
