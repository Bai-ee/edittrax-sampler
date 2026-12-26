// WebAudio-side helpers shared by the preview player, the FX units and the knob maths: no DOM, no React.
import { clamp01 } from './sp16-math.js';
import { SP16_MT_SAMPLE_RATE } from './sp16-timing.js';

/** Sample rate assumed when a context or file does not report one (the SP-16's own rate). */
export const DEFAULT_SAMPLE_RATE = SP16_MT_SAMPLE_RATE; // the same 44.1 kHz; the timing module is the one definition

/** Sample rate of an AudioContext, or the default when it reports none. */
export const rateOf = (ctx) => ctx.sampleRate || DEFAULT_SAMPLE_RATE;

/** WaveShaper curve of `n` points: tanh(k x) / tanh(k) for x in -1..1, so full scale stays full scale. k must be non-zero. */
export function tanhCurve(k, n = 1024) {
  const curve = new Float32Array(n);
  for (let i = 0; i < n; i += 1) { const x = (i / (n - 1)) * 2 - 1; curve[i] = Math.tanh(k * x) / Math.tanh(k); }
  return curve;
}

/**
 * Loads `source` as an AudioWorklet module on `ctx`. Resolves true when the module is ready, false when the browser cannot
 * do it or the load failed. Callers keep their own per-context status so they register once.
 */
export function registerWorkletSource(ctx, source) {
  if (!ctx.audioWorklet || typeof ctx.audioWorklet.addModule !== 'function' || typeof globalThis.AudioWorkletNode !== 'function'
    || typeof Blob !== 'function' || typeof URL?.createObjectURL !== 'function') {
    return Promise.resolve(false);
  }
  const url = URL.createObjectURL(new Blob([source], { type: 'text/javascript' }));
  return ctx.audioWorklet.addModule(url).then(() => true, () => false);
}

/** A copy of `buffer` with every channel played backwards. */
export function reversedCopy(ctx, buffer) {
  const out = ctx.createBuffer(buffer.numberOfChannels, buffer.length, buffer.sampleRate);
  for (let c = 0; c < buffer.numberOfChannels; c += 1) {
    const src = buffer.getChannelData(c);
    const dst = out.getChannelData(c);
    for (let i = 0, n = src.length; i < n; i += 1) dst[i] = src[n - 1 - i];
  }
  return out;
}

/** Knob values (0..1) to filter parameters. Inactive = transparent (hp 10 Hz, lp 20 kHz, no resonance, no drive). */
export function fxSettings({ active = false, lpCut = 1, lpRes = 0, hpCut = 0, drive = 0 } = {}) {
  if (!active) return { hpHz: 10, lpHz: 20000, lpQdb: 0, driveK: 0 };
  return {
    hpHz: 20 * (8000 / 20) ** clamp01(hpCut),
    lpHz: 40 * (20000 / 40) ** clamp01(lpCut),
    lpQdb: clamp01(lpRes) * 18,
    driveK: clamp01(drive) * 10,
  };
}
export const lowPassHz = (v) => fxSettings({ active: true, lpCut: v }).lpHz;
export const highPassHz = (v) => fxSettings({ active: true, hpCut: v }).hpHz;

/** WaveShaper curve for drive amount k (> 0): normalised tanh, so full scale stays full scale. */
export function driveCurve(k, n = 1024) {
  const c = new Float32Array(n);
  const norm = Math.tanh(k) || 1;
  for (let i = 0; i < n; i += 1) c[i] = Math.tanh(k * ((i / (n - 1)) * 2 - 1)) / norm;
  return c;
}
/** MAIN OUT knob (0..1) to master gain; 0.8 is unity. */
export const mainOutGain = (v) => clamp01(v) * 1.25;

// ── master meter: scale labels 0 -6 -12 -18 -30 -50, evenly spaced ──
export const METER_TICKS = [0, -6, -12, -18, -30, -50];
/** dB to 0..1 bar height along the (piecewise linear) scale; below -50 dB is 0. */
export function dbToMeterFrac(db) {
  if (!Number.isFinite(db) || db <= METER_TICKS[METER_TICKS.length - 1]) return 0;
  if (db >= 0) return 1;
  for (let i = 0; i < METER_TICKS.length - 1; i += 1) {
    const hi = METER_TICKS[i];
    const lo = METER_TICKS[i + 1];
    if (db <= hi && db >= lo) return 1 - (i + (hi - db) / (hi - lo)) / (METER_TICKS.length - 1);
  }
  return 0;
}
export const peakToMeterFrac = (peak) => (peak > 0 ? dbToMeterFrac(20 * Math.log10(peak)) : 0);
/** Peak |sample| of a time-domain block. */
export function blockPeak(data) {
  let m = 0;
  for (let i = 0; i < data.length; i += 1) {
    const a = Math.abs(data[i]);
    if (a > m) m = a;
  }
  return m;
}
