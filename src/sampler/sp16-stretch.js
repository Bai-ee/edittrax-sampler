// SP-16 preview: M.TMP (keep pitch) voices. The unit's M.TMP pads follow the tempo without changing pitch (RSMPL changes both, like a
// record). The preview plays such a pad through the WSOLA AudioWorklet in sp16-stretch-worklet.js; while the worklet is loading, or where
// AudioWorklet is missing, the pad falls back to plain resampling (the earlier behaviour: right speed, pitch moves with the tempo).
//
//  keepsPitch(pad)                   true for stretch modes that keep pitch (M.TMP = 'MT' in the file)
//  preloadStretchWorklet(ctx)        registers the processor once per context (call when the context is made)
//  stretchReady(ctx)                 true once it is registered
//  createStretchVoice(ctx, buffer, o) a BufferSource-like voice { node, playbackRate, detune, connect, disconnect, start, stop, onended }
//  dropStretchBuffer(ctx, buffer)    frees the worklet's copy of one buffer (cache eviction)
//  dropStretchBuffers(ctx)           frees every PCM copy the worklet holds for this context (project change)

import { STRETCH_WORKLET_SRC, STRETCH_PROCESSOR } from './sp16-stretch-worklet.js';
import { registerWorkletSource } from './sp16-audio-helpers.js';

/**
 * Stretch modes that keep pitch. 'MT' is M.TMP in every stock and EMBER file (corpus: Off, MT, Resample only). The EMBER GRAIN / WAVE
 * names are not in any file we have, so they are matched by name in case a file carries them. ASSUMED for those two.
 */
const KEEP_PITCH_MODES = Object.freeze(['MT', 'Grain', 'Wave']);
export const keepsPitch = (pad) => KEEP_PITCH_MODES.includes(pad?.stretchMode);
/** Manual: PITCH on an M.TMP pad works within +-12 semitones. */
export const MT_PITCH_MAX_CENTS = 1200;

const state = new WeakMap(); // ctx -> { status: 'loading' | 'ok' | 'fail', sent: WeakMap(buffer -> id), ids: Set }
let nextId = 1;

export function preloadStretchWorklet(ctx) {
  if (!ctx) return Promise.resolve(false);
  const st = state.get(ctx);
  if (st) return Promise.resolve(st.status === 'ok');
  const entry = { status: 'loading', sent: new WeakMap(), ids: new Set() };
  state.set(ctx, entry);
  return registerWorkletSource(ctx, STRETCH_WORKLET_SRC).then((ok) => { entry.status = ok ? 'ok' : 'fail'; return ok; });
}

export const stretchReady = (ctx) => state.get(ctx)?.status === 'ok';

/**
 * One M.TMP voice. `o` = { when (clock s), offset / duration (buffer s), loop, loopStart, loopEnd (buffer s), tempo (source s per clock s),
 * pitch (ratio) }. The PCM is copied to the worklet once per buffer. Returns null when the node cannot be made (the caller resamples).
 */
export function createStretchVoice(ctx, buffer, o) {
  const st = state.get(ctx);
  if (!st || st.status !== 'ok' || !buffer) return null;
  const sr = ctx.sampleRate;
  let id = st.sent.get(buffer);
  let channels;
  if (!id) {
    id = nextId; nextId += 1;
    channels = Array.from({ length: buffer.numberOfChannels }, (_, c) => buffer.getChannelData(c).slice());
  }
  const offset = o.offset * sr;
  let node;
  try {
    node = new globalThis.AudioWorkletNode(ctx, STRETCH_PROCESSOR, {
      numberOfInputs: 0,
      numberOfOutputs: 1,
      outputChannelCount: [buffer.numberOfChannels],
      processorOptions: {
        id,
        channels,
        startFrame: Math.round(o.when * sr),
        offset,
        end: offset + Math.max(0, o.duration) * sr,
        loop: !!o.loop,
        loopStart: (o.loopStart || 0) * sr,
        loopEnd: (o.loopEnd || 0) * sr,
        tempo: o.tempo > 0 ? o.tempo : 1,
        pitch: o.pitch > 0 ? o.pitch : 1,
      },
    });
  } catch { return null; }
  if (channels) { st.sent.set(buffer, id); st.ids.add(id); }
  const voice = {
    stretch: true,
    node,
    playbackRate: node.parameters.get('pitch'),
    detune: node.parameters.get('detune'),
    onended: null,
    connect: (dest) => node.connect(dest),
    disconnect: () => node.disconnect(),
    start() { /* scheduled at construction (sample-accurate start frame) */ },
    stop(t = 0) { try { node.port.postMessage({ stop: Math.round(Math.max(t, ctx.currentTime) * sr) }); } catch { /* closed */ } },
  };
  node.port.onmessage = (e) => { if (e.data === 'ended' && typeof voice.onended === 'function') voice.onended(); };
  return voice;
}

const dropId = (ctx, id) => {
  try {
    new globalThis.AudioWorkletNode(ctx, STRETCH_PROCESSOR, { numberOfInputs: 0, numberOfOutputs: 1, processorOptions: { drop: id } });
  } catch { /* closed */ }
};

/** Frees the worklet's PCM copy of one buffer (the player's sample cache evicted it). */
export function dropStretchBuffer(ctx, buffer) {
  const st = state.get(ctx);
  const id = st && buffer ? st.sent.get(buffer) : undefined;
  if (!id) return;
  dropId(ctx, id);
  st.sent.delete(buffer); st.ids.delete(id);
}

/** Frees the PCM copies the worklet holds for `ctx` (call when the project and its samples change). */
export function dropStretchBuffers(ctx) {
  const st = state.get(ctx);
  if (!st || st.status !== 'ok' || !st.ids.size) return;
  for (const id of st.ids) dropId(ctx, id);
  st.ids.clear();
  st.sent = new WeakMap();
}
