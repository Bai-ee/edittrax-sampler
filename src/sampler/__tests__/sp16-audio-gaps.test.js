// SP-16 preview audio accuracy: track-mode guard, step-lock decode, level, pitch, triggers, groove, envelope.
// Synthetic data only (fake names); step words come from the vendored step-word codec.
import assert from 'node:assert/strict';
import test from 'node:test';
import { createPreviewPlayer, padPlays } from '../sp16-preview-player.js';
import { parseSampleRef, readSp16File, triggerTypeOf, STEP_LOCK } from '../sp16-project-reader.js';
import { installFakeAudio } from './fixtures/fake-audio.mjs';
import { buildProject } from './fixtures/ember-project-builder.js';

const installAudio = () => installFakeAudio({ duration: 0.1, realTimers: true });

const samplePad = (extra = {}) => ({ volume: 100, pan: 0, startSample: 0, lengthSample: 0, sample: parseSampleRef('$Int0/%Smp/kit/fake-hit.wav'), ...extra });

test('padPlays: Sample (or no mode) plays; Midi / Thru tracks never do', () => {
  assert.equal(padPlays(samplePad()), true);
  assert.equal(padPlays(samplePad({ trackMode: 'Sample' })), true);
  assert.equal(padPlays(samplePad({ trackMode: 'Midi' })), false);
  assert.equal(padPlays(samplePad({ trackMode: 'Thru' })), false);
  assert.equal(padPlays(samplePad({ instrument: 'Thru' })), false);
  assert.equal(padPlays(samplePad({ trackMode: 'Sample', instrument: 'Off' })), true);
  assert.equal(padPlays(null), false);
});

test('driver: a MIDI pad whose stale sample resolves stays silent; the Sample pad next to it plays', async () => {
  const audio = installAudio();
  try {
    const tracks = Array.from({ length: 16 }, () => ({ notEmulated: [], sample: null }));
    tracks[0] = samplePad({ trackMode: 'Midi' });
    tracks[1] = samplePad({ trackMode: 'Sample' });
    const player = createPreviewPlayer({ loadBytes: async () => new Uint8Array(8) });
    player.setProject({ scenes: [{ slot: 0, name: 'x', bpm: 0, effectiveBpm: 120, tracks, patterns: [] }], rootId: 'r', fileKey: 'r:f', bpm: 120, arrangement: null });
    assert.equal(await player.audition(0, 0), false, 'MIDI pad is silent');
    assert.equal(audio.sourceCalls('start').length, 0);
    assert.equal(await player.audition(0, 1), true, 'Sample pad plays');
    assert.equal(audio.sourceCalls('start').length, 1);
    player.dispose();
  } finally { audio.restore(); }
});

// ── reader decodes the step, pad and project fields the player needs (no sound change) ──

const URL = '$Ext0/%Smp/kit/fake-chop.wav';
async function readOne(sceneSpec, extra = {}) {
  const bytes = await buildProject({ scenes: [{ name: 'Gap Test', ...sceneSpec }], ...extra });
  const r = await readSp16File(bytes, 'gap-test.prj');
  assert.deepEqual(r.warnings, []);
  return r;
}

test('reader: trigger type from word 2: 0xF FULL, 8 PARAM, 0xA / 0x2 HALF, any value with the sample bit FULL', () => {
  assert.equal(triggerTypeOf(0xf), 'full');
  assert.equal(triggerTypeOf(8), 'param');
  assert.equal(triggerTypeOf(0xa), 'half');
  assert.equal(triggerTypeOf(0x2), 'half');
  assert.equal(triggerTypeOf(0x9), 'full');
  assert.equal(triggerTypeOf(undefined), 'full');
});

test('reader: per-step locks: pitch, hold, offset, retrigger, volume, pan, send decode by id; a plain step gains no keys', async () => {
  const L = STEP_LOCK;
  const r = await readOne({
    pads: { 0: { url: URL, frames: 44100 } },
    patterns: [{
      index: 0,
      length: 16,
      steps: [
        { track: 0, step: 0 },
        {
          track: 0,
          step: 4,
          locks: {
            [L.pitch]: -1200, [L.hold]: 66052, [L.stepOffset]: -3, [L.retrigCount]: 3, [L.retrigSpeed]: 2, [L.volume]: 60, [L.pan]: -20, [L.send]: 90,
          },
        },
        { track: 0, step: 8, locks: { [L.pitch]: 500 }, flags: 8 },
        { track: 0, step: 12, flags: 0xa },
      ],
    }],
  });
  const ev = r.scenes[0].patterns[0].events;
  assert.deepEqual(ev[0], { trackIndex: 0, stepIndex: 0 }, 'plain step reads exactly as before');
  assert.deepEqual(ev[1], {
    trackIndex: 0, stepIndex: 4, pitch: -1200, hold: 66052, stepOffset: -3, retrigCount: 3, retrigSpeed: 2, volume: 60, pan: -20, send: 90,
  });
  assert.deepEqual(ev[2], {
    trackIndex: 0, stepIndex: 8, pitch: 500, trig: 'param', trigFlags: 8,
  });
  assert.equal(ev[3].trig, 'half');
});

test('reader: long patterns: steps 64+ carry their locks, trigger type and slice window', async () => {
  const r = await readOne({
    pads: { 0: { url: URL, frames: 88200, nGrids: 8 } },
    patterns: [{
      index: 0,
      length: 64,
      patternLength: 128,
      steps: [
        { track: 0, step: 70, slice: { startFrame: 11025, lengthFrames: 11025 }, locks: { [STEP_LOCK.pitch]: 700 }, velocity: 90 },
        { track: 0, step: 80, flags: 8, locks: { [STEP_LOCK.pitch]: 200 } },
        { track: 0, step: 90 },
      ],
    }],
  });
  const ext = r.scenes[0].patterns[0].extEvents;
  assert.equal(r.scenes[0].patterns[0].realLength, 128);
  assert.deepEqual(ext[0], {
    trackIndex: 0, stepIndex: 70, slice: { startFrame: 11025, lengthFrames: 11025 }, velocity: 90, pitch: 700,
  });
  assert.deepEqual(ext[1], {
    trackIndex: 0, stepIndex: 80, pitch: 200, trig: 'param', trigFlags: 8,
  });
  assert.deepEqual(ext[2], { trackIndex: 0, stepIndex: 90 });
});

test('reader: pad fields: AMP VELOCITY, env sync / curves / retrigger mode, SequencerData, LfoData, instrument; project swing', async () => {
  const r = await readOne({
    pads: {
      0: {
        url: URL,
        frames: 1000,
        instrument: 'Off',
        env: {
          attackNorm: 0, holdNorm: 0.5, releaseNorm: 0.25, volumeIndex: 43, bSync: true, bVelocityEffective: false, bRetriggerMode: true, attackCurveType: 'Curve', releaseCurveType: 'Linear', bBypass: false,
        },
        seq: {
          retriggerCount: 2, retriggerSpeed: 65544, offset: -3, stepShiftArea: -1, transpose: 0,
        },
        lfo: {
          speed: 0.25, depth: 47, phaseOffset: 0, destination: 20, type: 'Sine', triggerMode: 'Trigger', triggerOn: 'Full', sync: true, randStartNum: 0, bypass: false,
        },
      },
    },
  });
  const pad = r.scenes[0].tracks[0];
  assert.equal(pad.instrument, 'Off');
  assert.equal(pad.ampEnv.volumeIndex, 43);
  assert.equal(pad.ampEnv.bSync, true);
  assert.equal(pad.ampEnv.bRetriggerMode, true);
  assert.equal(pad.ampEnv.attackCurveType, 'Curve');
  assert.equal(pad.ampEnv.releaseCurveType, 'Linear');
  assert.equal(pad.ampEnv.holdNorm, 0.5);
  assert.deepEqual(pad.seq, {
    offset: -3, retriggerCount: 2, retriggerSpeed: 65544, stepShiftArea: -1, transpose: 0,
  });
  assert.deepEqual(pad.lfo, {
    destination: 20, depth: 47, speed: 0.25, phaseOffset: 0, type: 'Sine', triggerMode: 'Trigger', triggerOn: 'Full', sync: true, randStartNum: 0, bypass: false,
  });
  assert.equal(r.swingRate, 25);
  assert.equal(r.scenes[0].tracks[1].seq, undefined, 'a pad without SequencerData has no seq');
});

// ── AMP VELOCITY level ──
import { levelOf } from '../sp16-voice-model.js';
import { voiceParams } from '../sp16-preview-player.js';

test('levelOf: velocity OFF plays at volumeIndex / 127; ON scales the velocity lock under that ceiling; no volumeIndex = 1', () => {
  const off = { ampEnv: { volumeIndex: 43, bVelocityEffective: false } };
  assert.equal(levelOf(off, { velocity: 20 }), 43 / 127, 'velocity lock ignored when velocity is off');
  assert.ok(Math.abs(20 * Math.log10(levelOf(off, null)) + 9.4) < 0.1, 'about -9.4 dB');
  const on = { ampEnv: { volumeIndex: 100, bVelocityEffective: true } };
  assert.equal(levelOf(on, { velocity: 127 }), 100 / 127);
  assert.equal(levelOf(on, { velocity: 64 }), (64 / 127) * (100 / 127));
  assert.equal(levelOf(on, {}), 100 / 127, 'no velocity lock = full velocity');
  assert.equal(levelOf({ ampEnv: { bVelocityEffective: true } }, { velocity: 64 }), 64 / 127, 'older file without volumeIndex: as before');
  assert.equal(levelOf({ ampEnv: { volumeIndex: 127, bVelocityEffective: false } }, { velocity: 1 }), 1, 'default knob: unchanged');
  assert.equal(levelOf({}, null), 1);
});

test('voiceParams: vel carries the AMP VELOCITY level', () => {
  const pad = { volume: 100, lengthSample: 4410, ampEnv: { volumeIndex: 64, bVelocityEffective: false } };
  assert.equal(voiceParams(pad, { trackIndex: 0, stepIndex: 0 }, 44100, 1).vel, 64 / 127);
});

// ── step pitch / volume / pan locks ──
import { lockedPad } from '../sp16-voice-model.js';

test('lockedPad: locks replace pad pitch / volume / pan; a step without them returns the pad itself', () => {
  const pad = { pitchCent: 300, volume: 90, pan: 10 };
  assert.equal(lockedPad(pad, { trackIndex: 0, stepIndex: 0 }), pad);
  assert.deepEqual(lockedPad(pad, { pitch: -1200 }), { pitchCent: -1200, volume: 90, pan: 10 });
  assert.deepEqual(lockedPad(pad, { volume: 60, pan: -32 }), { pitchCent: 300, volume: 60, pan: -32 });
  assert.equal(lockedPad(pad, { pitch: 9999 }).pitchCent, 2400, 'clamped to +-24 semitones');
});

test('voiceParams: pitch lock -1200 plays at half rate (stretch Off), +700 at 2^(7/12); stretched pads ignore it like the pad pitch', () => {
  const pad = { volume: 100, lengthSample: 4410, pitchCent: 0, stretchMode: 'Off' };
  assert.equal(voiceParams(pad, { pitch: -1200 }, 44100, 1).rate, 0.5);
  assert.ok(Math.abs(voiceParams(pad, { pitch: 700 }, 44100, 1).rate - 2 ** (7 / 12)) < 1e-9);
  assert.equal(voiceParams({ ...pad, pitchCent: 1200 }, { pitch: 0 }, 44100, 1).rate, 1, 'a 0 lock replaces the pad pitch');
  assert.equal(voiceParams({ ...pad, stretchMode: 'MT' }, { pitch: -1200 }, 44100, 1).rate, 1);
  const v = voiceParams(pad, { volume: 50, pan: 32 }, 44100, 1);
  assert.equal(v.gain, 0.5);
  assert.equal(v.pan, 0.5);
});

// ── trigger types ──
import { triggerAction } from '../sp16-voice-model.js';
import { createVoiceTracks } from '../sp16-preview-player.js';

test('triggerAction and the voice book live(): HALF / PARAM act on the sounding voice only', () => {
  assert.equal(triggerAction({}), 'full');
  assert.equal(triggerAction({ trig: 'half' }), 'half');
  assert.equal(triggerAction({ trig: 'param' }), 'param');
  assert.equal(triggerAction(null), 'full');
  const book = createVoiceTracks();
  book.trigger(2, 1, 0.5, 'v1');
  assert.equal(book.live(2, 1.2), 'v1');
  assert.equal(book.live(2, 1.6), null, 'ended');
  assert.equal(book.live(3, 1.2), null);
});

async function playSteps(steps, padExtra = {}) {
  const audio = installAudio();
  const tracks = Array.from({ length: 16 }, () => ({ notEmulated: [], sample: null }));
  tracks[0] = samplePad({ trackMode: 'Sample', stretchMode: 'Off', ...padExtra });
  const player = createPreviewPlayer({ loadBytes: async () => new Uint8Array(8) });
  player.setProject({
    scenes: [{ slot: 0, name: 'x', bpm: 600, effectiveBpm: 600, tracks, patterns: [{ index: 0, length: 16, events: steps, extEvents: [] }] }], rootId: 'r', fileKey: 'r:f', bpm: 600, arrangement: null,
  });
  await player.preloadScene(0, { wait: true, tracks: [0] });
  await player.play({ sceneSlot: 0, patternIndex: 0, preload: false }); // first pump schedules steps 0 and 1 (25 ms steps, 100 ms lookahead)
  player.dispose();
  audio.restore();
  const starts = audio.sourceCalls('start');
  const rateCalls = audio.log.filter((e) => e.kind === 'source' && e.op === 'playbackRate.setValueAtTime').map((e) => e.args);
  return { starts, rateCalls };
}

test('driver: a PARAM step with a pitch lock re-pitches the sounding voice, no new sample start', async () => {
  const { starts, rateCalls } = await playSteps([{ trackIndex: 0, stepIndex: 0 }, { trackIndex: 0, stepIndex: 1, trig: 'param', pitch: 1200 }]);
  assert.equal(starts.length, 1, 'only the FULL step starts a sample');
  assert.equal(rateCalls.length, 1);
  assert.equal(rateCalls[0][0], 2, '+1200 cents = double rate');
});

test('driver: HALF / PARAM on a silent track sound nothing; FULL steps still start voices', async () => {
  const a = await playSteps([{ trackIndex: 0, stepIndex: 0, trig: 'half' }, { trackIndex: 0, stepIndex: 1, trig: 'param', pitch: 100 }]);
  assert.equal(a.starts.length, 0);
  const b = await playSteps([{ trackIndex: 0, stepIndex: 0 }, { trackIndex: 0, stepIndex: 1 }]);
  assert.equal(b.starts.length, 2);
});

// ── swing + offsets ──
import { eventTimeShift, TICKS_PER_STEP } from '../sp16-voice-model.js';

test('eventTimeShift: no swing / offset = 0; swing delays odd 16ths only; timed EMBER hits are not swung', () => {
  const sec = 0.125; // 120 BPM
  const ev = { trackIndex: 0, stepIndex: 1 };
  assert.equal(eventTimeShift(ev, { step: 1, bpm: 120 }, {}, { swingRate: 0, stepSec: sec }), 0);
  assert.equal(eventTimeShift(ev, { step: 0, bpm: 120 }, {}, { swingRate: 25, stepSec: sec }), 0, 'even step');
  assert.equal(eventTimeShift(ev, { step: 1, bpm: 120 }, {}, { swingRate: 25, stepSec: sec }), 0.5 * sec, '25 = 75 % swing = half a step');
  assert.equal(eventTimeShift({ ...ev, offset: 0.5 }, { step: 1, bpm: 120 }, {}, { swingRate: 25, stepSec: sec }), 0, 'timed hit');
});

test('eventTimeShift: track offset + step offset lock in 1/24-step ticks, clamped to +-1 step; derives the step from bpm', () => {
  const sec = 0.125;
  const t = { step: 0, bpm: 120 };
  assert.equal(eventTimeShift({ stepOffset: 6 }, t, {}, { stepSec: sec }), (6 / TICKS_PER_STEP) * sec);
  assert.equal(eventTimeShift({}, t, { seq: { offset: -3 } }, { stepSec: sec }), (-3 / 24) * sec);
  assert.equal(eventTimeShift({ stepOffset: 1 }, t, { seq: { offset: -3 } }, { stepSec: sec }), (-2 / 24) * sec, 'additive');
  assert.equal(eventTimeShift({ stepOffset: 99 }, t, {}, { stepSec: sec }), sec, 'clamped');
  assert.equal(eventTimeShift({ stepOffset: 12 }, t, {}), 0.0625, 'step seconds from the tick bpm');
});

// ── envelope hold / release (ASSUMED times) ──
import { envSeconds, envelopePlan, ENV_TIME_MAX_S } from '../sp16-voice-model.js';

test('envSeconds: max x norm^2 (32 s at 1), tempo-scaled when synced', () => {
  assert.equal(envSeconds(0), 0);
  assert.equal(envSeconds(1), ENV_TIME_MAX_S);
  assert.ok(Math.abs(envSeconds(1 / 127) - 0.00198) < 1e-4, 'index 1 = about 2 ms');
  assert.equal(envSeconds(0.5, { sync: true, bpm: 60 }), envSeconds(0.5) * 2, 'synced: half the tempo, twice the time');
});

test('envelopePlan: INFINITY hold never releases; hold 0 + release = a decay from the hit; curves and sync read', () => {
  assert.equal(envelopePlan({ ampEnv: { attackNorm: 0, holdNorm: 1, releaseNorm: 1 } }, 2), null, 'default-like: flat');
  const inf = envelopePlan({ ampEnv: { attackNorm: 0.1, holdNorm: 1, releaseNorm: 0.5 } }, 2);
  assert.equal(inf.end, Infinity); assert.equal(inf.release, 0);
  const decay = envelopePlan({ ampEnv: { attackNorm: 0, holdNorm: 0, releaseNorm: 0.25, releaseCurveType: 'Curve' } }, 2);
  assert.equal(decay.releaseAt, 0); assert.equal(decay.release, 2); assert.equal(decay.end, 2); assert.equal(decay.releaseCurve, 'curve');
  const cut = envelopePlan({ ampEnv: { attackNorm: 0, holdNorm: 0.25, releaseNorm: 0 } }, 9);
  assert.equal(cut.releaseAt, 2); assert.ok(cut.release > 0 && cut.release < 0.01, 'release 0 = a click-free 3 ms cut');
  const synced = envelopePlan({ ampEnv: { attackNorm: 0, holdNorm: 0.25, releaseNorm: 0, bSync: true } }, 9, { bpm: 240 });
  assert.equal(synced.releaseAt, 1);
  assert.equal(envelopePlan({ ampEnv: { attackNorm: 0.5, holdNorm: 0.5, bBypass: true } }, 2), null);
});

test('driver: a finite hold stops the voice at attack + hold + release', async () => {
  const audio = installAudio();
  try {
    const tracks = Array.from({ length: 16 }, () => ({ notEmulated: [], sample: null }));
    tracks[0] = samplePad({ ampEnv: { attackNorm: 0, holdNorm: 0.05, releaseNorm: 0 } }); // hold 80 ms
    const player = createPreviewPlayer({ loadBytes: async () => new Uint8Array(8) });
    player.setProject({ scenes: [{ slot: 0, name: 'x', bpm: 0, effectiveBpm: 120, tracks, patterns: [] }], rootId: 'r', fileKey: 'r:f', bpm: 120, arrangement: null });
    assert.equal(await player.audition(0, 0), true);
    const stops = audio.sourceCalls('stop').map((args) => args[0]);
    assert.equal(stops.length, 1);
    assert.ok(Math.abs(stops[0] - (0.005 + 0.08 + 0.003 + 0.005)) < 1e-6, `stop at ${stops[0]}`);
    player.dispose();
  } finally { audio.restore(); }
});
