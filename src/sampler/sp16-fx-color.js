// SP-16 FX playback, colour group: TAPE ECHO and the insert REVERB plate (EMBER page 2), and the LoFi sample-rate REDUCTION stage.
// Web Audio built-ins only. REDUCTION is a sample-and-hold, which needs per-sample code: a tiny AudioWorklet registered from an inline Blob
// (preloadFxWorklets, called once per context); until it is ready (or where worklets are missing) a low-pass at the reduced Nyquist stands in.

import { clamp, has, setVal, pct, num, logMap, mixAlways, makeLfo } from './sp16-fx-common.js';
import { TAPE_SYNC_BEATS, ladderPick, beatsToS } from './sp16-fx-sync.js';
import { rateOf, tanhCurve, registerWorkletSource } from './sp16-audio-helpers.js';

// ── LoFi REDUCTION ──────────────────────────────────────────────────────────

/** REDUCTION 0..127 -> the held sample rate in Hz: 127 = off (null); below, 1 kHz x 44.1^(v/127) (musical default, 62 -> about 6.4 kHz). */
export const lofiRateHz = (v) => (num(v, 127) >= 127 ? null : 1000 * (44.1 ** (clamp(num(v, 127), 0, 127) / 127)));

const SRCRUSH = 'sp16-srcrush';
const WORKLET_SRC = `
class SampleHoldProcessor extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [{ name: 'step', defaultValue: 1, minValue: 1, maxValue: 4096, automationRate: 'k-rate' }];
  }

  constructor() {
    super();
    this.held = []; // the sample each channel is holding
    this.phase = 0; // samples counted since the last hold; carried from one block to the next
  }

  process(inputs, outputs, parameters) {
    const input = inputs[0];
    const output = outputs[0];
    if (!input || !input.length) return true;
    const step = parameters.step[0];
    for (let channel = 0; channel < output.length; channel++) {
      const source = input[channel] || input[0]; // a mono input feeds every output channel
      const dest = output[channel];
      let held = this.held[channel] || 0;
      let phase = this.phase;
      for (let n = 0; n < dest.length; n++) {
        phase += 1;
        if (phase >= step) {
          phase -= step;
          held = source[n];
        }
        dest[n] = held;
      }
      this.held[channel] = held;
      if (channel === output.length - 1) this.phase = phase; // every channel starts the block from the same phase
    }
    return true;
  }
}
registerProcessor('${SRCRUSH}', SampleHoldProcessor);`;
const worklets = new WeakMap(); // ctx -> 'loading' | 'ok' | 'fail'

/** Registers the REDUCTION worklet on `ctx` (once). Safe to call anywhere; resolves true when ready. */
export function preloadFxWorklets(ctx) {
  if (!ctx || worklets.has(ctx)) return Promise.resolve(worklets.get(ctx) === 'ok');
  worklets.set(ctx, 'loading');
  return registerWorkletSource(ctx, WORKLET_SRC).then((ok) => { worklets.set(ctx, ok ? 'ok' : 'fail'); return ok; });
}

/** The REDUCTION stage for held rate `rateHz`: the worklet node (k-rate AudioParam `step` = samples per hold) or the low-pass stand-in. */
export function reduceStage(ctx, rateHz) {
  const sr = rateOf(ctx);
  const step = clamp(sr / rateHz, 1, 4096);
  if (worklets.get(ctx) === 'ok') {
    try {
      const n = new globalThis.AudioWorkletNode(ctx, SRCRUSH, { parameterData: { step } });
      return { node: n, param: n.parameters?.get?.('step') || null, worklet: true };
    } catch { /* fall through */ }
  }
  if (!has(ctx, 'createBiquadFilter')) return null;
  const lp = ctx.createBiquadFilter(); lp.type = 'lowpass';
  setVal(lp.frequency, clamp(rateHz / 2, 100, sr * 0.45));
  return { node: lp, param: lp.frequency, worklet: false };
}

// ── TAPE ECHO ───────────────────────────────────────────────────────────────

/** TapeEcho delay seconds: SYNC = ladder entry of TAPE_SYNC_BEATS at `bpm`; FREE = 10..2950 ms (spec). */
function tapeTimeS(st, bpm) {
  if (st.sync) return clamp(beatsToS(ladderPick(TAPE_SYNC_BEATS, st.x?.[0]), bpm), 0.005, 4);
  return (10 + pct(num(st.values[0], 50)) * 2940) / 1000;
}

const tapeCurve = (k) => tanhCurve(k, 1024);

/**
 * TAPE ECHO: delay line; FDBK 0..100 % (x0.95) through TONE (low-pass 800 Hz..12 kHz) and DRIVE (tanh, k 1..6) in the loop; FLUTTER = wow (0.7 Hz)
 * + flutter (6 Hz) on the delay time, up to +-3 ms; MIX. SYNC locks TIME to TAPE_SYNC_BEATS and follows tempo via setBpm.
 */
export function tapeEchoUnit(ctx, st, spec, { bpm } = {}) {
  if (!has(ctx, 'createDelay') || !has(ctx, 'createBiquadFilter') || !has(ctx, 'createWaveShaper')) return null;
  const v = st.values;
  const d = ctx.createDelay(4.1);
  setVal(d.delayTime, tapeTimeS(st, bpm));
  const tone = ctx.createBiquadFilter(); tone.type = 'lowpass'; setVal(tone.frequency, logMap(pct(num(v[2], 60)), 800, 12000));
  const drive = ctx.createWaveShaper(); drive.curve = tapeCurve(1 + pct(num(v[3], 30)) * 5);
  const fb = ctx.createGain(); setVal(fb.gain, pct(num(v[1], 40)) * 0.95);
  d.connect(tone); tone.connect(drive); drive.connect(fb); fb.connect(d);
  const flut = pct(num(v[4], 30)) * 0.003;
  const lfos = [];
  if (flut > 0) {
    const wow = makeLfo(ctx, { rate: 0.7, depth: flut * 0.7 });
    const fl = makeLfo(ctx, { rate: 6, depth: flut * 0.3, phase: 90 });
    for (const l of [wow, fl]) if (l) { l.out.connect(d.delayTime); lfos.push(l); }
  }
  const unit = mixAlways(ctx, d, drive, pct(num(v[5], 0)));
  unit.params = { ...unit.params, time: d.delayTime, fdbk: fb.gain, tone: tone.frequency };
  unit.lfos = lfos;
  if (st.sync) {
    let at = bpm;
    unit.setBpm = (next, when = 0) => {
      if (!(next > 0) || next === at) return;
      at = next;
      const t = Math.max(when, ctx.currentTime || 0);
      const s = tapeTimeS(st, next);
      if (typeof d.delayTime.setValueAtTime === 'function') d.delayTime.setValueAtTime(s, t); else setVal(d.delayTime, s);
    };
  }
  return unit;
}

// ── insert REVERB (EMBER plate) ─────────────────────────────────────────────

/**
 * Insert REVERB: PRE 0..100 = 0..200 ms pre-delay; ROOM x DECAY set the impulse length (0.3..5 s); DAMP = high damping of the impulse;
 * TONE = wet low-pass 1.5..18 kHz; MIX. `impulseBuffer` comes from sp16-fx-play.js (shared cache).
 */
export function plateUnit(ctx, st, spec, opts = {}, impulseBuffer) {
  if (!has(ctx, 'createConvolver') || !has(ctx, 'createBuffer')) return null;
  const v = st.values;
  const conv = ctx.createConvolver();
  const size = 0.4 + 0.6 * pct(num(v[1], 50));
  conv.buffer = impulseBuffer(ctx, (0.3 + pct(num(v[2], 50)) * 3.2) * size * 1.4, pct(num(v[3], 30)));
  let head = conv;
  const pre = num(v[0], 0);
  if (pre > 0 && has(ctx, 'createDelay')) {
    const d = ctx.createDelay(0.25);
    setVal(d.delayTime, (pre / 100) * 0.2);
    d.connect(conv);
    head = d;
  }
  let tail = conv;
  if (has(ctx, 'createBiquadFilter')) {
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    setVal(lp.frequency, logMap(pct(num(v[4], 80)), 1500, 18000));
    conv.connect(lp);
    tail = lp;
  }
  const unit = mixAlways(ctx, head, tail, pct(num(v[5], 0)));
  return unit;
}
