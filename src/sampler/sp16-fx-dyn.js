// SP-16 FX playback, dynamics group: COMPRESSOR, DUCKER (stock) and LIMITER, TRANSIENT, AUTO WAH (EMBER page 2). Web Audio built-ins only:
// DynamicsCompressor for the compressors, and an envelope follower (|x| -> low-pass) driving AudioParams for the ducker, transient shaper and auto wah.
// Mappings the docs do not give are musical defaults, listed in the table in sp16-fx-play.js.

import { clamp, has, setVal, pct, num, dbToGain, logMap, mixAlways, follower, smoothHzOf, curveOf } from './sp16-fx-common.js';

/** Compressor ATTACK index 1..1019 -> seconds (spec: index <= 20 = x0.05 ms, else index - 19 ms). */
export const compAttackS = (idx) => { const i = clamp(Math.round(num(idx, 1)), 1, 1019); return i <= 20 ? (i * 0.05) / 1000 : (i - 19) / 1000; };
const SOFT_KNEE_DB = 10;

/**
 * COMP: THRESH dB, RATIO x0.1 (Web Audio caps at 20:1), ATTACK index, RELEASE ms (capped at 1 s), GAIN = make-up dB, MIX; KNEE hard 0 / soft 10 dB.
 * DETECT RMS (approximate): the detector averages, so attack and release are at least 10 ms / 50 ms and the knee widens 3 dB. LOOK AHEAD (bSync,
 * approximate): the gain reduction lands before the transient, played as a quarter of the attack time. Both laws UNVERIFIED.
 */
export function compressorUnit(ctx, st) {
  if (!has(ctx, 'createDynamicsCompressor')) return null;
  const v = st.values;
  const c = ctx.createDynamicsCompressor();
  setVal(c.threshold, clamp(num(v[0], 0), -52, 0));
  setVal(c.ratio, clamp(num(v[1], 10) / 10, 1, 20));
  const rms = st.t2 === 'LevelDetectRMS';
  let attack = compAttackS(v[2]);
  if (rms) attack = Math.max(attack, 0.01);
  if (st.sync) attack /= 4; // LOOK AHEAD
  setVal(c.attack, clamp(attack, 0, 1));
  setVal(c.release, clamp(Math.max(num(v[3], 10) / 1000, rms ? 0.05 : 0), 0, 1));
  setVal(c.knee, (st.t1 === 'CompressorKneeSoft' ? SOFT_KNEE_DB : 0) + (rms ? 3 : 0));
  const makeup = ctx.createGain(); setVal(makeup.gain, dbToGain(clamp(num(v[4], 0), 0, 50)));
  c.connect(makeup);
  const unit = mixAlways(ctx, c, makeup, pct(num(v[5], 100)));
  unit.params = { ...unit.params, thresh: c.threshold, ratio: c.ratio, attack: c.attack, release: c.release, gain: makeup.gain };
  return unit;
}

/** LIMITER (EMBER): GAIN 0..24 dB in, CEILING x0.1 dB, RELEASE ms. A 20:1 hard-knee compressor at the ceiling, then a hard clip at the ceiling. */
export function limiterUnit(ctx, st) {
  if (!has(ctx, 'createDynamicsCompressor') || !has(ctx, 'createWaveShaper')) return null;
  const v = st.values;
  const ceilDb = clamp(num(v[1], -30) / 10, -12, 0);
  const pre = ctx.createGain(); setVal(pre.gain, dbToGain(clamp(num(v[0], 0), 0, 24)));
  const c = ctx.createDynamicsCompressor();
  setVal(c.threshold, ceilDb);
  setVal(c.ratio, 20);
  setVal(c.knee, 0);
  setVal(c.attack, 0.001);
  setVal(c.release, clamp(num(v[2], 100) / 1000, 0.005, 1));
  const up = ctx.createGain(); setVal(up.gain, 1 / dbToGain(ceilDb));
  const clip = ctx.createWaveShaper(); clip.curve = new Float32Array([-1, 1]); // beyond +-1 the shaper holds the ends: a hard clip
  const down = ctx.createGain(); setVal(down.gain, dbToGain(ceilDb));
  pre.connect(c); c.connect(up); up.connect(clip); clip.connect(down);
  return { input: pre, output: down, params: { gain: pre.gain, release: c.release, threshold: c.threshold } };
}

/** Ducker source track index (0..15) of `t1` ('SourceTrack1'..'SourceTrack16'), or -1 (none). */
const duckerSource = (t1) => { const m = /^SourceTrack(\d+)$/.exec(t1 || ''); return m ? Number(m[1]) - 1 : -1; };

/**
 * DUCKER: the SOURCE track's signal (opts.keyOf(track) = a node carrying it) pumps this track's level down by DEPTH %. ATTACK / RELEASE (x0.1 ms) set
 * one follower smoothing time (max(attack, release / 3)). Full depth is reached at about -12 dBFS of source. CURVE (attack, 0..127, 64 = linear)
 * bends the level-to-duck curve (below 64 ducks early, above late); release CURVE scales the release smoothing x0.5..x2. Curve laws UNVERIFIED;
 * SYNC is stored only (what the unit syncs is unknown).
 * Passes through (null) without a source or without the key.
 */
export function duckerUnit(ctx, st, spec, { keyOf } = {}) {
  const src = duckerSource(st.t1);
  const key = src >= 0 && typeof keyOf === 'function' ? keyOf(src) : null;
  if (!key || !has(ctx, 'createWaveShaper')) return null;
  const v = st.values;
  const attack = num(v[0], 300) / 10000;
  const release = num(v[2], 3000) / 10000;
  const depth = pct(num(v[5], 100));
  const relScale = 2 ** ((num(v[3], 64) - 64) / 64);
  const env = follower(ctx, smoothHzOf(Math.max(attack, (release * relScale) / 3)));
  if (!env) return null;
  const amount = ctx.createWaveShaper();
  const bend = 2 ** ((num(v[1], 64) - 64) / 32); // exponent 0.25..~4: 1 at 64 (the curve of before)
  amount.curve = curveOf((x) => -depth * (clamp(x * 4, 0, 1) ** bend));
  const g = ctx.createGain(); setVal(g.gain, 1);
  key.connect(env.input); env.output.connect(amount); amount.connect(g.gain);
  const unit = { input: g, output: g, params: { smooth: env.smooth, level: g.gain } };
  unit.keyLink = { from: key, to: env.input };
  return unit;
}

/**
 * TRANSIENT (EMBER): ATTACK / SUSTAIN -100..100, SPEED 0..100 (faster followers), OUT GAIN x0.1 dB, MIX, CLIP 0/1.
 * gain = 1 + ATTACK x 4 x (fast env - slow env) + SUSTAIN x 2 x slow env, bounded to 0.05..4.
 */
export function transientUnit(ctx, st) {
  if (!has(ctx, 'createWaveShaper') || !has(ctx, 'createBiquadFilter')) return null;
  const v = st.values;
  const speed = pct(num(v[2], 50));
  const fast = follower(ctx, smoothHzOf(logMap(1 - speed, 0.002, 0.01)));
  const slow = follower(ctx, smoothHzOf(logMap(1 - speed, 0.04, 0.4)));
  const atk = clamp(num(v[0], 0), -100, 100) / 100;
  const sus = clamp(num(v[1], 0), -100, 100) / 100;
  const vca = ctx.createGain(); setVal(vca.gain, 1);
  const ctl = ctx.createGain(); setVal(ctl.gain, 0.25); // control sum / 4 into the bounding curve (shaper input range +-1)
  const fastAmt = ctx.createGain(); setVal(fastAmt.gain, atk * 4);
  const slowAmt = ctx.createGain(); setVal(slowAmt.gain, -atk * 4 + sus * 2);
  const bound = ctx.createWaveShaper(); bound.curve = curveOf((x) => clamp(x * 4, -0.95, 3));
  const input = ctx.createGain();
  input.connect(fast.input); input.connect(slow.input); input.connect(vca);
  fast.output.connect(fastAmt);
  slow.output.connect(slowAmt);
  fastAmt.connect(ctl);
  slowAmt.connect(ctl);
  ctl.connect(bound);
  bound.connect(vca.gain);
  let tail = vca;
  if (num(v[5], 0) >= 1) {
    const clip = ctx.createWaveShaper();
    clip.curve = new Float32Array([-1, 1]);
    vca.connect(clip);
    tail = clip;
  }
  const out = ctx.createGain(); setVal(out.gain, dbToGain(clamp(num(v[3], 0) / 10, -15, 15)));
  tail.connect(out);
  const unit = mixAlways(ctx, input, out, pct(num(v[4], 100)));
  unit.params = { ...unit.params, attack: fastAmt.gain, sustain: slowAmt.gain, out: out.gain };
  return unit;
}

/**
 * AUTO WAH (EMBER): band-pass whose centre (FREQ 200 Hz..2 kHz, log) opens by up to RANGE x 3 oct as the input envelope (x SENS) rises; RESO = Q
 * 0.7..10; MIX.
 */
export function autoWahUnit(ctx, st) {
  if (!has(ctx, 'createWaveShaper') || !has(ctx, 'createBiquadFilter')) return null;
  const v = st.values;
  const bp = ctx.createBiquadFilter(); bp.type = 'bandpass';
  setVal(bp.frequency, logMap(pct(num(v[1], 30)), 200, 2000));
  setVal(bp.Q, logMap(pct(num(v[3], 50)), 0.7, 10));
  const env = follower(ctx, smoothHzOf(0.02));
  const sens = ctx.createGain(); setVal(sens.gain, pct(num(v[0], 50)) * 8);
  const rangeCents = pct(num(v[2], 70)) * 3600;
  const sweep = ctx.createWaveShaper(); sweep.curve = curveOf((x) => clamp(x, 0, 1) * rangeCents);
  const input = ctx.createGain();
  input.connect(bp);
  input.connect(env.input);
  env.output.connect(sens);
  sens.connect(sweep);
  sweep.connect(bp.detune);
  const unit = mixAlways(ctx, input, bp, pct(num(v[5], 100)));
  unit.params = { ...unit.params, freq: bp.frequency, reso: bp.Q, sens: sens.gain };
  return unit;
}
