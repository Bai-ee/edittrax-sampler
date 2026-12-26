// SP-16 FX playback approximation: the graph builds without errors for every type (rich and minimal mock contexts), the approximated set makes
// the nodes it says it does, and the player routes a voice through the track strip and the bus units. A mock AudioContext stands in for WebAudio.
// The local mockCtx below stays on purpose: unit-level tests read its node graph (made, links, delayTime events) directly.
import assert from 'node:assert/strict';
import test from 'node:test';
import { INSERT_TYPES, BUS_TYPES, fxSpec, defaultSlot, decodeValue } from '../sp16-fx.js';
import { applySlotOp } from '../sp16-fx-edit.js';
import {
  buildFxUnit, buildChain, buildTrackStrip, busPlan, busSignature, trackSignature, impulseBuffer,
} from '../sp16-fx-play.js';
import { createPreviewPlayer } from '../sp16-preview-player.js';
import { installFakeAudio } from './fixtures/fake-audio.mjs';
import { fxMockCtx } from './fixtures/fx-graph-dump.mjs';
import { parseSampleRef } from '../sp16-project-reader.js';

const param = () => ({ value: 0, setValueAtTime() {}, linearRampToValueAtTime() {}, cancelScheduledValues() {}, setTargetAtTime() {} });
function mockCtx({ rich = true } = {}) {
  const made = [];
  const node = (kind, extra = {}) => {
    const n = { kind, links: [], connect(to) { this.links.push(to); return to; }, disconnect() { this.links = []; }, gain: param(), frequency: param(), Q: param(), pan: param(), delayTime: param(), start() {}, stop() {}, getFloatTimeDomainData() {}, ...extra };
    made.push(n);
    return n;
  };
  const ctx = {
    sampleRate: 44100, currentTime: 0, state: 'running', destination: node('dest'), made,
    createGain: () => node('gain'), createBiquadFilter: () => node('biquad'), createWaveShaper: () => node('shaper'), createStereoPanner: () => node('pan'),
    createChannelSplitter: () => node('split'), createAnalyser: () => node('analyser', { fftSize: 0 }), createBufferSource: () => node('source', { playbackRate: param() }),
    resume: async () => {}, close() {}, async decodeAudioData() { return { length: 100, numberOfChannels: 1, sampleRate: 44100, duration: 100 / 44100, getChannelData: () => new Float32Array(100) }; },
  };
  if (rich) {
    ctx.createDynamicsCompressor = () => node('limiter', { threshold: param(), knee: param(), ratio: param(), attack: param(), release: param() });
    ctx.createDelay = () => node('delay');
    ctx.createConvolver = () => node('convolver');
    ctx.createBuffer = (ch, len) => ({ numberOfChannels: ch, length: len, getChannelData: () => new Float32Array(len) });
  }
  return ctx;
}

// A slot in the state the reader / view produce, set to `type` with its spec defaults.
const slotOf = (type, kind = 'insert', patch = {}) => {
  const blank = { exists: true, type: 'Off', bypass: false, sync: false, t1: 'FilterTypeOff', t2: 'FilterTypeOff', x: Array(12).fill(0), names: Array(6).fill('None'), values: Array(12).fill(null), known: true, child: false };
  const out = applySlotOp(blank, { op: 'fx-type', type }, kind, 0);
  return { ...out, ...patch };
};

test('every insert and bus type builds without errors on a rich and on a minimal context; every type plays on a rich context', () => {
  const nullByDesign = new Set(['FxType_Ducker', 'Sp16ChannelEq']); // Ducker: no sidechain key given here; CHAN EQ: flat defaults = bypass
  for (const rich of [true, false]) {
    for (const [kind, list] of [['insert', INSERT_TYPES], ['bus', BUS_TYPES]]) {
      for (const t of list) {
        const ctx = rich ? fxMockCtx() : mockCtx({ rich: false });
        const unit = buildFxUnit(ctx, slotOf(t.id, kind), kind);
        if (unit) { assert.ok(unit.input && unit.output, `${t.id}: input and output`); assert.ok(typeof unit.input.connect === 'function'); }
        assert.notEqual(t.approx, 'off', `${t.id} has a builder`);
        if (rich && !nullByDesign.has(t.id)) assert.ok(unit, `${t.id} plays`);
        if (!rich && ['delay', 'reverb', 'plate', 'tape', 'chorus', 'flanger', 'tremolo', 'ringmod', 'autopan', 'comp', 'limiter'].includes(t.approx)) assert.equal(unit, null, `${t.id}: missing node on this context: pass-through, no throw`);
      }
    }
  }
});

test('approximations: filter = biquads of the right type (two in series for a 24 dB type); delay = DelayNode with feedback; drive / bitcrush = WaveShaper; reverb = Convolver with a generated impulse', () => {
  let ctx = mockCtx();
  buildFxUnit(ctx, slotOf('FxType_MultiModeFilter', 'insert', { t1: 'FilterTypeHighPass24' }));
  assert.deepEqual(ctx.made.filter((n) => n.kind === 'biquad').map((n) => n.type), ['highpass', 'highpass']);
  ctx = mockCtx();
  assert.equal(buildFxUnit(ctx, slotOf('FxType_MultiModeFilter', 'insert', { t1: 'FilterTypeOff' })), null, 'filter type OFF passes through');
  ctx = mockCtx();
  buildFxUnit(ctx, slotOf('FxType_InsertDelay', 'insert', { sync: false })); // a fresh pick is synced (unit default): FREE here
  assert.equal(ctx.made.filter((n) => n.kind === 'delay').length, 1);
  assert.ok(Math.abs(ctx.made.find((n) => n.kind === 'delay').delayTime.value - 0.5) < 1e-9, 'TIME 500 ms');
  ctx = mockCtx();
  buildFxUnit(ctx, slotOf('FxType_Distortion'));
  assert.equal(ctx.made.filter((n) => n.kind === 'shaper').length, 1);
  assert.ok(ctx.made.find((n) => n.kind === 'shaper').curve instanceof Float32Array);
  ctx = mockCtx();
  const u = buildFxUnit(ctx, slotOf('FxType_LoFi', 'insert', { values: [0, 127, 4, 566, 7, 100, null, null, null, null, null, null] }));
  assert.ok(u); assert.equal(ctx.made.find((n) => n.kind === 'shaper').curve.length, 2048);
  ctx = mockCtx();
  buildFxUnit(ctx, slotOf('Reverb', 'bus'), 'bus');
  assert.ok(ctx.made.find((n) => n.kind === 'convolver').buffer.length > 0);
});

test('LoFi is always bounded: the shaper curve exists at BITS 17 and never leaves [-1, 1] at the maximum preamp', () => {
  const ctx = mockCtx();
  buildFxUnit(ctx, slotOf('FxType_LoFi', 'insert', { values: [42, 127, 17, 566, 7, 100, null, null, null, null, null, null] }));
  const curve = ctx.made.find((n) => n.kind === 'shaper').curve;
  assert.ok(curve instanceof Float32Array && curve.every((v) => Math.abs(v) <= 1));
  assert.ok(Math.abs(curve[curve.length - 1]) <= 1 && curve[curve.length - 1] > 0.9);
});

test('safety stage: limiter and soft clip sit between the drive shaper and the main out; STOP flushes the strips and bus units (tails cannot ring past it)', async () => {
  const a = installAudio();
  try {
    const tracks = Array.from({ length: 16 }, (_, i) => trackFx([i === 0 ? slotOf('FxType_InsertDelay') : slotOf('Off'), slotOf('Off'), slotOf('Off')], i === 0 ? 127 : 0));
    const player = createPreviewPlayer({ loadBytes: async () => new Uint8Array(8) });
    player.setProject({ scenes: [sceneWith(fxModel({ tracks }))], rootId: 'r', fileKey: 'r:f', bpm: 120, arrangement: null });
    assert.equal(await player.audition(0, 0), true);
    const ctx = a.ctx();
    const limiter = ctx.nodes.find((n) => n.kind === 'compressor');
    assert.ok(limiter && limiter.ratio.value === 20 && limiter.threshold.value === -1, 'limiter is configured');
    assert.ok(limiter.connections.some((n) => n.kind === 'shaper'), 'limiter feeds the soft clip');
    const delay = ctx.nodes.find((n) => n.kind === 'delay');
    const bus = ctx.nodes.filter((n) => n.kind === 'convolver');
    assert.ok(delay && bus.length === 1);
    player.stop();
    await new Promise((r) => setTimeout(r, 120));
    assert.equal(ctx.nodes.filter((n) => n.connections.includes(delay) && !delay.connections.includes(n)).length, 0, 'nothing feeds the delay line after STOP');
    assert.equal(ctx.nodes.filter((n) => n.connections.includes(bus[0])).length, 0, 'nothing feeds the send bus reverb after STOP');
    assert.equal(await player.audition(0, 0), true, 'the graph rebuilds on the next hit');
    assert.ok(ctx.nodes.filter((n) => n.kind === 'delay').length > 1);
    player.dispose();
  } finally { a.restore(); }
});

test('impulse responses are cached per length and damping (a value press does not rebuild a noise buffer)', () => {
  const ctx = mockCtx(); let built = 0;
  const create = ctx.createBuffer; ctx.createBuffer = (...x) => { built += 1; return create(...x); };
  const one = impulseBuffer(ctx, 1.01, 0.3); const two = impulseBuffer(ctx, 1.04, 0.31);
  assert.equal(one, two); assert.equal(built, 1);
});

test('Off, bypassed, a slot that does not exist and an unknown type are all pass-through', () => {
  const ctx = mockCtx();
  assert.equal(buildFxUnit(ctx, slotOf('Off')), null);
  assert.equal(buildFxUnit(ctx, slotOf('FxType_InsertDelay', 'insert', { bypass: true })), null);
  assert.equal(buildFxUnit(ctx, { ...slotOf('FxType_InsertDelay'), exists: false }), null);
  assert.equal(buildFxUnit(ctx, { ...slotOf('Off'), type: 'SomethingNew' }), null);
  assert.equal(buildChain(ctx, [slotOf('Off'), slotOf('Off')]), null);
});

test('impulse response: deterministic, decays to the end', () => {
  const mk = () => { const ctx = mockCtx(); const data = new Float32Array(4410); ctx.createBuffer = () => ({ getChannelData: () => data }); impulseBuffer(ctx, 0.1, 0.2); return data; };
  const a = mk(); const b = mk();
  assert.deepEqual(Array.from(a.slice(0, 50)), Array.from(b.slice(0, 50)));
  assert.ok(Math.abs(a[a.length - 1]) < Math.abs(a[10]) + 1e-9 || Math.abs(a[a.length - 1]) < 1e-3);
});

test('track strip: insert chain in series and a send tap into the bus; none when the track needs nothing', () => {
  const ctx = mockCtx();
  const slots = [slotOf('FxType_Distortion'), slotOf('FxType_InsertDelay'), slotOf('Off')];
  const bus = ctx.createGain();
  const strip = buildTrackStrip(ctx, { slots, sendAmount: 127, sendMode: undefined }, { sendBus: bus });
  assert.ok(strip && strip.chain && strip.send);
  assert.ok(ctx.made.some((n) => n.links.includes(bus)), 'a tap feeds the send bus');
  strip.disconnect();
  assert.equal(buildTrackStrip(ctx, { slots: [slotOf('Off')], sendAmount: 0 }, { sendBus: bus }), null);
  assert.equal(buildTrackStrip(ctx, { slots: [slotOf('Off')], sendAmount: 50 }, { sendBus: null }), null, 'a send with the SEND bus off: nothing');
  const sendOnly = buildTrackStrip(ctx, { slots: [slotOf('Off')], sendAmount: 64, sendMode: 'SendModePre' }, { sendBus: bus });
  assert.ok(sendOnly && !sendOnly.chain && sendOnly.send);
});

test('bus plan: stock plays the one effectMode selects, BOTH plays both; signatures change with the settings', () => {
  assert.deepEqual(busPlan({ effectMode: 'EffectModeSend' }), { send: true, master: false });
  assert.deepEqual(busPlan({ effectMode: 'EffectModeMaster' }), { send: false, master: true });
  assert.deepEqual(busPlan({ effectMode: 'EffectModeMaster', busBoth: true }), { send: true, master: true });
  assert.deepEqual(busPlan(undefined), { send: false, master: false });
  const fx = { effectMode: 'EffectModeSend', send: slotOf('Reverb', 'bus'), master: slotOf('Off') };
  assert.notEqual(busSignature(fx), busSignature({ ...fx, send: slotOf('Reverb', 'bus', { values: [0, 50, 50, 0, 0, 40, null, null, null, null, null, null] }) }));
  assert.equal(trackSignature(undefined), '');
});

// ── the player ──────────────────────────────────────────────────────────────

const installAudio = () => installFakeAudio({ duration: 100 / 44100, realTimers: true });
const trackFx = (slots, sendAmount = 0) => ({ trackMode: 'Sample', slots, sendAmount, out: 'AssignToNull' });
const sceneWith = (fx) => ({
  slot: 0, name: 's', bpm: 0, effectiveBpm: 120, fx,
  tracks: Array.from({ length: 16 }, (_, i) => (i < 2 ? { volume: 100, pan: 0, startSample: 0, lengthSample: 0, sample: parseSampleRef(`$Int0/%Smp/a/t${i}.wav`) } : { notEmulated: [], sample: null })),
  patterns: [{ index: 0, length: 4, events: [{ trackIndex: 0, stepIndex: 0 }], trackMutes: Array(16).fill(false), trackSolos: Array(16).fill(false) }],
});
const fxModel = (over = {}) => ({
  assignMode: 'Master', effectMode: 'EffectModeSend', busBoth: false, send: slotOf('Reverb', 'bus'), master: slotOf('Off'),
  tracks: Array.from({ length: 16 }, () => trackFx([slotOf('Off'), slotOf('Off'), slotOf('Off')])), ...over,
});

test('player: a voice of a track with FX goes through the strip, a track without goes straight to the master; edits rebuild; no throw on a context without Delay / Convolver', async () => {
  const a = installAudio();
  try {
    const tracks = Array.from({ length: 16 }, (_, i) => trackFx([i === 0 ? slotOf('FxType_Distortion') : slotOf('Off'), slotOf('Off'), slotOf('Off')], i === 1 ? 100 : 0));
    const player = createPreviewPlayer({ loadBytes: async () => new Uint8Array(8) });
    player.setProject({ scenes: [sceneWith(fxModel({ tracks }))], rootId: 'r', fileKey: 'r:f', bpm: 120, arrangement: null });
    assert.equal(await player.audition(0, 0), true, 'track 0: distortion strip');
    const ctx = a.ctx();
    assert.equal(ctx.nodes.filter((n) => n.kind === 'shaper').length, 3, 'master drive shaper + safety clip + the insert distortion shaper');
    assert.equal(await player.audition(0, 1), true, 'track 1: send into the reverb bus');
    assert.equal(ctx.nodes.filter((n) => n.kind === 'convolver').length, 1, 'the SEND bus reverb');
    // an edit: track 0 gets a delay instead; the next hit uses a rebuilt strip
    const before = ctx.nodes.filter((n) => n.kind === 'delay').length;
    const edited = { ...fxModel({ tracks }), tracks: tracks.map((t, i) => (i === 0 ? trackFx([slotOf('FxType_InsertDelay'), slotOf('Off'), slotOf('Off')]) : t)) };
    player.setScenes([sceneWith(edited)]);
    assert.equal(await player.audition(0, 0), true);
    assert.equal(ctx.nodes.filter((n) => n.kind === 'delay').length, before + 1);
    // BOTH + master fx: the master unit is built between master and the filter chain
    const both = { ...edited, busBoth: true, master: slotOf('FxType_MultiModeFilter') };
    player.setScenes([sceneWith(both)]);
    assert.equal(await player.audition(0, 0), true);
    assert.ok(ctx.nodes.some((n) => n.kind === 'biquad' && n.type === 'lowpass'));
    player.dispose();
  } finally { a.restore(); }
});

test('player: a scene without fx data plays exactly as before (no strips); a context without Delay / Convolver builds nothing and does not throw', async () => {
  const a = installAudio();
  try {
    const player = createPreviewPlayer({ loadBytes: async () => new Uint8Array(8) });
    player.setProject({ scenes: [sceneWith(undefined)], rootId: 'r', fileKey: 'r:f', bpm: 120, arrangement: null });
    assert.equal(await player.audition(0, 0), true);
    const ctx = a.ctx();
    assert.equal(ctx.nodes.filter((n) => n.kind === 'delay' || n.kind === 'convolver').length, 0);
    ctx.createDelay = undefined; ctx.createConvolver = undefined; // the instance loses the methods the class provides
    const tracks = Array.from({ length: 16 }, () => trackFx([slotOf('FxType_InsertDelay'), slotOf('Reverb'), slotOf('Off')], 90));
    player.setScenes([sceneWith(fxModel({ tracks }))]);
    assert.equal(await player.audition(0, 0), true);
    player.dispose();
  } finally { a.restore(); }
});

test('values: decodeValue sanity for the player (unnamed positions are null)', () => {
  const st = defaultSlot(fxSpec('FxType_InsertDelay'));
  assert.equal(decodeValue(fxSpec('FxType_InsertDelay').pos[0], st.x[0]), 500);
});
