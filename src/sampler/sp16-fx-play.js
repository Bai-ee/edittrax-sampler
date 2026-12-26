// SP-16 FX playback. Web Audio built-ins only, no libraries. APPROXIMATE: every stock and EMBER effect type plays, with the spec's ranges;
// curves the allowed docs do not give are musical defaults, all listed in the table below. Output routing (OUT 3-8) is data only: the preview plays
// through MAIN.
// Builders live per group: sp16-fx-mod.js (modulation), sp16-fx-dyn.js (dynamics), sp16-fx-eq.js (EQ), sp16-fx-color.js (tape, plate, LoFi REDUCTION);
// shared helpers in sp16-fx-common.js, tempo ladders + the FX page SYNC text in sp16-fx-sync.js. A builder returns null when the context lacks a node it needs.
//
// MAPPING TABLE (doc = spec / EMBER manual text; default = chosen musical default, UNVERIFIED on the unit; ladder = sp16-fx-sync.js)
//   type              params -> sound                                                                                    confidence
//   FILTER            biquad LP/HP/BP; SLOPE 1 = one pole (IIR), 2 = biquad, 4 / *24 = two biquads; CUTOFF doc; Q 0.5+RESO/10; GAIN out dB; GLIDE stored only
//   DELAY (ins/bus)   TIME ms doc; SYNC 6-step DELAY_SYNC_BEATS (bus: 8-step); FDBK x0.92, HI CUT 1k*16^x; bus LO CUT, SPREAD    bus extras default
//   DISTORTION        tanh drive 1..13, TONE low-pass; LO / HI FREQ band-limit the drive; DYNAMIC = envelope adds drive  band + DYNAMIC default
//   LOFI              PREAMP dB doc, BITS staircase doc; REDUCE 127 = off, else hold at 1 kHz*44.1^(v/127) (default)      REDUCE curve default
//                     FILTER bType1 + CUTOFF/RESO, POSITION PRE (before preamp) / POST (after bits) - filter order of bType1 UNVERIFIED (spec)
//   BUS REVERB        noise impulse 0.3..3.5 s by REV TIME x ROOM, DAMP; PRE DLY 0..200 ms; SPREAD = R Haas 0..20 ms      ROOM/PRE/SPREAD default
//   CHORUS            RATE 0.1..10 Hz doc; SYNC 10-step CHORUS_SYNC_CYCLE; WIDTH = +-4 ms sweep; DELAY 1..10 ms doc;     ranges doc, depth default
//                     PHASE = R LFO offset deg (stereo)
//   FLANGER           RATE 0.01..1 Hz doc; SYNC 7-step FLANGER_SYNC_CYCLE; WIDTH = +-2 ms; DELAY 0.1..7 ms doc; FDBK x0.95  ranges doc, depth default
//   PHASER            6 all-pass, RATE 0.01..10 Hz doc; SYNC 12-step SLOW_SYNC_CYCLE; WIDTH +-2 oct; FREQ 150 Hz..3 kHz;   default; PHASE > 0 = stereo
//                     FDBK x0.9
//   2BAND EQ          biquad types doc, FREQ doc, GAIN dB doc, Q x0.1 doc (LP/HP Q -> dB)                                doc
//   COMP              THRESH doc, RATIO x0.1 (cap 20:1), ATTACK index doc, RELEASE ms (cap 1 s), make-up GAIN, KNEE soft = 10 dB  doc; DETECT RMS /
//                     LOOKAHD default
//   DUCKER            sidechain = SOURCE track (keyOf); follower smoothing max(ATTACK, RELEASE/3); full DEPTH at ~-12 dBFS key  default; CURVEs bend,
//                     SYNC stored only
//   REVERB (EMBER)    PRE 0..200 ms, ROOM x DECAY -> impulse length, DAMP, TONE low-pass 1.5..18 kHz                     default
//   TAPE ECHO         FREE 10..2950 ms doc; SYNC 8-step TAPE_SYNC_BEATS; FDBK x0.95 via TONE LP 0.8..12 kHz + DRIVE tanh;     FREE doc, rest default
//                     FLUTTER = wow 0.7 Hz + flutter 6 Hz up to +-3 ms
//   RING MOD          carrier 20*250^(v/100) Hz doc; DEPTH = carrier sweep +-1 oct, RATE (tremolo law; SYNC TREM_SYNC_CYCLE)  FREQ doc, rest default
//   TREMOLO           RATE FREE 0.05*400^(v/100) Hz doc; SYNC 8-step TREM_SYNC_CYCLE (doc: 8 values); DEPTH gain dip; SHAPE  FREE doc, rest default
//                     sine -> square; PHASE = LFO start
//   AUTO PAN          RATE as Tremolo; DEPTH = full L-R swing; SHAPE as Tremolo                                           default
//   AUTO WAH          band-pass 200 Hz..2 kHz, + up to RANGE*3 oct by envelope*SENS, Q 0.7..10                           default
//   LIMITER           GAIN 0..24 dB doc, CEILING x0.1 dB doc (20:1 comp + hard clip at ceiling), RELEASE ms doc            doc ranges, law default
//   CHAN EQ           HP 20..500 Hz (0 off), LP 1..20 kHz (100 off), shelves 50..500 Hz / 1.5..16 kHz, mid 200 Hz..8 kHz,   default; flat = bypass (doc)
//                     Q 0.3..8; gains x0.1 dB doc
//   PARAM EQ          4 peaking bands, FREQ doc, GAIN x0.1 dB doc, Q x0.1 doc                                            doc
//   TRANSIENT         gain = 1 + ATTACK*4*(fast-slow env) + SUSTAIN*2*slow env, SPEED sets follower times, OUT GAIN, CLIP   default
// Synced RATE / TIME units carry setBpm(bpm, when): a tempo change retimes the running LFO / line without a rebuild.
// Also: per-track send level into the shared SEND bus and the MASTER bus effect between the master gain and the output chain.

import { fxSpec, SEND_MAX, sendReturnGain } from './sp16-fx.js';
import { clamp, hz, has, setVal, pct, mixed, dbToGain, logMap, follower, smoothHzOf, curveOf, stereoGain } from './sp16-fx-common.js';
import { rateOf, tanhCurve } from './sp16-audio-helpers.js';
import { DELAY_SYNC_BEATS, BUS_DELAY_SYNC_BEATS, syncDelayBeats, ladderPick, FALLBACK_BPM } from './sp16-fx-sync.js';
import { chorusUnit, flangerUnit, phaserUnit, tremoloUnit, autoPanUnit, ringModUnit } from './sp16-fx-mod.js';
import { compressorUnit, limiterUnit, duckerUnit, transientUnit, autoWahUnit } from './sp16-fx-dyn.js';
import { eq2Unit, paramEqUnit, chanEqUnit } from './sp16-fx-eq.js';
import { tapeEchoUnit, plateUnit, lofiRateHz, reduceStage } from './sp16-fx-color.js';
import { applyLfo, lfoTarget } from './sp16-lfo.js';

export { DELAY_SYNC_BEATS, syncDelayBeats };
export { preloadFxWorklets } from './sp16-fx-color.js';
export { fxSyncValueText } from './sp16-fx-sync.js';

/** One-pole low / high-pass (6 dB/oct) at `fc` as an IIRFilterNode (bilinear), or null when the context has none. */
function onePole(ctx, type, fc) {
  if (!has(ctx, 'createIIRFilter') || type === 'bandpass') return null;
  const k = Math.tan((Math.PI * clamp(fc, 10, rateOf(ctx) * 0.45)) / rateOf(ctx));
  const a1 = (k - 1) / (k + 1);
  const ff = type === 'lowpass' ? [k / (1 + k), k / (1 + k)] : [1 / (1 + k), -1 / (1 + k)];
  try { return ctx.createIIRFilter(ff, [1, a1]); } catch { return null; }
}

/**
 * FILTER: TYPE LP / HP / BP; SLOPE FilterOrder1 = one pole (6 dB/oct, IIR), FilterOrder2 = one biquad, FilterOrder4 or a *24 TYPE = two biquads
 * in series; CUTOFF knob law (spec), RESO = Q (dB on LP/HP) 0.5 + RESO / 10; GAIN -30..15 dB = output level; MIX. GLIDE is stored only:
 * an edit rebuilds the strip, so there is no running cutoff to glide (UNVERIFIED what the unit glides).
 */
function filterUnit(ctx, st) {
  if (!has(ctx, 'createBiquadFilter')) return null;
  const kind = String(st.t1 || '').replace('FilterType', '').replace(/24$/, '');
  const type = { LowPass: 'lowpass', HighPass: 'highpass', BandPass: 'bandpass' }[kind];
  if (!type) return null; // FilterTypeOff
  const fc = hz(st.values[0], ctx);
  const q = clamp(0.5 + (st.values[2] ?? 7) / 10, 0.5, 20);
  const steep = /24$/.test(String(st.t1)) || st.t2 === 'FilterOrder4';
  const pole = !steep && st.t2 === 'FilterOrder1' ? onePole(ctx, type, fc) : null;
  const stages = [];
  if (pole) stages.push(pole);
  else {
    for (let i = 0; i < (steep ? 2 : 1); i += 1) {
      const f = ctx.createBiquadFilter(); f.type = type;
      setVal(f.frequency, fc); setVal(f.Q, q);
      stages.push(f);
    }
  }
  for (let i = 0; i + 1 < stages.length; i += 1) stages[i].connect(stages[i + 1]);
  let tail = stages[stages.length - 1];
  const gainDb = clamp(st.values[1] ?? 0, -30, 15);
  let out = null;
  if (gainDb !== 0 && has(ctx, 'createGain')) {
    out = ctx.createGain();
    setVal(out.gain, dbToGain(gainDb));
    tail.connect(out);
    tail = out;
  }
  const unit = mixed(ctx, stages[0], tail, pct(st.values[5] ?? 100));
  const bq = stages.filter((n) => n.frequency);
  if (bq.length) unit.params = { ...(unit.params || {}), cutoff: bq.map((n) => n.frequency), reso: bq.map((n) => n.Q), ...(out ? { gain: out.gain } : {}) };
  return unit;
}

// SYNC ON delay TIME: the stored double holds a 6-position switch (every synced InsertDelay in real unit data sits on 0, 0.2, 0.4, 0.6, 0.8 or 1),
// position i = DELAY_SYNC_BEATS[i] beats (sp16-fx-sync.js). The bus Delay has 8 positions (unit data sits on k / 7): BUS_DELAY_SYNC_BEATS.
const tempoSynced = (st, spec) => !!st.sync && spec.id !== 'TapeEcho';

/** Delay time in seconds. Synced: the division of 60 / `bpm` (FALLBACK_BPM when no tempo is given); free: the stored time. */
export function delayTimeS(st, spec, bpm) {
  if (tempoSynced(st, spec)) {
    const beats = spec.id === 'Delay' ? ladderPick(BUS_DELAY_SYNC_BEATS, st.x?.[0]) : syncDelayBeats(st.x?.[0]);
    return clamp((beats * 60) / (bpm > 0 ? bpm : FALLBACK_BPM), 0.001, 4);
  }
  if (spec.id === 'TapeEcho') return (10 + pct(st.values[0]) * 2940) / 1000; // FREE = 10..2950 ms
  return clamp((st.values[0] ?? 500) / 1000, 0.01, 4);
}

function delayUnit(ctx, st, spec, { bpm } = {}) {
  if (!has(ctx, 'createDelay') || !has(ctx, 'createGain')) return null;
  const d = ctx.createDelay(4);
  setVal(d.delayTime, delayTimeS(st, spec, bpm));
  const fb = ctx.createGain(); setVal(fb.gain, clamp(pct(st.values[1]) * 0.92, 0, 0.92));
  d.connect(fb); fb.connect(d);
  let wetOut = d;
  if (has(ctx, 'createBiquadFilter') && spec.id !== 'TapeEcho') { // HI CUT 0..100 (100 = open)
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; setVal(lp.frequency, 1000 * (16 ** pct(st.values[2] ?? 100)));
    d.connect(lp); wetOut = lp;
    const loCut = spec.bus ? (st.values[3] ?? 0) : 0; // bus Delay LO CUT 0..100 (0 = open): high-pass 20 Hz..2 kHz (log, UNVERIFIED)
    if (loCut > 0) {
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      setVal(hp.frequency, logMap(loCut / 100, 20, 2000));
      wetOut.connect(hp);
      wetOut = hp;
    }
  }
  if (spec.bus) wetOut = spreadStage(ctx, wetOut, pct(st.values[4] ?? 0)); // bus Delay SPREAD
  const mixIndex = 5;
  const unit = mixed(ctx, d, wetOut, pct(st.values[mixIndex] ?? 50));
  if (tempoSynced(st, spec)) {
    let at = bpm > 0 ? bpm : FALLBACK_BPM;
    // A tempo change retimes the running line at audio time `when` (no rebuild, so the tail and the feedback keep ringing). Same tempo = no event.
    unit.setBpm = (next, when = 0) => {
      if (!(next > 0) || next === at) return;
      at = next;
      const v = delayTimeS(st, spec, next);
      const t = Math.max(when, ctx.currentTime || 0);
      if (typeof d.delayTime?.setValueAtTime === 'function') d.delayTime.setValueAtTime(v, t); else setVal(d.delayTime, v);
    };
  }
  return unit;
}

const driveCurve = (k) => tanhCurve(k, 1024);

/**
 * SPREAD (bus Delay / Reverb): the wet signal's right channel runs up to 20 ms later than the left (Haas widening, UNVERIFIED law). 0 = no nodes.
 * Returns the new wet tail.
 */
function spreadStage(ctx, from, spread) {
  if (!(spread > 0) || !has(ctx, 'createChannelSplitter') || !has(ctx, 'createChannelMerger') || !has(ctx, 'createDelay')) return from;
  const split = ctx.createChannelSplitter(2);
  const merge = ctx.createChannelMerger(2);
  const d = ctx.createDelay(0.05); setVal(d.delayTime, spread * 0.02);
  const up = stereoGain(ctx);
  from.connect(up);
  up.connect(split);
  split.connect(merge, 0, 0);
  split.connect(d, 1);
  d.connect(merge, 0, 1);
  return merge;
}

/**
 * DISTORTION: LO FREQ (high-pass) and HI FREQ (low-pass) band-limit what is driven (knob law of the EQ, UNVERIFIED), DRIVE tanh 1..13, DYNAMIC 0..100 =
 * louder input drives harder (an envelope follower adds pre-gain; quiet parts drive less), TONE low-pass after, MIX. Defaults add no band or follower nodes.
 */
function driveUnit(ctx, st) {
  if (!has(ctx, 'createWaveShaper')) return null;
  const s = ctx.createWaveShaper();
  s.curve = driveCurve(1 + pct(st.values[0]) * 12);
  const chain = [];
  const lo = st.values[2] ?? 0; const hi = st.values[3] ?? 1000;
  if (has(ctx, 'createBiquadFilter')) {
    if (lo > 0) {
      const f = ctx.createBiquadFilter();
      f.type = 'highpass';
      setVal(f.frequency, hz(lo, ctx));
      chain.push(f);
    }
    if (hi < 1000) {
      const f = ctx.createBiquadFilter();
      f.type = 'lowpass';
      setVal(f.frequency, hz(hi, ctx));
      chain.push(f);
    }
  }
  const dyn = pct(st.values[4] ?? 0);
  const env = dyn > 0 && has(ctx, 'createGain') ? follower(ctx, smoothHzOf(0.015)) : null;
  let vca = null;
  if (env) {
    if (!chain.length) chain.push(ctx.createGain()); // a head node for the follower to listen to
    vca = ctx.createGain(); setVal(vca.gain, 1 - dyn * 0.7); // quiet parts drive less, the envelope adds up to +dyn x 3
    const amt = ctx.createWaveShaper(); amt.curve = curveOf((x) => clamp(x, 0, 1) * dyn * 3);
    chain[chain.length - 1].connect(env.input); env.output.connect(amt); amt.connect(vca.gain);
    chain.push(vca);
  }
  chain.push(s);
  for (let i = 0; i + 1 < chain.length; i += 1) chain[i].connect(chain[i + 1]);
  let out = s;
  if (has(ctx, 'createBiquadFilter')) {
    const tone = ctx.createBiquadFilter();
    tone.type = 'lowpass';
    setVal(tone.frequency, hz(st.values[1] ?? 1000, ctx));
    s.connect(tone);
    out = tone;
  }
  const unit = mixed(ctx, chain[0], out, pct(st.values[5] ?? 100));
  if (vca) unit.params = { ...(unit.params || {}), dynamic: vca.gain };
  return unit;
}

function crushCurve(bits) {
  const levels = 2 ** clamp(bits, 1, 16);
  const n = 2048;
  const curve = new Float32Array(n);
  for (let i = 0; i < n; i += 1) { const x = (i / (n - 1)) * 2 - 1; curve[i] = Math.round(x * (levels / 2)) / (levels / 2); }
  return curve;
}

/** A bounded curve for the safety stages: linear to 0.8, then a smooth bend to 1.0; the WaveShaper clamps any input beyond +-1 to the ends. */
export function softClipCurve() {
  const n = 2048;
  const curve = new Float32Array(n);
  for (let i = 0; i < n; i += 1) {
    const x = (i / (n - 1)) * 2 - 1;
    const a = Math.abs(x);
    curve[i] = Math.sign(x) * (a <= 0.8 ? a : 0.8 + 0.2 * Math.tanh((a - 0.8) / 0.2));
  }
  return curve;
}

const LOFI_FILTER = { FilterTypeLowPass: 'lowpass', FilterTypeHighPass: 'highpass', FilterTypeBandPass: 'bandpass' };

/**
 * LoFi: PREAMP -> [REDUCTION sample-and-hold] -> BITS staircase, MIX. FILTER (bType1, CUTOFF, RESO) sits PRE (before the preamp) or POST (after the bits).
 * REDUCTION 127 and FILTER Off add no nodes, so those settings build exactly the graph they did before REDUCTION was played.
 */
function bitcrushUnit(ctx, st) {
  if (!has(ctx, 'createWaveShaper') || !has(ctx, 'createGain')) return null;
  const pre = ctx.createGain(); setVal(pre.gain, dbToGain(st.values[0] ?? 0));
  const s = ctx.createWaveShaper();
  const bits = st.values[2] ?? 17;
  s.curve = bits >= 17 ? softClipCurve() : crushCurve(bits); // always a bounded curve: PREAMP up to +42 dB can never leave [-1, 1]
  const rate = lofiRateHz(st.values[1]);
  const red = rate ? reduceStage(ctx, rate) : null;
  if (red) { pre.connect(red.node); red.node.connect(s); } else pre.connect(s);
  let head = pre; let tail = s;
  const ft = LOFI_FILTER[st.t1];
  if (ft && has(ctx, 'createBiquadFilter')) {
    const f = ctx.createBiquadFilter(); f.type = ft;
    setVal(f.frequency, hz(st.values[3] ?? 566, ctx)); setVal(f.Q, clamp(0.5 + (st.values[4] ?? 7) / 10, 0.5, 20));
    if (st.t2 === 'FilterPositionPre') {
      f.connect(pre);
      head = f;
    } else { s.connect(f); tail = f; }
  }
  const unit = mixed(ctx, head, tail, pct(st.values[5] ?? 100));
  if (red) unit.params = { ...(unit.params || {}), reduce: red.param };
  return unit;
}

/** A generated impulse response: stereo noise with an exponential decay (deterministic, so the same setting always sounds the same). */
const impulses = new WeakMap(); // ctx -> Map(quantised length + damping -> buffer): a value press does not rebuild a noise buffer
export function impulseBuffer(ctx, seconds, damping = 0) {
  const qs = Math.round(clamp(seconds, 0.1, 5) * 10) / 10;
  const qd = Math.round(clamp(damping, 0, 1) * 20) / 20;
  const cache = impulses.get(ctx) || new Map();
  impulses.set(ctx, cache);
  const key = `${qs}|${qd}`;
  if (!cache.has(key)) cache.set(key, makeImpulse(ctx, qs, qd));
  return cache.get(key);
}

function makeImpulse(ctx, seconds, damping) {
  const sr = rateOf(ctx);
  const len = Math.max(1, Math.floor(sr * clamp(seconds, 0.1, 5)));
  const buf = ctx.createBuffer(2, len, sr);
  let seed = 22695477;
  for (let c = 0; c < 2; c += 1) {
    const data = buf.getChannelData(c);
    let lp = 0;
    for (let i = 0; i < len; i += 1) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      const noise = (seed / 0xffffffff) * 2 - 1;
      lp += (noise - lp) * (1 - damping * 0.9); // damping: a one-pole low-pass on the noise
      data[i] = lp * ((1 - i / len) ** 3);
    }
  }
  return buf;
}

/**
 * Bus REVERB: noise impulse 0.3..3.5 s by REV TIME x ROOM (0.6..1.4, 50 = x1), DAMP; PRE DLY 0..100 = 0..200 ms; SPREAD = right-channel Haas offset; MIX.
 * ROOM / PRE DLY / SPREAD laws UNVERIFIED; their defaults build the graph of before.
 */
function reverbUnit(ctx, st, spec) {
  if (!has(ctx, 'createConvolver') || !has(ctx, 'createBuffer')) return null;
  const conv = ctx.createConvolver(); // insert plate and bus Reverb share the positions: 2 = DECAY / REV TIME, 3 = DAMPING, 5 = MIX
  const room = spec.bus ? 0.6 + 0.8 * clamp((st.values[1] ?? 50) / 100, 0, 1) : 1; // 50 = x1
  conv.buffer = impulseBuffer(ctx, (0.3 + pct(st.values[2]) * 3.2) * room, pct(st.values[3]));
  let head = conv;
  const pre = spec.bus ? (st.values[0] ?? 0) : 0;
  if (pre > 0 && has(ctx, 'createDelay')) {
    const d = ctx.createDelay(0.25);
    setVal(d.delayTime, (pre / 100) * 0.2);
    d.connect(conv);
    head = d;
  }
  const tail = spec.bus ? spreadStage(ctx, conv, pct(st.values[4] ?? 0)) : conv;
  return mixed(ctx, head, tail, pct(st.values[5] ?? (spec.bus ? 100 : 0)));
}

const plate = (ctx, st, spec, opts) => plateUnit(ctx, st, spec, opts, impulseBuffer);

const BUILDERS = {
  filter: filterUnit, delay: delayUnit, drive: driveUnit, bitcrush: bitcrushUnit, reverb: reverbUnit,
  chorus: chorusUnit, flanger: flangerUnit, phaser: phaserUnit, tremolo: tremoloUnit, autopan: autoPanUnit, ringmod: ringModUnit,
  comp: compressorUnit, limiter: limiterUnit, ducker: duckerUnit, transient: transientUnit, autowah: autoWahUnit,
  eq2: eq2Unit, parameq: paramEqUnit, chaneq: chanEqUnit, tape: tapeEchoUnit, plate,
};

/**
 * One effect as { input, output, params?, setBpm? } nodes, or null (Off, bypassed, not played, an unknown type, or the context lacks the nodes).
 * `opts.bpm`: the playing tempo (synced units get `setBpm(bpm, when)`). `opts.keyOf(track)`: the node carrying a track's signal (Ducker sidechain).
 * `params`: AudioParams a live control may drive (names per builder; a value may be one AudioParam or a list of them).
 */
export function buildFxUnit(ctx, st, kind = 'insert', opts = {}) {
  if (!st || !st.exists || st.type === 'Off' || st.bypass) return null;
  const spec = fxSpec(st.type, kind === 'bus' && st.child ? 'insert' : kind);
  const build = spec ? BUILDERS[spec.approx] : null;
  return build ? build(ctx, st, spec, opts) : null;
}

/** Stops a unit's oscillators and cuts its sidechain link (free-running LFOs would otherwise keep running after the unit is dropped). */
export function disposeUnit(u, when = 0) {
  if (!u) return;
  for (const l of u.lfos || []) { try { l.osc.stop(when); } catch { /* stopped */ } }
  for (const o of u.oscs || []) { try { o.stop(when); } catch { /* stopped */ } }
  if (u.keyLink) { try { u.keyLink.from.disconnect(u.keyLink.to); } catch { /* gone */ } }
}

/** Retimes every tempo-synced unit of a list (null entries skipped). */
export const setUnitsBpm = (units, bpm, when) => {
  for (const u of units) if (u && typeof u.setBpm === 'function') u.setBpm(bpm, when);
};

/** The effects of one track (slots in series) as { input, output, units }, or null when no slot plays. */
export function buildChain(ctx, slots, kind = 'insert', opts = {}) {
  const bySlot = slots.map((s) => buildFxUnit(ctx, s, kind, opts));
  const units = bySlot.filter(Boolean);
  if (!units.length) return null;
  for (let i = 0; i + 1 < units.length; i += 1) units[i].output.connect(units[i + 1].input);
  return { input: units[0].input, output: units[units.length - 1].output, units, bySlot };
}

const preSend = (mode) => /pre/i.test(String(mode ?? ''));

/**
 * The strip of one track: voices -> input -> [insert FX] -> output -> master, with a send tap into `sendBus` (a node) when the track has a send level
 * and the SEND bus is on.
 * Returns { input, output, disconnect } or null when the track needs nothing (no playing insert, no send): the voice then goes straight to the master.
 */
export function buildTrackStrip(ctx, trackFx, { sendBus = null, bpm, keyOf, lfo = null } = {}) {
  if (!trackFx || !has(ctx, 'createGain')) return null;
  const chain = buildChain(ctx, trackFx.slots, 'insert', { bpm, keyOf });
  const send = sendBus && trackFx.sendAmount > 0 ? clamp(trackFx.sendAmount / SEND_MAX, 0, 1) : 0;
  if (!chain && !send && !lfoTarget(lfo)) return null;
  const input = ctx.createGain();
  const output = ctx.createGain();
  if (chain) { input.connect(chain.input); chain.output.connect(output); } else input.connect(output);
  let tap = null;
  if (send) {
    tap = ctx.createGain(); setVal(tap.gain, send);
    (preSend(trackFx.sendMode) ? input : output).connect(tap);
    tap.connect(sendBus);
  }
  const strip = { input, output, chain: chain || null, send: !!send, ctx, slots: trackFx.slots };
  strip.lfo = lfo ? applyLfo(strip, lfo, bpm, { ctx }) : null; // may move strip.output behind its volume / pan stage
  if (!chain && !send && !strip.lfo) return null;
  const disconnect = () => {
    if (strip.lfo) { strip.lfo.dispose(); try { strip.output.disconnect(); } catch { /* gone */ } }
    for (const u of chain ? chain.units : []) disposeUnit(u);
    for (const n of [input, output, tap, ...(chain ? chain.units.flatMap((u) => [u.input, u.output]) : [])]) { try { n?.disconnect(); } catch { /* gone */ } }
  };
  const setBpm = (next, when) => { setUnitsBpm(chain ? chain.units : [], next, when); if (strip.lfo) strip.lfo.setBpm(next, when); };
  return Object.assign(strip, { disconnect, setBpm });
}

/** Which bus effects play for a scene: stock plays exactly the one `effectMode` selects; EMBER16's BOTH plays SEND then MASTER. */
export function busPlan(fx) {
  if (!fx) return { send: false, master: false };
  const both = !!fx.busBoth;
  return { send: both || fx.effectMode !== 'EffectModeMaster', master: both || fx.effectMode === 'EffectModeMaster' };
}

/** A stable text of everything that shapes a scene's bus graph (rebuilt only when it changes). */
export const busSignature = (fx) => {
  if (!fx) return '';
  const part = (s) => (s ? [s.type, s.bypass, s.sync, s.t1, s.t2, s.child, ...s.values].join('|') : '');
  return [busPlan(fx).send, busPlan(fx).master, part(fx.send), part(fx.master), fx.project?.sendTrackVolume, !!fx.project?.bSoftLimitter].join('~');
};

/** The send return stage (ProjectData.sendTrackVolume, see PROJECT_FX): a gain node, or null at unity (the SEND unit then feeds the master directly). */
export function sendReturnStage(ctx, project) {
  const g = sendReturnGain(project?.sendTrackVolume);
  if (g === 1 || !has(ctx, 'createGain')) return null;
  const n = ctx.createGain(); setVal(n.gain, g);
  return n;
}

/**
 * The master SOFT LIMIT (ProjectData.bSoftLimitter) as a unit, or null when it is off. APPROXIMATE (curve UNVERIFIED): a soft-knee compressor from
 * -6 dBFS (knee 12 dB, 8:1, 3 ms / 150 ms), then the bounded soft-clip curve. The preview's own safety limiter still follows it.
 */
export function softLimitUnit(ctx, project) {
  if (!project?.bSoftLimitter || !has(ctx, 'createDynamicsCompressor') || !has(ctx, 'createWaveShaper')) return null;
  const c = ctx.createDynamicsCompressor();
  setVal(c.threshold, -6);
  setVal(c.knee, 12);
  setVal(c.ratio, 8);
  setVal(c.attack, 0.003);
  setVal(c.release, 0.15);
  const s = ctx.createWaveShaper(); s.curve = softClipCurve();
  c.connect(s);
  return { input: c, output: s, params: { threshold: c.threshold } };
}

/** A track strip's signature: its insert slots and send level (the strip is rebuilt when it changes). */
export const trackSignature = (t) => (t ? `${t.sendAmount}|${t.sendMode}|${t.slots.map((s) => [s.type, s.bypass, s.sync, s.t1, s.t2, s.child,
  ...s.values].join(',')).join(';')}` : '');
