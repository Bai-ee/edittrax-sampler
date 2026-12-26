// SP-16 preview, EMBER BROWSE and SAMPLING/EDIT: the sample audition. Its own small AudioContext (like the VOX preview), one voice at a time:
// a new audition cuts the last one. It never touches the main player or its transport. `pcmFrameCount` reads a file's length in its own frames
// (what a pad's START / LENGTH count) from the WAV / AIFF header.
import { sniffSampleRate } from './sp16-preview-player.js';
import { containerOf, chunksOf } from './audio-header.js';

export const AUDITION_MAX_BYTES = 48 * 1024 * 1024; // a browse preview larger than this is refused (decoded float would be ~4x)

/** Frames of a WAV (data size / block align) or AIFF (COMM numSampleFrames) file; 0 when the header does not say. */
export function pcmFrameCount(bytes) {
  try {
    const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    if (bytes.length < 16) return 0;
    const kind = containerOf(bytes);
    if (kind === 'wav') {
      let align = 0;
      for (const { id, size, body } of chunksOf(bytes, { little: true })) {
        if (id === 'fmt ' && size >= 14) align = v.getUint16(body + 12, true);
        if (id === 'data') return align > 0 ? Math.floor(Math.min(size, bytes.length - body) / align) : 0;
      }
    } else if (kind === 'aiff') {
      for (const { id, size, body } of chunksOf(bytes, { little: false })) {
        if (id === 'COMM' && size >= 18) return v.getUint32(body + 2, false);
      }
    }
  } catch { /* fall through */ }
  return 0;
}

/** The real wiring, created on the first tap (iOS needs the gesture). onState({ status: 'idle' | 'playing', key }). */
export function createSampleAudition({ onState = () => {} } = {}) {
  let ctx = null;
  let out = null;
  let voice = null;
  let gen = 0;
  const buffers = new WeakMap(); // decoded channel arrays -> AudioBuffer, so a slice audition does not copy the sample again
  const ensure = () => {
    if (ctx && ctx.state !== 'closed') return ctx;
    const AC = typeof window !== 'undefined' ? (window.AudioContext || window.webkitAudioContext) : null;
    if (!AC) return null;
    ctx = new AC();
    out = ctx.createGain();
    out.gain.value = 1;
    out.connect(ctx.destination);
    return ctx;
  };
  const stop = () => {
    gen += 1;
    const v = voice;
    voice = null;
    if (v) {
      v.onended = null;
      try { v.stop(); } catch { /* not started */ }
      try { v.disconnect(); } catch { /* gone */ }
      onState({ status: 'idle', key: null });
    }
  };
  const start = (buffer, offset, duration, key) => {
    const c = ensure();
    if (!c) return false;
    stop();
    if (c.state === 'suspended') c.resume().catch(() => {});
    const src = c.createBufferSource();
    src.buffer = buffer;
    src.connect(out);
    const mine = gen;
    src.onended = () => { if (mine === gen) { voice = null; onState({ status: 'idle', key: null }); } };
    src.start(0, Math.max(0, offset), duration > 0 ? duration : undefined);
    voice = src;
    onState({ status: 'playing', key });
    return true;
  };
  return {
    prime() { const c = ensure(); if (c && c.state === 'suspended') c.resume().catch(() => {}); },
    /** Decodes file bytes (the caller keeps the result) -> { buffer, frames (file frames), fileRate }. Throws on a bad file. */
    async decode(bytes) {
      const c = ensure();
      if (!c) throw new Error('no audio');
      const fileRate = sniffSampleRate(bytes);
      const buffer = await c.decodeAudioData(bytes.slice().buffer);
      const frames = pcmFrameCount(bytes) || Math.round(buffer.duration * (fileRate || buffer.sampleRate));
      return { buffer, frames, fileRate: fileRate || buffer.sampleRate };
    },
    /** Plays a decoded AudioBuffer from `offsetSec` for `durSec` (0 = to the end). */
    playBuffer(buffer, offsetSec = 0, durSec = 0, key = null) { return start(buffer, offsetSec, durSec, key); },
    /** Plays decoded PCM channels ({ channels, sampleRate } from the player) between two buffer indices. */
    playChannels(pcm, i0, i1, key = null) {
      const c = ensure();
      if (!c || !pcm?.channels?.length) return false;
      let buf = buffers.get(pcm.channels[0]);
      if (!buf) {
        buf = c.createBuffer(pcm.channels.length, pcm.channels[0].length, pcm.sampleRate);
        pcm.channels.forEach((d, i) => buf.copyToChannel(d, i));
        buffers.set(pcm.channels[0], buf);
      }
      return start(buf, i0 / pcm.sampleRate, Math.max(1, i1 - i0) / pcm.sampleRate, key);
    },
    stop,
    dispose() {
      stop();
      const c = ctx;
      ctx = null;
      out = null;
      try { c?.close(); } catch { /* closed */ }
    },
  };
}
