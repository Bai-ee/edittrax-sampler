// SP-16 preview live voice: an edit reaches a voice that is already sounding (volume, pan, pitch, LFO, insert FX) through player.setScenes, no reload.
// The recording fake AudioContext (fixtures/fake-audio.mjs) stands in for WebAudio. Synthetic scenes only.
import assert from 'node:assert/strict';
import test from 'node:test';
import { lfoSpeedText } from '../sp16-live-voice.js';
import { knobToNorm, LFO_DESTS } from '../sp16-track-edit.js';
import { LFO_DEST, lfoFromLeaves, lfoOf } from '../sp16-lfo.js';
import { createPreviewPlayer } from '../sp16-preview-player.js';
import { parseSampleRef } from '../sp16-project-reader.js';
import { applySlotOp } from '../sp16-fx-edit.js';
import { installFakeAudio } from './fixtures/fake-audio.mjs';

const installAudio = () => installFakeAudio({ realTimers: true });
const blank = { exists: true, type: 'Off', bypass: false, sync: false, t1: 'FilterTypeOff', t2: 'FilterTypeOff', x: Array(12).fill(0), names: Array(6).fill('None'), values: Array(12).fill(null), known: true, child: false };
const slotOf = (type, values) => { const s = applySlotOp(blank, { op: 'fx-type', type }, 'insert', 0); return values ? { ...s, values } : s; };
const LFO = { speed: knobToNorm(40), depth: 32, phaseOffset: 0, destination: 20, type: 'Sine', triggerMode: 'Trigger', triggerOn: 'Full', sync: false, bypass: false };
const pad = (o = {}) => ({ volume: 100, pan: 0, pitchCent: 0, stretchMode: 'Off', startSample: 0, lengthSample: 0, sample: parseSampleRef('$Int0/%Smp/fake/one.wav'), lfo: LFO, ...o });
const scene = (p0, slots) => ({
  slot: 0, name: 'Fake', bpm: 0, effectiveBpm: 120,
  fx: { assignMode: 'Master', effectMode: 'EffectModeSend', busBoth: false, send: slotOf('Off'), master: slotOf('Off'), tracks: Array.from({ length: 16 }, (_, i) => ({ trackMode: 'Sample', sendAmount: 0, slots: i === 0 ? slots : [slotOf('Off'), slotOf('Off'), slotOf('Off')] })) },
  tracks: Array.from({ length: 16 }, (_, i) => (i === 0 ? p0 : { notEmulated: [], sample: null })),
  patterns: [{ index: 0, length: 16, events: [], trackMutes: Array(16).fill(false), trackSolos: Array(16).fill(false) }],
});

test('one LFO: the reader / EMBER pad.lfo feeds the sp16-lfo.js engine; EMBER destination names follow LFO_DEST', () => {
  const l = lfoOf({ tracks: [{ lfo: LFO }] }, 0);
  assert.equal(l.dest, 20); assert.equal(l.depth, 32); assert.equal(l.phase, 0); assert.equal(l.sync, false); assert.equal(l.type, 'Sine');
  assert.deepEqual(lfoFromLeaves({ dest: 30 }), { dest: 30 }, 'an engine-shaped LFO passes through');
  for (const d of LFO_DESTS) {
    if (d.play) assert.equal(LFO_DEST[d.code]?.kind, d.play, `code ${d.code}`);
    else if (d.code) assert.ok(!LFO_DEST[d.code] || ['start', 'length'].includes(LFO_DEST[d.code].kind), `code ${d.code} is not played on a voice`);
  }
  assert.equal(lfoSpeedText({ ...LFO, speed: 0 }), '16.0HZ'); // engine FREE law (stock): 16 Hz at 0, higher = slower
  assert.equal(lfoSpeedText({ ...LFO, speed: 1 }), '16.0S');
  assert.equal(lfoSpeedText({ ...LFO, speed: 0, sync: true }), '1/2 ST');
  assert.equal(lfoSpeedText({ ...LFO, speed: 1, sync: true }), '128 ST');
});

test('player: a sounding voice takes volume, pan, pitch, LFO and insert FX edits at once (setScenes, no reload, no new voice)', async () => {
  const a = installAudio();
  try {
    const slots = [slotOf('FxType_InsertDelay'), slotOf('Off'), slotOf('Off')];
    const player = createPreviewPlayer({ loadBytes: async () => new Uint8Array(8) });
    player.setProject({ scenes: [scene(pad(), slots)], rootId: 'r', fileKey: 'r:f', bpm: 120, arrangement: null });
    assert.equal(await player.audition(0, 0), true);
    const [v0] = player.liveState().voices;
    assert.ok(v0.level > 0, 'the track level is on the voice');
    assert.equal(v0.lfo.target, 'volume'); assert.ok(Math.abs(v0.lfo.amount - 16 / 63) < 1e-9); // engine: depth / 63, half swing
    const sig0 = v0.stripSig;
    assert.ok(sig0 && sig0.includes('FxType_InsertDelay'));

    player.setScenes([scene(pad({ volume: 50, pan: 32, pitchCent: 1200, lfo: { ...LFO, depth: -63, destination: 30 } }), slots)]);
    let [v] = player.liveState().voices;
    assert.equal(player.liveState().voices.length, 1, 'the same voice, no retrigger');
    assert.ok(v.level > 0 && v.level < v0.level, `volume 100 -> 50 lowers the voice's level node (${v0.level} -> ${v.level})`);
    assert.equal(v.pan, 0.5);
    assert.equal(v.rate, 2, 'pitch +12 semitones doubles the rate of the playing voice');
    assert.equal(v.lfo.target, 'pan'); assert.equal(v.lfo.amount, -1, 'the voice moved onto the strip with the edited LFO');

    const fdbk = slots[0].values.map((x, i) => (i === 1 ? 5 : x));
    player.setScenes([scene(pad({ volume: 50 }), [{ ...slots[0], values: fdbk }, slots[1], slots[2]])]);
    [v] = player.liveState().voices;
    assert.notEqual(v.stripSig, sig0, 'the voice now runs through the rebuilt FX chain');
    assert.ok(v.stripSig.includes(',5,'));
    player.setScenes([scene(pad({ volume: 50, lfo: { ...LFO, bypass: true } }), slots)]);
    assert.equal(player.liveState().voices[0].lfo, null, 'LFO bypass: the voice runs on a strip with no LFO');
    player.dispose();
  } finally { a.restore(); }
});
