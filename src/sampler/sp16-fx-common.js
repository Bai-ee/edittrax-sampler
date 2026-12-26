// SP-16 FX playback: the small Web Audio helpers every effect builder shares (wet / dry mix, value scaling, a tempo-syncable LFO, an envelope follower).
// No libraries. Builders return { input, output, params?, setBpm? }; `params` names the AudioParams a live control may drive (EMBER binding).

import { ladderPick, cycleHz } from './sp16-fx-sync.js';
import { clamp, finiteOr, dbToGain } from './sp16-math.js';
import { rateOf, tanhCurve } from './sp16-audio-helpers.js';

export { clamp, dbToGain };
export const hz = (v, ctx) => clamp(20 * (1000 ** (v / 1000)), 20, rateOf(ctx) * 0.45);
export const has = (ctx, fn) => typeof ctx[fn] === 'function';
export const setVal = (param, v) => { if (param) param.value = v; };
export const pct = (v) => clamp((Number.isFinite(v) ? v : 0) / 100, 0, 1);
export const num = finiteOr;
/** Log map of 0..1 onto lo..hi. */
export const logMap = (t, lo, hi) => lo * ((hi / lo) ** clamp(t, 0, 1));

/** Wet / dry mix around a wet chain. mix 0..1; >= 1 wires the wet chain straight through. */
export function mixed(ctx, wetIn, wetOut, mix) {
  if (mix >= 0.999) return { input: wetIn, output: wetOut };
  const input = ctx.createGain();
  const output = ctx.createGain();
  const dry = ctx.createGain(); setVal(dry.gain, 1 - mix);
  const wet = ctx.createGain(); setVal(wet.gain, mix);
  input.connect(dry); dry.connect(output);
  input.connect(wetIn); wetOut.connect(wet); wet.connect(output);
  return { input, output, params: { dry: dry.gain, wet: wet.gain } };
}

/** Wet / dry mix that always keeps both gains (for the new effects, so MIX stays a live AudioParam pair even at 100). */
export function mixAlways(ctx, wetIn, wetOut, mix) {
  const input = ctx.createGain();
  const output = ctx.createGain();
  const dry = ctx.createGain(); setVal(dry.gain, 1 - mix);
  const wet = ctx.createGain(); setVal(wet.gain, mix);
  input.connect(dry); dry.connect(output);
  input.connect(wetIn); wetOut.connect(wet); wet.connect(output);
  return { input, output, params: { dry: dry.gain, wet: wet.gain } };
}

const SINE_PHASE_CACHE = new WeakMap();
/** A sine PeriodicWave starting at `deg` degrees (cached per context and whole degree). */
function phasedSine(ctx, deg) {
  const d = Math.round(deg) % 360;
  if (!d || !has(ctx, 'createPeriodicWave')) return null;
  const cache = SINE_PHASE_CACHE.get(ctx) || new Map();
  SINE_PHASE_CACHE.set(ctx, cache);
  if (!cache.has(d)) {
    const ph = (d * Math.PI) / 180; // sin(wt + ph) = sin(ph) cos(wt) + cos(ph) sin(wt)
    cache.set(d, ctx.createPeriodicWave(new Float32Array([0, Math.sin(ph)]), new Float32Array([0, Math.cos(ph)]), { disableNormalization: true }));
  }
  return cache.get(d);
}

/**
 * A running LFO: oscillator -> (shape curve) -> depth gain. Connect `out` to the AudioParam(s) to modulate. `shape` 'sine' | 'triangle' | 'sawtooth'
 * | 'square';
 * `phase` degrees (sine only); `squash` 0..1 morphs a sine toward a square (Tremolo / AutoPan SHAPE). Returns null when the context has no oscillator.
 */
export function makeLfo(ctx, { rate = 1, depth = 1, shape = 'sine', phase = 0, squash = 0, when = 0 } = {}) {
  if (!has(ctx, 'createOscillator') || !has(ctx, 'createGain')) return null;
  const osc = ctx.createOscillator();
  const wave = shape === 'sine' ? phasedSine(ctx, phase) : null;
  if (wave && typeof osc.setPeriodicWave === 'function') osc.setPeriodicWave(wave); else osc.type = shape;
  setVal(osc.frequency, rate);
  let tail = osc;
  if (squash > 0.01 && has(ctx, 'createWaveShaper')) {
    const s = ctx.createWaveShaper();
    const k = 1 + squash * 20;
    s.curve = tanhCurve(k, 512);
    osc.connect(s); tail = s;
  }
  const out = ctx.createGain(); setVal(out.gain, depth);
  tail.connect(out);
  try { osc.start(when); } catch { /* already started */ }
  return { osc, out, rate: osc.frequency, depth: out.gain, nodes: tail === osc ? [osc, out] : [osc, tail, out] };
}

/**
 * Rate of an LFO-driven effect in Hz: SYNC ON = one cycle of the ladder entry at `bpm`; FREE = `free(values)`.
 * `attachSync(unit, lfo, ...)` adds `unit.setBpm(bpm, when)` that retimes the running LFO (no rebuild) when the slot is synced.
 */
export function lfoRate(st, ladder, bpm, free, index = 0) {
  if (st.sync && ladder) return cycleHz(ladderPick(ladder, st.x?.[index]), bpm);
  return free;
}

export function attachSync(ctx, unit, st, ladder, lfos, bpm, index = 0) {
  if (!st.sync || !ladder || !lfos.some(Boolean)) return unit;
  let at = bpm;
  unit.setBpm = (next, when = 0) => {
    if (!(next > 0) || next === at) return;
    at = next;
    const v = cycleHz(ladderPick(ladder, st.x?.[index]), next);
    const t = Math.max(when, ctx.currentTime || 0);
    for (const l of lfos) if (l) {
      if (typeof l.rate.setValueAtTime === 'function') l.rate.setValueAtTime(v, t);
      else setVal(l.rate, v);
    }
  };
  return unit;
}

/** Full-wave rectifier curve (|x|), for the envelope followers. */
function absCurve() {
  const n = 1025;
  const c = new Float32Array(n);
  for (let i = 0; i < n; i += 1) c[i] = Math.abs((i / (n - 1)) * 2 - 1);
  return c;
}

/**
 * Envelope follower: input -> |x| -> 2-pole low-pass at `smoothHz`. The output is a slow control signal (about 0.64 x the peak of a sine).
 * Returns { input, output, nodes } or null when the context lacks a WaveShaper / biquad.
 */
export function follower(ctx, smoothHz) {
  if (!has(ctx, 'createWaveShaper') || !has(ctx, 'createBiquadFilter')) return null;
  const rect = ctx.createWaveShaper(); rect.curve = absCurve();
  const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; setVal(lp.frequency, clamp(smoothHz, 0.2, 500)); setVal(lp.Q, 0.5);
  rect.connect(lp);
  return { input: rect, output: lp, smooth: lp.frequency, nodes: [rect, lp] };
}

/** Cutoff (Hz) of a one-time-constant smoother for `seconds`. */
export const smoothHzOf = (seconds) => 1 / (2 * Math.PI * Math.max(0.0005, seconds));

/** A WaveShaper curve mapping a control in [-1, 1] through `fn(x)` (n points). */
export function curveOf(fn, n = 1025) {
  const c = new Float32Array(n);
  for (let i = 0; i < n; i += 1) c[i] = fn((i / (n - 1)) * 2 - 1);
  return c;
}

/**
 * A gain node that always outputs 2 channels (mono up-mixes to both, "speakers"): put it before a ChannelSplitter, whose discrete input would leave R
 * silent.
 */
export function stereoGain(ctx) {
  const g = ctx.createGain();
  try { g.channelCount = 2; g.channelCountMode = 'explicit'; g.channelInterpretation = 'speakers'; } catch { /* mock */ }
  return g;
}
