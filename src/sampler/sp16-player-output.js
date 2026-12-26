// SP-16 PREVIEW player: the AudioContext and the master chain (master -> filter section -> drive -> limiter -> soft clip -> MAIN OUT,
// with the meter tap). Shares the player state (sp16-preview-player.js).

import { softClipCurve, preloadFxWorklets } from './sp16-fx-play.js';
import { preloadStretchWorklet } from './sp16-stretch.js';
import { fxSettings, driveCurve, mainOutGain } from './sp16-audio-helpers.js';

export const MASTER_GAIN = 0.9;
const KNOB_SMOOTH_S = 0.01; // time constant of the MAIN OUT / filter knob smoothing
const LIMITER = { thresholdDb: -1, kneeDb: 0, ratio: 20, attackS: 0.002, releaseS: 0.1 };
const METER_FFT_SIZE = 512;

export function createOutput({ state, resetFx }) {
  const applyOut = () => {
    if (!state.ctx || !state.outGain) return;
    const t = state.ctx.currentTime;
    const f = fxSettings(state.fxKnobs);
    state.outGain.gain.setTargetAtTime(mainOutGain(state.mainOut), t, KNOB_SMOOTH_S);
    state.hp.frequency.setTargetAtTime(f.hpHz, t, KNOB_SMOOTH_S);
    state.lp.frequency.setTargetAtTime(f.lpHz, t, KNOB_SMOOTH_S);
    state.lp.Q.setTargetAtTime(f.lpQdb, t, KNOB_SMOOTH_S);
    if (f.driveK !== state.shaperK) { state.shaperK = f.driveK; state.shaper.curve = f.driveK > 0 ? driveCurve(f.driveK) : null; }
  };

  // Creates the context + master chain synchronously (so it can run inside a user gesture); null when WebAudio is missing.
  const makeCtx = () => {
    if (state.disposed) return null;
    // closed from outside (browser / OS audio reset): rebuild the chain instead of scheduling into a dead context
    if (state.ctx && state.ctx.state === 'closed') {
      state.ctx = null;
      state.master = null;
      state.hp = null;
      state.lp = null;
      state.shaper = null;
      state.outGain = null;
      state.meterL = null;
      state.meterR = null;
      state.shaperK = -1;
      state.duckUntil = 0;
      resetFx();
    }
    if (!state.ctx) {
      const AC = typeof window !== 'undefined' ? (window.AudioContext || window.webkitAudioContext) : null;
      if (!AC) return null;
      state.ctx = new AC();
      state.master = state.ctx.createGain();
      state.master.gain.value = MASTER_GAIN;
      // master -> highpass -> lowpass -> drive -> main out -> destination, with a stereo analyser tap for the meter.
      state.hp = state.ctx.createBiquadFilter(); state.hp.type = 'highpass';
      state.lp = state.ctx.createBiquadFilter(); state.lp.type = 'lowpass';
      state.shaper = state.ctx.createWaveShaper(); state.shaper.oversample = '2x';
      state.outGain = state.ctx.createGain();
      // Safety stage: no FX path can blast. shaper -> limiter (-1 dB, 20:1) -> soft clip -> main out; a context without the nodes keeps the plain chain.
      let tail = state.shaper;
      if (typeof state.ctx.createDynamicsCompressor === 'function') {
        state.limiter = state.ctx.createDynamicsCompressor();
        if (state.limiter.threshold) {
          state.limiter.threshold.value = LIMITER.thresholdDb;
          state.limiter.knee.value = LIMITER.kneeDb;
          state.limiter.ratio.value = LIMITER.ratio;
          state.limiter.attack.value = LIMITER.attackS;
          state.limiter.release.value = LIMITER.releaseS;
        }
        tail.connect(state.limiter); tail = state.limiter;
      }
      state.clip = state.ctx.createWaveShaper(); state.clip.curve = softClipCurve();
      tail.connect(state.clip); tail = state.clip;
      state.master.connect(state.hp);
      state.hp.connect(state.lp);
      state.lp.connect(state.shaper);
      tail.connect(state.outGain);
      state.outGain.connect(state.ctx.destination);
      const split = state.ctx.createChannelSplitter(2);
      state.outGain.connect(split);
      state.meterL = state.ctx.createAnalyser(); state.meterR = state.ctx.createAnalyser();
      state.meterL.fftSize = METER_FFT_SIZE; state.meterR.fftSize = METER_FFT_SIZE;
      split.connect(state.meterL, 0); split.connect(state.meterR, 1);
      state.meterBuf = new Float32Array(state.meterL.fftSize);
      applyOut();
      preloadFxWorklets(state.ctx); // LoFi REDUCTION worklet (a low-pass stands in until it is ready)
      preloadStretchWorklet(state.ctx); // M.TMP keep-pitch worklet (M.TMP pads resample until it is ready)
    }
    return state.ctx;
  };

  const ensureCtx = async () => {
    if (!makeCtx()) return null;
    // suspended, or 'interrupted' (Safari after another context took the audio session)
    if (state.ctx.state !== 'running') { try { await state.ctx.resume(); } catch { /* user gesture pending */ } }
    return state.disposed ? null : state.ctx;
  };
  return { applyOut, makeCtx, ensureCtx };
}
