// Loop Studio — SP-16 PREVIEW VOX: one-shot audition of a vocal stem from the sample index.
//
// createVoxPreviewController follows the PEEK rules of sp16-peek.js: it pauses the main transport once, just before its audio
// starts, and hands it back only on a user stop or when the clip ends by itself (stop('main') never resumes). Everything
// with side effects (network, decode, WebAudio) is injected so the controller is testable; makeVoxDeps wires the real ones.
//
// state: { status:'idle'|'loading'|'playing'|'error', id:string|null, name?:string, error?:'locked'|'load'|'toobig' }
// The last decoded buffer is kept (one entry, by id) so a replay does not refetch.

import { createMainPauseSession } from './sp16-pause-main-session.js';
import { fetchSampleAudio } from './sp16-samples-client.js';
import { decodePcmPartial } from './sp16-vox-pcm.js';
import { mainOutGain } from './sp16-audio-helpers.js';
import {
  isPcmExt, previewRangeEnd, previewTooBig, VOX_PREVIEW_SECONDS, VOX_PCM_RETRY_HEADER_SLACK,
} from './sp16-vox-ui.js';

const idleState = () => ({ status: 'idle', id: null });

/**
 * @param {object} deps
 * @param {(item, opts:{signal:AbortSignal, headerSlack?:number}) => Promise<ArrayBuffer>} deps.fetchAudio
 * @param {(bytes:ArrayBuffer, item) => Promise<object>} deps.decode  -> an AudioBuffer-like
 * @param {(buffer, onEnded:() => void) => {stop:() => void}} deps.start  plays once from the start
 * @param {() => Promise<boolean>} [deps.prime]
 * @param {(v:number) => void} [deps.setLevel]
 * @param {() => void} [deps.close]
 * @param {() => boolean} [deps.pauseMain]  true = the main transport was playing and is now paused
 * @param {() => void} [deps.resumeMain]
 * @param {(state:object) => void} [deps.onState]
 */
export function createVoxPreviewController({
  fetchAudio, decode, start, prime = () => Promise.resolve(true), setLevel = () => {}, close = () => {},
  pauseMain = () => false, resumeMain = () => {}, onState = () => {},
}) {
  let disposed = false;
  let generation = 0;
  let abort = null;
  let voice = null;
  const mainPause = createMainPauseSession({ pauseMain, resumeMain });
  let level = null;
  let cached = null; // { id, buffer }
  let state = idleState();

  const emit = (next) => { state = next; onState({ ...state }); };
  const resumeIfPaused = () => mainPause.resumeIfPaused();
  const killVoice = () => {
    const v = voice;
    voice = null;
    try { v?.stop(); } catch { /* already ended */ }
  };
  const fail = (gen, item, error) => {
    if (gen !== generation) return;
    killVoice();
    resumeIfPaused();
    emit({ status: 'error', id: item.id, name: item.name, error });
  };

  const api = {
    /** Call synchronously inside the tap (iOS needs the gesture to start the AudioContext). */
    prime() { return disposed ? Promise.resolve(false) : prime(); },

    async play(item) {
      if (disposed || !item?.id) return;
      const gen = generation + 1;
      generation = gen;
      abort?.abort();
      killVoice();
      const ac = new AbortController();
      abort = ac;
      emit({ status: 'loading', id: item.id, name: item.name });
      if (previewTooBig(item)) { fail(gen, item, 'toobig'); return; }
      let buffer = cached && cached.id === item.id ? cached.buffer : null;
      if (!buffer) {
        try {
          let bytes = await fetchAudio(item, { signal: ac.signal });
          if (gen !== generation) return;
          try {
            buffer = await decode(bytes, item);
          } catch (err) {
            if (err?.code !== 'truncated' || !isPcmExt(item.ext)) throw err;
            // the chunk headers outgrew the header slack: one retry with a much larger one
            bytes = await fetchAudio(item, { signal: ac.signal, headerSlack: VOX_PCM_RETRY_HEADER_SLACK });
            if (gen !== generation) return;
            buffer = await decode(bytes, item);
          }
        } catch (err) {
          if (gen !== generation || err?.name === 'AbortError') return;
          fail(gen, item, /\b401\b/.test(String(err?.message)) ? 'locked' : 'load');
          return;
        }
        if (gen !== generation) return;
        cached = { id: item.id, buffer };
      }
      if (gen !== generation) return;
      mainPause.pause();
      try {
        voice = start(buffer, () => {
          if (gen !== generation) return;
          voice = null;
          resumeIfPaused(); // the clip ended by itself: same as a user stop
          emit(idleState());
        });
      } catch { fail(gen, item, 'load'); return; }
      emit({ status: 'playing', id: item.id, name: item.name });
    },

    /** Tap on the loading / playing row stops it; any other tap (or a retry after an error) plays. */
    toggle(item) {
      if (state.id === item?.id && (state.status === 'playing' || state.status === 'loading')) { api.stop('user'); return Promise.resolve(); }
      return api.play(item);
    },

    /** 'user' (a stop tap) and 'leave' (the VOX screen was left) hand a paused main transport back; 'main' (main took over) never does. */
    stop(reason = 'user') {
      generation += 1;
      abort?.abort();
      abort = null;
      killVoice();
      if (reason === 'user' || reason === 'leave') resumeIfPaused(); else mainPause.forget();
      if (state.status !== 'idle') emit(idleState());
    },

    setLevel(v) { level = v; setLevel(v); },
    getState() { return { ...state }; },
    isActive() { return state.status === 'loading' || state.status === 'playing'; },

    dispose() {
      if (disposed) return;
      generation += 1;
      abort?.abort();
      abort = null;
      killVoice();
      mainPause.forget();
      cached = null;
      disposed = true;
      try { close(); } catch { /* closed */ }
      state = idleState();
    },

    /** Re-arms a disposed controller (React strict mode unmounts then mounts again). */
    revive() { disposed = false; if (level !== null) setLevel(level); },
  };
  return api;
}

/** The real wiring: its own AudioContext (created on prime), ranged fetch, partial PCM parse or decodeAudioData. */
export function makeVoxDeps() {
  let ctx = null;
  let out = null;
  let level = 1;
  const ensure = () => {
    if (ctx && ctx.state !== 'closed') return ctx;
    const AC = typeof window !== 'undefined' ? (window.AudioContext || window.webkitAudioContext) : null;
    if (!AC) return null;
    ctx = new AC();
    out = ctx.createGain();
    out.gain.value = level;
    out.connect(ctx.destination);
    return ctx;
  };
  return {
    fetchAudio: (item, { signal, headerSlack }) => fetchSampleAudio(item.id,
      { signal, rangeEnd: previewRangeEnd(item, headerSlack ? { headerSlack } : undefined) ?? undefined }),
    decode: async (bytes, item) => {
      const c = ensure();
      if (!c) throw new Error('no audio');
      if (isPcmExt(item.ext)) {
        const { sampleRate, channels } = decodePcmPartial(bytes, { maxSeconds: VOX_PREVIEW_SECONDS });
        const buf = c.createBuffer(channels.length, channels[0].length, sampleRate);
        channels.forEach((data, i) => buf.copyToChannel(data, i));
        return buf;
      }
      const buf = await c.decodeAudioData(bytes);
      const max = Math.floor(buf.sampleRate * VOX_PREVIEW_SECONDS);
      if (buf.length <= max) return buf;
      const trimmed = c.createBuffer(buf.numberOfChannels, max, buf.sampleRate); // keep only the audition length in memory
      for (let ch = 0; ch < buf.numberOfChannels; ch += 1) trimmed.copyToChannel(buf.getChannelData(ch).subarray(0, max), ch);
      return trimmed;
    },
    start: (buffer, onEnded) => {
      const c = ensure();
      const src = c.createBufferSource();
      src.buffer = buffer;
      src.connect(out);
      src.onended = onEnded;
      src.start();
      return {
        stop: () => {
          src.onended = null;
          try { src.stop(); } catch { /* not started */ }
          try { src.disconnect(); } catch { /* gone */ }
        }
      };
    },
    prime: () => {
      const c = ensure();
      if (!c) return Promise.resolve(false);
      if (c.state !== 'suspended') return Promise.resolve(true);
      return Promise.resolve(c.resume()).then(() => c.state !== 'suspended', () => false);
    },
    setLevel: (v) => { level = mainOutGain(v); if (out) out.gain.value = level; }, // MAIN OUT knob, same curve as the main player
    close: () => {
      const c = ctx;
      ctx = null;
      out = null;
      try { c?.close(); } catch { /* closed */ }
    },
  };
}
