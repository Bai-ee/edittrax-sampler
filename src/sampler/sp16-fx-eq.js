// SP-16 FX playback, EQ group: 2BAND EQ (stock), PARAM EQ and CHAN EQ (EMBER page 2). Biquads in series, no mix knob (the spec has none).
// Frequencies on the 0..1000 knob: 20 Hz x 1000^(v/1000) (spec). CHAN EQ knob curves are musical defaults (table in sp16-fx-play.js).

import { clamp, has, setVal, num, dbToGain, logMap, hz } from './sp16-fx-common.js';
import { rateOf } from './sp16-audio-helpers.js';

const EQ_TYPE = { FilterTypeLowShelving: 'lowshelf', FilterTypeHighShelving: 'highshelf', FilterTypePeaking: 'peaking', FilterTypeLowPass: 'lowpass',
  FilterTypeHighPass: 'highpass' };
/** Web Audio reads Q as dB of resonance on low-pass / high-pass: a linear Q of 0.707 is -3 dB. */
const qFor = (type, q) => (type === 'lowpass' || type === 'highpass' ? 20 * Math.log10(Math.max(0.1, q)) : Math.max(0.1, q));

/**
 * Web Audio's shelving biquads ignore Q (fixed slope, about Q 0.707). A shelf with another Q is built as an RBJ cookbook shelf in an IIRFilterNode
 * (coefficients fixed: an edit rebuilds the unit). Returns null when the context has no IIR node or Q is at the built-in slope.
 */
function shelfWithQ(ctx, type, freq, gainDb, q) {
  if ((type !== 'lowshelf' && type !== 'highshelf') || !has(ctx, 'createIIRFilter') || Math.abs(q - 0.707) < 0.02) return null;
  const sr = rateOf(ctx);
  const A = 10 ** (gainDb / 40);
  const w = (2 * Math.PI * clamp(freq, 10, sr * 0.45)) / sr;
  const cw = Math.cos(w); const alpha = Math.sin(w) / (2 * Math.max(0.1, q)); const k = 2 * Math.sqrt(A) * alpha;
  const lo = type === 'lowshelf';
  const sgn = lo ? 1 : -1;
  const b0 = A * ((A + 1) - sgn * (A - 1) * cw + k);
  const b1 = sgn * 2 * A * ((A - 1) - sgn * (A + 1) * cw);
  const b2 = A * ((A + 1) - sgn * (A - 1) * cw - k);
  const a0 = (A + 1) + sgn * (A - 1) * cw + k;
  const a1 = -sgn * 2 * ((A - 1) + sgn * (A + 1) * cw);
  const a2 = (A + 1) + sgn * (A - 1) * cw - k;
  try { return ctx.createIIRFilter([b0 / a0, b1 / a0, b2 / a0], [1, a1 / a0, a2 / a0]); } catch { return null; }
}

function band(ctx, type, freq, gainDb, q) {
  const iir = shelfWithQ(ctx, type, freq, gainDb, q);
  if (iir) return iir;
  const f = ctx.createBiquadFilter();
  f.type = type;
  setVal(f.frequency, freq);
  setVal(f.gain, gainDb);
  setVal(f.Q, qFor(type, q));
  return f;
}

function series(nodes) {
  for (let i = 0; i + 1 < nodes.length; i += 1) nodes[i].connect(nodes[i + 1]);
  return { input: nodes[0], output: nodes[nodes.length - 1] };
}

/** 2BAND EQ: B1 / B2 = TYPE (bType1 / bType2), FREQ, GAIN -30..15 dB, Q x0.1. */
export function eq2Unit(ctx, st) {
  if (!has(ctx, 'createBiquadFilter')) return null;
  const v = st.values;
  const t1 = EQ_TYPE[st.t1] || 'lowshelf';
  const t2 = EQ_TYPE[st.t2] || 'highshelf';
  const b1 = band(ctx, t1, hz(num(v[0], 566), ctx), num(v[1], 0), num(v[2], 7) / 10);
  const b2 = band(ctx, t2, hz(num(v[3], 566), ctx), num(v[4], 0), num(v[5], 7) / 10);
  return { ...series([b1, b2]), params: { b1Freq: b1.frequency, b1Gain: b1.gain, b1Q: b1.Q, b2Freq: b2.frequency, b2Gain: b2.gain, b2Q: b2.Q } };
}

/** PARAM EQ (EMBER): four peaking bands; FREQ (0..1000 knob), GAIN x0.1 dB, Q x0.1. Bands 3-4 live in sp16Params (values 6..11). */
export function paramEqUnit(ctx, st) {
  if (!has(ctx, 'createBiquadFilter')) return null;
  const v = st.values;
  const defs = [[233, 7], [466, 10], [667, 10], [867, 7]];
  const bands = defs.map(([f, q], i) => band(ctx, 'peaking', hz(num(v[i * 3], f), ctx), num(v[i * 3 + 1], 0) / 10, num(v[i * 3 + 2], q) / 10));
  const params = {};
  bands.forEach((b, i) => { params[`b${i + 1}Freq`] = b.frequency; params[`b${i + 1}Gain`] = b.gain; params[`b${i + 1}Q`] = b.Q; });
  return { ...series(bands), params };
}

/**
 * CHAN EQ (EMBER) knob curves (0..100 knobs, musical defaults): LO CUT 0 = off, else high-pass 20..500 Hz; HI CUT 100 = off, else low-pass 1..20 kHz;
 * LO FRQ low shelf 50..500 Hz; MID FRQ peak 200 Hz..8 kHz; MID Q 0.3..8; HI FRQ high shelf 1.5..16 kHz; gains x0.1 dB. Flat (spec defaults, no cut,
 * all gains 0) = null.
 */
export function chanEqUnit(ctx, st) {
  if (!has(ctx, 'createBiquadFilter') || !has(ctx, 'createGain')) return null;
  const v = st.values;
  const loCut = num(v[0], 0); const hiCut = num(v[6], 100);
  const gains = [v[1], v[3], v[4], v[5]].map((g) => num(g, 0) / 10);
  if (loCut <= 0 && hiCut >= 100 && gains.every((g) => g === 0)) return null; // flat = bit-exact bypass
  const nodes = [];
  if (loCut > 0) nodes.push(band(ctx, 'highpass', logMap(loCut / 100, 20, 500), 0, 0.707));
  const lo = band(ctx, 'lowshelf', logMap(num(v[7], 50) / 100, 50, 500), gains[0], 0.707);
  const mid = band(ctx, 'peaking', logMap(num(v[2], 50) / 100, 200, 8000), gains[1], logMap(num(v[8], 50) / 100, 0.3, 8));
  const hi = band(ctx, 'highshelf', logMap(num(v[9], 75) / 100, 1500, 16000), gains[2], 0.707);
  nodes.push(lo, mid, hi);
  if (hiCut < 100) nodes.push(band(ctx, 'lowpass', logMap(hiCut / 100, 1000, 20000), 0, 0.707));
  const out = ctx.createGain(); setVal(out.gain, dbToGain(clamp(gains[3], -15, 15)));
  nodes.push(out);
  return { ...series(nodes), params: { lowGain: lo.gain, midGain: mid.gain, midFreq: mid.frequency, midQ: mid.Q, hiGain: hi.gain, out: out.gain } };
}
