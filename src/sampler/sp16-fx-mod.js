// SP-16 FX playback, modulation group: CHORUS, FLANGER, PHASER (stock) and TREMOLO, AUTO PAN, RING MOD (EMBER page 2). Web Audio built-ins only.
// Value mappings: the ranges are the spec's; curves the docs do not give are musical defaults, listed in the table in sp16-fx-play.js.
// Synced RATE (bSync) locks one LFO cycle to a beat ladder (sp16-fx-sync.js) and follows tempo changes via unit.setBpm.

import { clamp, has, setVal, pct, num, logMap, mixAlways, makeLfo, lfoRate, attachSync, stereoGain } from './sp16-fx-common.js';
import { CHORUS_SYNC_CYCLE, FLANGER_SYNC_CYCLE, SLOW_SYNC_CYCLE, TREM_SYNC_CYCLE } from './sp16-fx-sync.js';

/** EMBER rate knob 0..100 in FREE mode: 0.05 Hz x 400^(v/100) (spec: Tremolo; reused for AutoPan and the RingMod sweep). */
export const emberRateHz = (v) => 0.05 * (400 ** (clamp(num(v, 50), 0, 100) / 100));

/**
 * Modulated stereo delay pair (chorus / flanger core): input -> delay L / delay R (each with optional feedback) -> merger. The R LFO runs `phase` degrees
 * after L. Falls back to one mono line without a ChannelMerger. Returns { wetIn, wetOut, lfos, delays, fbs } or null.
 */
function modDelayPair(ctx, { centerS, depthS, rate, phase, feedback = 0 }) {
  if (!has(ctx, 'createDelay') || !has(ctx, 'createOscillator')) return null;
  const stereo = has(ctx, 'createChannelMerger');
  const wetIn = ctx.createGain();
  const wetOut = stereo ? ctx.createChannelMerger(2) : ctx.createGain();
  const sides = stereo ? [0, phase] : [0];
  const lfos = []; const delays = []; const fbs = [];
  sides.forEach((ph, i) => {
    const d = ctx.createDelay(0.05);
    setVal(d.delayTime, centerS);
    wetIn.connect(d);
    if (feedback > 0) {
      const fb = ctx.createGain();
      setVal(fb.gain, feedback);
      d.connect(fb);
      fb.connect(d);
      fbs.push(fb);
    }
    const lfo = makeLfo(ctx, { rate, depth: depthS, phase: ph });
    lfo.out.connect(d.delayTime);
    if (stereo) d.connect(wetOut, 0, i); else d.connect(wetOut);
    lfos.push(lfo); delays.push(d);
  });
  return { wetIn, wetOut, lfos, delays, fbs };
}

const listParams = (lfos, key) => lfos.map((l) => l[key]);

/** CHORUS: RATE 0.1..10 Hz, WIDTH = sweep depth (0..4 ms), PHASE = L/R LFO offset (deg), DELAY 1..10 ms centre, MIX. */
export function chorusUnit(ctx, st, spec, { bpm } = {}) {
  const v = st.values;
  const width = pct(num(v[1], 100));
  const depthS = width * 0.004;
  const rate = lfoRate(st, CHORUS_SYNC_CYCLE, bpm, num(v[0], 20) / 10);
  const core = modDelayPair(ctx, { centerS: num(v[3], 10) / 10000 + depthS, depthS, rate, phase: num(v[2], 0) });
  if (!core) return null;
  const unit = mixAlways(ctx, core.wetIn, core.wetOut, pct(num(v[5], 0)));
  unit.params = { ...unit.params, rate: listParams(core.lfos, 'rate'), width: listParams(core.lfos, 'depth'), delay: core.delays.map((d) => d.delayTime) };
  unit.lfos = core.lfos;
  return attachSync(ctx, unit, st, CHORUS_SYNC_CYCLE, core.lfos, bpm);
}

/** FLANGER: RATE 0.01..1 Hz, WIDTH = sweep depth (0..2 ms), PHASE = L/R offset, DELAY 0.1..7 ms centre, FDBK 0..99 % (x0.95), MIX. */
export function flangerUnit(ctx, st, spec, { bpm } = {}) {
  const v = st.values;
  const depthS = pct(num(v[1], 100)) * 0.002;
  const rate = lfoRate(st, FLANGER_SYNC_CYCLE, bpm, num(v[0], 20) / 100);
  const core = modDelayPair(ctx,
    { centerS: num(v[3], 1) / 10000 + depthS, depthS, rate, phase: num(v[2], 0), feedback: clamp(num(v[4], 0) / 100, 0, 0.99) * 0.95 });
  if (!core) return null;
  const unit = mixAlways(ctx, core.wetIn, core.wetOut, pct(num(v[5], 0)));
  unit.params = { ...unit.params, rate: listParams(core.lfos, 'rate'), width: listParams(core.lfos, 'depth'),
    delay: core.delays.map((d) => d.delayTime), fdbk: core.fbs.map((g) => g.gain) };
  unit.lfos = core.lfos;
  return attachSync(ctx, unit, st, FLANGER_SYNC_CYCLE, core.lfos, bpm);
}

const PHASER_STAGES = 6;

/** One phaser side: 6 all-pass stages swept by its own LFO (`phase` deg), feedback through a one-quantum delay. */
function phaserSide(ctx, { center, rate, depthCents, phase, fbAmt, input }) {
  const lfo = makeLfo(ctx, { rate, depth: depthCents, phase });
  let tail = input;
  const stages = [];
  for (let i = 0; i < PHASER_STAGES; i += 1) {
    const ap = ctx.createBiquadFilter(); ap.type = 'allpass';
    setVal(ap.frequency, center * (1 + i * 0.15)); setVal(ap.Q, 0.7);
    lfo.out.connect(ap.detune);
    tail.connect(ap); tail = ap; stages.push(ap);
  }
  let fb = null;
  if (fbAmt > 0 && has(ctx, 'createDelay')) { // a cycle needs a DelayNode (one render quantum)
    fb = ctx.createGain(); setVal(fb.gain, fbAmt);
    const d = ctx.createDelay(0.01); setVal(d.delayTime, 0);
    tail.connect(fb); fb.connect(d); d.connect(stages[0]);
  }
  return { lfo, tail, stages, fb };
}

/**
 * PHASER: 6 all-pass stages; RATE 0.01..10 Hz, WIDTH = sweep +-2 oct (detune), FREQ 0..256 = centre 150 Hz..3 kHz (log), FDBK 0..99 % (x0.9), MIX.
 * PHASE 0..180 deg: above 0 the right channel gets its own stage chain whose LFO runs PHASE degrees later (stereo; 0 = the mono graph of before).
 */
export function phaserUnit(ctx, st, spec, { bpm } = {}) {
  if (!has(ctx, 'createBiquadFilter') || !has(ctx, 'createOscillator')) return null;
  const v = st.values;
  const center = logMap(num(v[3], 256) / 256, 150, 3000);
  const rate = lfoRate(st, SLOW_SYNC_CYCLE, bpm, num(v[0], 200) / 100);
  const fbAmt = clamp(num(v[4], 0) / 100, 0, 0.99) * 0.9;
  const depthCents = pct(num(v[1], 100)) * 2400;
  const phase = clamp(num(v[2], 0), 0, 180);
  const wetIn = ctx.createGain();
  const stereo = phase > 0 && has(ctx, 'createChannelSplitter') && has(ctx, 'createChannelMerger');
  let wetOut; const sides = [];
  if (stereo) {
    const split = ctx.createChannelSplitter(2); const merge = ctx.createChannelMerger(2);
    const up = stereoGain(ctx); wetIn.connect(up); up.connect(split);
    [0, phase].forEach((ph, ch) => {
      const g = ctx.createGain(); split.connect(g, ch);
      const side = phaserSide(ctx, { center, rate, depthCents, phase: ph, fbAmt, input: g });
      side.tail.connect(merge, 0, ch); sides.push(side);
    });
    wetOut = merge;
  } else {
    const side = phaserSide(ctx, { center, rate, depthCents, phase: 0, fbAmt, input: wetIn });
    sides.push(side); wetOut = side.tail;
  }
  const unit = mixAlways(ctx, wetIn, wetOut, pct(num(v[5], 0)));
  const lfos = sides.map((x) => x.lfo);
  const fbs = sides.map((x) => x.fb).filter(Boolean);
  unit.params = {
    ...unit.params, rate: stereo ? lfos.map((l) => l.rate) : lfos[0].rate, width: stereo ? lfos.map((l) => l.depth) : lfos[0].depth,
    freq: sides.flatMap((x) => x.stages.map((a) => a.frequency)),
    ...(fbs.length ? { fdbk: stereo ? fbs.map((g) => g.gain) : fbs[0].gain } : {}),
  };
  unit.lfos = lfos;
  return attachSync(ctx, unit, st, SLOW_SYNC_CYCLE, lfos, bpm);
}

/** TREMOLO: RATE (free 0.05 Hz x 400^(v/100)), DEPTH 0..100 % gain dip, SHAPE 0 sine .. 100 square, PHASE = LFO start (0..100 = 0..360 deg). No MIX. */
export function tremoloUnit(ctx, st, spec, { bpm } = {}) {
  if (!has(ctx, 'createOscillator')) return null;
  const v = st.values;
  const depth = pct(num(v[1], 100));
  const shape = pct(num(v[2], 0));
  const lfo = makeLfo(ctx, { rate: lfoRate(st, TREM_SYNC_CYCLE, bpm, emberRateHz(v[0])), depth: depth / 2, phase: pct(num(v[3], 0)) * 360, squash: shape });
  const g = ctx.createGain(); setVal(g.gain, 1 - depth / 2);
  lfo.out.connect(g.gain);
  const unit = { input: g, output: g, params: { rate: lfo.rate, depth: lfo.depth, level: g.gain }, lfos: [lfo] };
  return attachSync(ctx, unit, st, TREM_SYNC_CYCLE, [lfo], bpm);
}

/** AUTO PAN: RATE (as Tremolo), DEPTH 0..100 % of the full L-R swing, SHAPE sine .. square. */
export function autoPanUnit(ctx, st, spec, { bpm } = {}) {
  if (!has(ctx, 'createOscillator') || !has(ctx, 'createStereoPanner')) return null;
  const v = st.values;
  const lfo = makeLfo(ctx, { rate: lfoRate(st, TREM_SYNC_CYCLE, bpm, emberRateHz(v[0])), depth: pct(num(v[1], 100)), squash: pct(num(v[2], 0)) });
  const p = ctx.createStereoPanner(); setVal(p.pan, 0);
  lfo.out.connect(p.pan);
  const unit = { input: p, output: p, params: { rate: lfo.rate, depth: lfo.depth }, lfos: [lfo] };
  return attachSync(ctx, unit, st, TREM_SYNC_CYCLE, [lfo], bpm);
}

/** RING MOD: carrier FREQ = 20 Hz x 250^(v/100) (spec); DEPTH 0..100 % = carrier sweep up to +-1 oct, RATE = sweep speed (Tremolo law); MIX. */
export function ringModUnit(ctx, st, spec, { bpm } = {}) {
  if (!has(ctx, 'createOscillator')) return null;
  const v = st.values;
  const carrier = ctx.createOscillator(); carrier.type = 'sine';
  setVal(carrier.frequency, 20 * (250 ** (pct(num(v[0], 50)))));
  try { carrier.start(0); } catch { /* started */ }
  const ring = ctx.createGain(); setVal(ring.gain, 0);
  carrier.connect(ring.gain);
  const lfo = makeLfo(ctx, { rate: lfoRate(st, TREM_SYNC_CYCLE, bpm, emberRateHz(num(v[2], 40)), 2), depth: pct(num(v[1], 0)) * 1200 });
  lfo.out.connect(carrier.detune);
  const unit = mixAlways(ctx, ring, ring, pct(num(v[5], 100)));
  unit.params = { ...unit.params, freq: carrier.frequency, rate: lfo.rate, depth: lfo.depth };
  unit.lfos = [lfo];
  return attachSync(ctx, unit, st, TREM_SYNC_CYCLE, [lfo], bpm, 2);
}
