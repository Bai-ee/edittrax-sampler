// SP-16 preview: tempo-synced delay (bSync on InsertDelay / bus Delay). TIME is a 6-position division switch of 60 / BPM, retimed on a tempo change
// without rebuilding the line. Synthetic slots and a mock AudioContext only.
// The local mockCtx below stays on purpose: unit-level tests read its node graph (made, links, delayTime events) directly.
import assert from 'node:assert/strict';
import test from 'node:test';
import { buildFxUnit, buildTrackStrip, delayTimeS, syncDelayBeats, DELAY_SYNC_BEATS } from '../sp16-fx-play.js';
import { fxSpec } from '../sp16-fx.js';
import { createPreviewPlayer } from '../sp16-preview-player.js';
import { parseSampleRef } from '../sp16-project-reader.js';
import { installFakeAudio } from './fixtures/fake-audio.mjs';

const param = () => {
  const p = { value: 0, events: [] };
  p.setValueAtTime = (v, t) => { p.events.push([v, t]); };
  p.linearRampToValueAtTime = () => {}; p.cancelScheduledValues = () => {}; p.setTargetAtTime = () => {};
  return p;
};
function mockCtx() {
  const made = [];
  const node = (kind, extra = {}) => {
    const n = { kind, links: [], connect(to) { this.links.push(to); return to; }, disconnect() { this.links = []; }, gain: param(), frequency: param(), Q: param(), pan: param(), delayTime: param(), start() {}, stop() {}, getFloatTimeDomainData() {}, ...extra };
    made.push(n);
    return n;
  };
  return {
    sampleRate: 44100, currentTime: 0, state: 'running', destination: node('dest'), made,
    createGain: () => node('gain'), createBiquadFilter: () => node('biquad'), createWaveShaper: () => node('shaper'), createStereoPanner: () => node('pan'),
    createChannelSplitter: () => node('split'), createAnalyser: () => node('analyser', { fftSize: 0 }), createBufferSource: () => node('source', { playbackRate: param() }),
    createDynamicsCompressor: () => node('limiter', { threshold: param(), knee: param(), ratio: param(), attack: param(), release: param() }),
    createDelay: () => node('delay'), createConvolver: () => node('convolver'),
    createBuffer: (ch, len) => ({ numberOfChannels: ch, length: len, getChannelData: () => new Float32Array(len) }),
    resume: async () => {}, close() {}, async decodeAudioData() { return { length: 100, numberOfChannels: 1, sampleRate: 44100, duration: 100 / 44100, getChannelData: () => new Float32Array(100) }; },
  };
}

// A synced slot: stored TIME double `t`, FDBK 70, HI CUT 100, MIX 75 (as the reader decodes them).
const slot = (type, { sync = true, t = 0.2, timeMs = 208 } = {}) => {
  const x = Array(12).fill(0); x[0] = t; x[1] = 0.7; x[2] = 1; x[5] = 0.75;
  return { exists: true, type, bypass: false, sync, t1: 'FilterTypeOff', t2: 'FilterTypeOff', x, names: Array(6).fill('None'), values: [timeMs, 70, 100, 0, 0, 75, null, null, null, null, null, null], known: true, child: false };
};
const near = (a, b, msg) => assert.ok(Math.abs(a - b) < 1e-9, `${msg}: ${a} vs ${b}`);
const delayOf = (ctx) => ctx.made.find((n) => n.kind === 'delay');

test('the six stored positions are 1/8, 1/4, 1/2, 3/4, 1 and 2 beats; values between snap to the nearest position', () => {
  assert.deepEqual([0, 0.2, 0.4, 0.6, 0.8, 1].map(syncDelayBeats), [0.125, 0.25, 0.5, 0.75, 1, 2]);
  assert.equal(syncDelayBeats(Math.fround(0.2)), 0.25, 'float32 storage');
  assert.equal(syncDelayBeats(0.29), 0.25);
  assert.equal(syncDelayBeats(-1), 0.125); assert.equal(syncDelayBeats(5), 2); assert.equal(syncDelayBeats(NaN), 0.125);
  assert.equal(DELAY_SYNC_BEATS.length, 6);
});

test('bSync InsertDelay: delay time = division x 60 / BPM at every position and tempo (not the stored ms time)', () => {
  for (const bpm of [90, 122, 128, 174]) {
    [0, 0.2, 0.4, 0.6, 0.8, 1].forEach((t, i) => {
      const ctx = mockCtx();
      assert.ok(buildFxUnit(ctx, slot('FxType_InsertDelay', { t }), 'insert', { bpm }));
      near(delayOf(ctx).delayTime.value, (DELAY_SYNC_BEATS[i] * 60) / bpm, `pos ${i} at ${bpm}`);
    });
  }
  const ctx = mockCtx();
  buildFxUnit(ctx, slot('FxType_InsertDelay'), 'insert', { bpm: 122 });
  near(delayOf(ctx).delayTime.value, 15 / 122, 'TIME 0.2 at 122 BPM = a 1/16 note (122.95 ms), not 208 ms');
});

test('a BPM change retimes the same delay line at the hit time; the same BPM schedules nothing', () => {
  const ctx = mockCtx();
  const unit = buildFxUnit(ctx, slot('FxType_InsertDelay', { t: 0.6 }), 'insert', { bpm: 120 });
  const d = delayOf(ctx);
  near(d.delayTime.value, 0.375, '3/4 beat at 120');
  unit.setBpm(120, 1);
  assert.equal(d.delayTime.events.length, 0);
  ctx.currentTime = 2;
  unit.setBpm(100, 2.5);
  assert.equal(d.delayTime.events.length, 1);
  near(d.delayTime.events[0][0], 0.45, '3/4 beat at 100'); assert.equal(d.delayTime.events[0][1], 2.5);
  unit.setBpm(140, 1); // a time already past starts now
  near(d.delayTime.events[1][0], (0.75 * 60) / 140, '3/4 beat at 140'); assert.equal(d.delayTime.events[1][1], 2);
  unit.setBpm(0, 3); unit.setBpm(NaN, 3);
  assert.equal(d.delayTime.events.length, 2, 'no tempo = no change');
  assert.equal(ctx.made.filter((n) => n.kind === 'delay').length, 1, 'never rebuilt');
});

test('SYNC off keeps the free time and has no setBpm; bus Delay syncs too; TapeEcho SYNC locks to its own 8-step ladder', () => {
  let ctx = mockCtx();
  const free = buildFxUnit(ctx, slot('FxType_InsertDelay', { sync: false }), 'insert', { bpm: 122 });
  near(delayOf(ctx).delayTime.value, 0.208, 'free 208 ms'); assert.equal(free.setBpm, undefined);
  ctx = mockCtx();
  buildFxUnit(ctx, slot('Delay', { t: 0.4, timeMs: 1600 }), 'bus', { bpm: 125 });
  near(delayOf(ctx).delayTime.value, 0.24, 'bus Delay 1/2 beat at 125');
  ctx = mockCtx();
  const tape = slot('TapeEcho', { t: 0.5 }); tape.values[0] = 50;
  const u = buildFxUnit(ctx, tape, 'insert', { bpm: 125 });
  near(delayOf(ctx).delayTime.value, (0.75 * 60) / 125, 'TapeEcho SYNC TIME 0.5 = 3/4 beat'); assert.equal(typeof u.setBpm, 'function');
  ctx = mockCtx();
  buildFxUnit(ctx, { ...tape, sync: false }, 'insert', { bpm: 125 });
  near(delayOf(ctx).delayTime.value, (10 + 0.5 * 2940) / 1000, 'TapeEcho free time');
  near(delayTimeS(slot('FxType_InsertDelay'), fxSpec('FxType_InsertDelay')), 15 / 120, 'no tempo given: 120 BPM');
});

test('track strip forwards setBpm to its synced units', () => {
  const ctx = mockCtx();
  const strip = buildTrackStrip(ctx, { slots: [slot('FxType_InsertDelay'), slot('FxType_InsertDelay', { t: 0.8 }), slot('Off')], sendAmount: 0 }, { bpm: 120 });
  strip.setBpm(60, 0.1);
  const lines = ctx.made.filter((n) => n.kind === 'delay');
  assert.deepEqual(lines.map((d) => d.delayTime.events[0][0]), [0.25, 1]);
});

const installAudio = () => installFakeAudio({ duration: 100 / 44100, realTimers: true });
const off = () => ({ ...slot('Off'), type: 'Off' });
const sceneAt = (bpm) => ({
  slot: 0, name: 'synth scene', bpm, effectiveBpm: bpm,
  fx: { assignMode: 'Master', effectMode: 'EffectModeSend', busBoth: false, send: off(), master: off(),
    tracks: Array.from({ length: 16 }, (_, i) => ({ trackMode: 'Sample', slots: [i === 0 ? slot('FxType_InsertDelay') : off(), off(), off()], sendAmount: 0, out: 'AssignToNull' })) },
  tracks: Array.from({ length: 16 }, (_, i) => (i === 0 ? { volume: 100, pan: 0, startSample: 0, lengthSample: 0, sample: parseSampleRef('$Int0/%Smp/a/shaker.wav') } : { notEmulated: [], sample: null })),
  patterns: [{ index: 0, length: 4, events: [{ trackIndex: 0, stepIndex: 0 }], trackMutes: Array(16).fill(false), trackSolos: Array(16).fill(false) }],
});

test('player: a hit builds the synced delay at the scene tempo; after a tempo edit the next hit retimes the same line', async () => {
  const a = installAudio();
  try {
    const player = createPreviewPlayer({ loadBytes: async () => new Uint8Array(8) });
    player.setProject({ scenes: [sceneAt(122)], rootId: 'r', fileKey: 'r:f', bpm: 122, arrangement: null });
    assert.equal(await player.audition(0, 0), true);
    const ctx = a.ctx();
    const d = ctx.nodes.find((n) => n.kind === 'delay');
    near(d.delayTime.value, 15 / 122, '1/16 at 122');
    const first = sceneAt(122);
    player.setProject({ scenes: [first], rootId: 'r', fileKey: 'r:f2', bpm: 122, arrangement: null });
    assert.equal(await player.audition(0, 0), true);
    const line = ctx.nodes.filter((n) => n.kind === 'delay').at(-1);
    near(line.delayTime.value, 15 / 122, 'built at 122');
    const count = ctx.nodes.filter((n) => n.kind === 'delay').length;
    player.setTempo(96, [{ ...first, bpm: 96, effectiveBpm: 96 }]); // a live tempo edit: same fx data, new tempo
    assert.equal(await player.audition(0, 0), true);
    assert.equal(ctx.nodes.filter((n) => n.kind === 'delay').length, count, 'the strip is kept (no rebuild, no restart)');
    const retimes = a.ops(line, 'delayTime.setValueAtTime');
    assert.equal(retimes.length, 1);
    near(retimes[0].args[0], 15 / 96, '1/16 at 96');
    player.dispose();
  } finally { a.restore(); }
});
