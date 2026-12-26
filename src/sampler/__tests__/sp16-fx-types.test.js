// SP-16 preview FX types: every stock and EMBER type that used to pass through dry now builds a graph; parameters map per the table in sp16-fx-play.js;
// synced rates / times lock to the beat and follow tempo changes; the Ducker listens to its source track; LoFi REDUCTION holds samples. Mock context only.
import assert from 'node:assert/strict';
import test from 'node:test';
import { fxSpec, encodeValue, POS_MAX } from '../sp16-fx.js';
import { buildFxUnit, buildTrackStrip, disposeUnit, preloadFxWorklets, fxSyncValueText } from '../sp16-fx-play.js';
import { compAttackS } from '../sp16-fx-dyn.js';
import { lofiRateHz } from '../sp16-fx-color.js';
import { emberRateHz } from '../sp16-fx-mod.js';
import { FLANGER_SYNC_CYCLE, CHORUS_SYNC_CYCLE, SLOW_SYNC_CYCLE, TREM_SYNC_CYCLE, TAPE_SYNC_BEATS, ladderPick, beatsText } from '../sp16-fx-sync.js';
import { fxMockCtx } from './fixtures/fx-graph-dump.mjs';

function slot(type, values = [], o = {}) {
  const spec = fxSpec(type, o.kind || 'insert');
  const v = Array(POS_MAX).fill(null); const x = Array(POS_MAX).fill(0);
  spec.pos.forEach((p, i) => { if (p) { v[i] = values[i] ?? p.def; x[i] = encodeValue(p, v[i]); } });
  if (o.x0 !== undefined) x[0] = o.x0;
  if (o.x2 !== undefined) x[2] = o.x2;
  return { exists: true, type, bypass: false, sync: !!o.sync, t1: o.t1 ?? spec.keys.bType1?.def ?? 'FilterTypeOff', t2: o.t2 ?? spec.keys.bType2?.def ?? 'FilterTypeOff', x, names: Array(6).fill('None'), values: v, known: true, child: false };
}
const near = (a, b, msg, eps = 1e-6) => assert.ok(Math.abs(a - b) < eps, `${msg}: ${a} vs ${b}`);
const kinds = (ctx, k) => ctx.made.filter((n) => n.kind === k);
const build = (st, opts = {}, kind = 'insert') => { const ctx = fxMockCtx(); const u = buildFxUnit(ctx, st, kind, opts); return { ctx, u }; };

test('CHORUS: two modulated delays (stereo), free RATE x0.1 Hz, DELAY centre, PHASE offsets the right LFO, MIX', () => {
  const { ctx, u } = build(slot('Chorus', [25, 50, 90, 40, null, 60]));
  assert.ok(u);
  const d = kinds(ctx, 'delay'); assert.equal(d.length, 2);
  near(d[0].delayTime.value, 0.004 + 0.002, 'centre = DELAY 4 ms + depth 2 ms');
  const osc = kinds(ctx, 'osc'); assert.equal(osc.length, 2);
  near(osc[0].frequency.value, 2.5, 'RATE 25 = 2.5 Hz');
  assert.equal(osc[1].type, 'custom', 'R LFO phase-shifted');
  near(u.params.wet.value, 0.6, 'MIX'); near(u.params.dry.value, 0.4, 'dry');
  assert.equal(kinds(ctx, 'merge').length, 1);
});

test('FLANGER: feedback per side, RATE x0.01 Hz; SYNC locks the sweep to its 7-step ladder and retimes on a tempo change', () => {
  let { ctx, u } = build(slot('Flanger', [50, 100, 0, 10, 80, 50]));
  near(kinds(ctx, 'osc')[0].frequency.value, 0.5, 'RATE 50 = 0.5 Hz');
  near(u.params.fdbk[0].value, 0.8 * 0.95, 'FDBK 80');
  ({ ctx, u } = build(slot('Flanger', [], { sync: true, x0: 5 / 6 }), { bpm: 120 }));
  const beats = ladderPick(FLANGER_SYNC_CYCLE, 5 / 6);
  assert.equal(beats, 1);
  near(kinds(ctx, 'osc')[0].frequency.value, 120 / 60 / beats, '1 beat per sweep at 120 BPM = 2 Hz');
  u.setBpm(90, 3);
  assert.deepEqual(kinds(ctx, 'osc')[0].frequency.events.at(-1), ['set', 1.5, 3], 'retimed at 90 BPM from t=3');
});

test('PHASER: 6 all-pass stages swept on detune, FREQ centre, feedback through a delay, synced on the 12-step ladder', () => {
  const { ctx, u } = build(slot('FxType_Phaser', [200, 50, 0, 256, 50, 75], { sync: true, x0: 6 / 11 }), { bpm: 128 });
  const ap = kinds(ctx, 'biquad').filter((b) => b.type === 'allpass'); assert.equal(ap.length, 6);
  near(ap[0].frequency.value, 3000, 'FREQ 256 = 3 kHz centre');
  near(kinds(ctx, 'osc')[0].frequency.value, 128 / 60 / SLOW_SYNC_CYCLE[6], 'pos 6 at 128 BPM');
  assert.ok(u.params.fdbk); assert.equal(kinds(ctx, 'delay').length, 1);
});

test('2BAND EQ: band types from bType1 / bType2, frequency knob law, gain dB, Q x0.1 (LP/HP as dB)', () => {
  const { ctx } = build(slot('FxType_2BandEQ', [500, -6, 10, 800, 4, 7], { t1: 'FilterTypePeaking', t2: 'FilterTypeLowPass' }));
  const [b1, b2] = kinds(ctx, 'biquad');
  assert.equal(b1.type, 'peaking'); assert.equal(b2.type, 'lowpass');
  near(b1.frequency.value, 20 * (1000 ** 0.5), 'B1 FREQ 500'); near(b1.gain.value, -6, 'B1 GAIN'); near(b1.Q.value, 1, 'B1 Q 10 = 1.0');
  near(b2.Q.value, 20 * Math.log10(0.7), 'LP Q in dB');
});

test('COMP: threshold, ratio x0.1 capped at 20, ATTACK index law, RELEASE ms, knee, make-up, mix', () => {
  near(compAttackS(10), 0.0005, 'index 10 = 0.5 ms'); near(compAttackS(119), 0.1, 'index 119 = 100 ms');
  const { ctx, u } = build(slot('FxType_Compressor', [-20, 40, 119, 500, 6, 80], { t1: 'CompressorKneeSoft' }));
  const c = kinds(ctx, 'limiter')[0];
  near(c.threshold.value, -20, 'thresh'); near(c.ratio.value, 4, 'ratio'); near(c.attack.value, 0.1, 'attack'); near(c.release.value, 0.5, 'release'); near(c.knee.value, 10, 'soft knee');
  near(u.params.gain.value, 10 ** (6 / 20), 'make-up'); near(u.params.wet.value, 0.8, 'mix');
  const r = build(slot('FxType_Compressor', [0, 300, 1, 4000, 0, 100]));
  near(kinds(r.ctx, 'limiter')[0].ratio.value, 20, 'ratio 30 capped'); near(kinds(r.ctx, 'limiter')[0].release.value, 1, 'release capped');
});

test('DUCKER: needs a source key; the key drives the level down by DEPTH; dispose cuts the key link', () => {
  assert.equal(build(slot('FxType_Ducker', [], { t1: 'SourceTrack3' })).u, null, 'no keyOf: pass-through');
  assert.equal(build(slot('FxType_Ducker', [], { t1: 'SourceTrackNone' }), { keyOf: () => ({}) }).u, null, 'no source');
  const ctx = fxMockCtx();
  const key = ctx.createGain();
  let asked = -1;
  const u = buildFxUnit(ctx, slot('FxType_Ducker', [300, 64, 3000, 64, null, 80], { t1: 'SourceTrack3' }), 'insert', { keyOf: (t) => { asked = t; return key; } });
  assert.equal(asked, 2, 'SourceTrack3 = track index 2');
  assert.ok(key.links.length === 1, 'key feeds the follower');
  const shapers = kinds(ctx, 'shaper');
  const amount = shapers.at(-1);
  near(amount.curve[amount.curve.length - 1], -0.8, 'full key = -DEPTH');
  near(amount.curve[Math.floor(amount.curve.length / 2)], 0, 'silent key = no duck');
  assert.ok(amount.links.includes(u.params.level), 'drives the gain AudioParam');
  disposeUnit(u); assert.equal(key.links.length, 0);
});

test('track strip passes keyOf to its units (Ducker sidechain)', () => {
  const ctx = fxMockCtx();
  const key = ctx.createGain();
  const strip = buildTrackStrip(ctx, { slots: [slot('FxType_Ducker', [], { t1: 'SourceTrack1' })], sendAmount: 0 }, { keyOf: () => key });
  assert.ok(strip && strip.chain); assert.equal(key.links.length, 1);
  strip.disconnect(); assert.equal(key.links.length, 0);
});

test('TREMOLO / AUTO PAN / RING MOD: EMBER rate law, depth, shape, sync ladder', () => {
  near(emberRateHz(0), 0.05, 'rate 0'); near(emberRateHz(100), 20, 'rate 100');
  let { ctx, u } = build(slot('Tremolo', [50, 60, 0, 0]));
  near(kinds(ctx, 'osc')[0].frequency.value, emberRateHz(50), 'free'); near(u.params.level.value, 0.7, 'base gain 1 - depth/2'); near(u.params.depth.value, 0.3, 'swing');
  ({ ctx, u } = build(slot('Tremolo', [0, 100, 100, 0], { sync: true, x0: 4 / 7 }), { bpm: 120 }));
  near(kinds(ctx, 'osc')[0].frequency.value, 2 / TREM_SYNC_CYCLE[4], 'pos 4 = 1/2 beat at 120 = 4 Hz');
  assert.ok(kinds(ctx, 'shaper').length === 1, 'SHAPE 100 squares the LFO');
  ({ ctx, u } = build(slot('AutoPan', [50, 50, 0])));
  assert.equal(kinds(ctx, 'pan').length, 1); near(u.params.depth.value, 0.5, 'pan depth');
  ({ ctx, u } = build(slot('RingMod', [50, 0, 40, null, null, 100], { sync: true, x2: 1 }), { bpm: 120 }));
  near(u.params.freq.value, 20 * Math.sqrt(250), 'carrier FREQ 50'); near(u.params.rate.value, 2 / TREM_SYNC_CYCLE[7], 'RATE synced (index 2)');
  disposeUnit(u);
});

test('CHORUS sync uses its 10-step ladder', () => {
  const { ctx } = build(slot('Chorus', [], { sync: true, x0: 7 / 9 }), { bpm: 100 });
  near(kinds(ctx, 'osc')[0].frequency.value, 100 / 60 / CHORUS_SYNC_CYCLE[7], 'pos 7');
});

test('LIMITER / TRANSIENT / AUTO WAH build with mapped values', () => {
  let { ctx, u } = build(slot('Sp16Limiter', [12, -10, 50]));
  near(u.params.gain.value, 10 ** (12 / 20), 'GAIN'); near(kinds(ctx, 'limiter')[0].threshold.value, -1, 'CEILING -1.0 dB'); near(u.params.release.value, 0.05, 'RELEASE');
  ({ ctx, u } = build(slot('Sp16Transient', [50, -50, 50, 30, 100, 1])));
  near(u.params.attack.value, 2, 'ATTACK 50 x4'); near(u.params.sustain.value, -2 - 1, 'SUSTAIN -50 x2 minus attack term'); near(u.params.out.value, 10 ** (3 / 20), 'OUT +3 dB');
  ({ ctx, u } = build(slot('AutoWah', [50, 0, 100, 0, null, 100])));
  near(u.params.freq.value, 200, 'FREQ 0 = 200 Hz'); near(u.params.reso.value, 0.7, 'RESO 0');
  const sweep = kinds(ctx, 'shaper').at(-1); near(sweep.curve[sweep.curve.length - 1], 3600, 'RANGE 100 = 3 oct');
});

test('PARAM EQ: four peaking bands incl. sp16Params; CHAN EQ: flat = bypass, else shelves/peak/cuts', () => {
  let { ctx } = build(slot('Sp16ParamEq', [233, 30, 7, 466, -30, 10, 667, 0, 10, 867, 15, 7]));
  const b = kinds(ctx, 'biquad'); assert.equal(b.length, 4); assert.ok(b.every((x) => x.type === 'peaking'));
  near(b[0].gain.value, 3, 'B1 +3.0 dB'); near(b[3].gain.value, 1.5, 'B4 from sp16Params');
  assert.equal(build(slot('Sp16ChannelEq')).u, null, 'flat defaults');
  ({ ctx } = build(slot('Sp16ChannelEq', [50, 30, 50, 0, -20, 0, 50])));
  assert.deepEqual(kinds(ctx, 'biquad').map((x) => x.type), ['highpass', 'lowshelf', 'peaking', 'highshelf', 'lowpass']);
});

test('TAPE ECHO: tone + drive in the loop, flutter LFOs on the time, SYNC 8-step ladder; REVERB (EMBER): pre-delay + tone', () => {
  let { ctx, u } = build(slot('TapeEcho', [50, 40, 60, 30, 30, 50], { sync: true, x0: 0.5 }), { bpm: 120 });
  near(u.params.time.value, (ladderPick(TAPE_SYNC_BEATS, 0.5) * 60) / 120, 'TIME 3/4 beat');
  assert.equal(kinds(ctx, 'osc').length, 2, 'wow + flutter');
  u.setBpm(60, 1); assert.deepEqual(u.params.time.events.at(-1), ['set', 0.75, 1]);
  ({ ctx, u } = build(slot('Reverb', [50, 50, 50, 30, 80, 40])));
  near(kinds(ctx, 'delay')[0].delayTime.value, 0.1, 'PRE 50 = 100 ms'); assert.ok(kinds(ctx, 'convolver')[0].buffer.length > 0);
});

test('LoFi REDUCTION: off at 127; low-pass stand-in without a worklet; the sample-and-hold worklet once registered', async () => {
  assert.equal(lofiRateHz(127), null); near(lofiRateHz(0), 1000, 'v0'); near(lofiRateHz(62), 1000 * (44.1 ** (62 / 127)), 'v62');
  let { ctx, u } = build(slot('FxType_LoFi', [0, 62, 17, 566, 7, 100]));
  const lp = kinds(ctx, 'biquad')[0]; near(lp.frequency.value, lofiRateHz(62) / 2, 'stand-in at the reduced Nyquist'); assert.equal(u.params.reduce, lp.frequency);
  // worklet path
  const made = [];
  globalThis.AudioWorkletNode = class { constructor(c, name, o) { this.name = name; this.o = o; this.links = []; this.parameters = new Map([['step', { value: o.parameterData.step }]]); made.push(this); } connect(t) { this.links.push(t); return t; } disconnect() {} };
  const prevBlob = globalThis.Blob; const prevUrl = URL.createObjectURL;
  URL.createObjectURL = () => 'blob:x';
  ctx = fxMockCtx(); let added = null; ctx.audioWorklet = { addModule: async (url) => { added = url; } };
  assert.equal(await preloadFxWorklets(ctx), true); assert.equal(added, 'blob:x');
  u = buildFxUnit(ctx, slot('FxType_LoFi', [0, 0, 17, 566, 7, 100]), 'insert');
  assert.equal(made.length, 1); assert.equal(made[0].name, 'sp16-srcrush'); near(made[0].o.parameterData.step, 44.1, 'hold 44.1 samples at 1 kHz');
  delete globalThis.AudioWorkletNode; URL.createObjectURL = prevUrl; globalThis.Blob = prevBlob;
  ({ ctx } = build(slot('FxType_LoFi', [0, 127, 17, 1000, 7, 100], { t1: 'FilterTypeHighPass', t2: 'FilterPositionPre' })));
  assert.equal(kinds(ctx, 'biquad')[0].type, 'highpass', 'LoFi FILTER plays (pre)');
});

test('dispose stops every LFO of a unit', () => {
  const { ctx, u } = build(slot('Chorus'));
  let stopped = 0; for (const o of kinds(ctx, 'osc')) o.stop = () => { stopped += 1; };
  disposeUnit(u); assert.equal(stopped, 2);
});

test('FX page SYNC text: divisions instead of ms for synced TIME / RATE; null when free or not syncable', () => {
  const d = slot('FxType_InsertDelay', [208], { sync: true, x0: 0.2 });
  assert.equal(fxSyncValueText(d, 0), '1/4 BEAT');
  assert.equal(fxSyncValueText({ ...d, x: [1] }, 0), '2 BEATS');
  assert.equal(fxSyncValueText({ ...d, x: [0] }, 0, { short: true }), '1/8BT');
  assert.equal(fxSyncValueText({ ...d, sync: false }, 0), null);
  assert.equal(fxSyncValueText(d, 1), null, 'FDBK is never synced');
  assert.equal(fxSyncValueText(slot('Flanger', [], { sync: true, x0: 0 }), 0), '32 BEATS');
  assert.equal(fxSyncValueText(slot('TapeEcho', [], { sync: true, x0: 0.5 }), 0), '3/4 BEAT');
  assert.equal(fxSyncValueText(slot('RingMod', [], { sync: true, x2: 0 }), 2), '4 BEATS');
  assert.equal(fxSyncValueText(slot('FxType_Compressor', [], { sync: true }), 0), null, 'LOOK AHEAD is not a tempo sync');
  assert.equal(beatsText(1 / 3), '1/3 BEAT');
});
