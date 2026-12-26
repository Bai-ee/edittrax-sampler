import test from 'node:test';
import assert from 'node:assert/strict';
import { readSp16File } from '../sp16-project-reader.js';
import { buildProject } from './fixtures/ember-project-builder.js';
import {
  createSequencer, patternSteps, audibleTracks, voiceParams, PREVIEW_MAX_STEPS,
} from '../sp16-preview-player.js';
import { conditionValue, VALUE_FIRST, VALUE_NOT_FIRST } from '../ember/pattern/step-word.mjs';

const read = async (opts) => readSp16File(await buildProject(opts), 'T.prj');
const oneScene = (patterns, pads) => ({ scenes: [{ name: 'S', pads, patterns }] });

// ── reader: full step words ──────────────────────────────────────────
test('reader decodes velocity locks and probability values per event', async () => {
  const r = await read(oneScene([{ index: 0, length: 16, steps: [{ track: 0, step: 0 }, { track: 1, step: 4, velocity: 64, prob: 4 }, { track: 2, step: 8, prob: VALUE_FIRST }] }]));
  const ev = r.scenes[0].patterns[0].events;
  assert.deepEqual(r.warnings, []);
  assert.equal(ev[0].velocity, undefined); assert.equal(ev[0].prob, undefined);
  assert.equal(ev[1].velocity, 64); assert.equal(ev[1].prob, 4);
  assert.equal(ev[2].prob, VALUE_FIRST);
});

test('reader: long pattern (Length 64 + sp16appPatternLength) exposes realLength and steps 64+ as extEvents', async () => {
  const r = await read(oneScene([{ index: 0, length: 64, patternLength: 128, steps: [{ track: 0, step: 3 }, { track: 5, step: 64, prob: 4 }, { track: 2, step: 127, velocity: 90 }] }]));
  const p = r.scenes[0].patterns[0];
  assert.equal(p.length, 64); assert.equal(p.realLength, 128);
  assert.deepEqual(p.events.map((e) => [e.trackIndex, e.stepIndex]), [[0, 3]]);
  assert.deepEqual(p.extEvents.map((e) => [e.trackIndex, e.stepIndex, e.velocity, e.prob]), [[5, 64, undefined, 4], [2, 127, 90, undefined]]);
});

test('reader: sp16appPatternLength is ignored unless Length is 64', async () => {
  const r = await read(oneScene([{ index: 0, length: 32, patternLength: 128, steps: [{ track: 0, step: 70 }] }]));
  const p = r.scenes[0].patterns[0];
  assert.equal(p.realLength, 32);
  assert.deepEqual(p.extEvents, []);
});

test('reader: sp16appMutes / sp16appSolos count only with the saved flag', async () => {
  const r = await read(oneScene([{ index: 0, length: 16, appMutes: [1, 3], appSolos: [] }, { index: 1, length: 16 }]));
  const [a, b] = r.scenes[0].patterns;
  assert.equal(a.appMutes[1], true); assert.equal(a.appMutes[3], true); assert.equal(a.appMutes[0], false);
  assert.deepEqual(a.appSolos, Array(16).fill(false)); // saved, nothing soloed
  assert.equal(b.appMutes, undefined); assert.equal(b.appSolos, undefined);
});

test('reader: amp envelope leaves are exposed on the pad', async () => {
  const r = await read(oneScene([], { 0: { url: '$Int0/%Smp/a.wav', env: { attackNorm: 0.25, holdNorm: 0.5, releaseNorm: 0.75, bVelocityEffective: true, bBypass: false } } }));
  assert.deepEqual(r.scenes[0].tracks[0].ampEnv, { attackNorm: 0.25, holdNorm: 0.5, releaseNorm: 0.75, bVelocityEffective: true, bBypass: false });
  assert.equal(r.scenes[0].tracks[1].ampEnv, undefined);
});

// ── player: pattern length, mutes ────────────────────────────────────
test('patternSteps: realLength up to 256, raw length still capped at 64', () => {
  assert.equal(PREVIEW_MAX_STEPS, 256);
  assert.equal(patternSteps({ length: 64, realLength: 200 }), 200);
  assert.equal(patternSteps({ length: 64, realLength: 999 }), 256);
  assert.equal(patternSteps({ length: 200 }), 64);
});

test('sequencer plays steps 64+ of a long pattern and wraps at the real length', async () => {
  const r = await read(oneScene([{ index: 0, length: 64, patternLength: 80, steps: [{ track: 0, step: 70 }, { track: 1, step: 0 }] }]));
  const seq = createSequencer({ scenes: r.scenes, projectBpm: 120 });
  seq.start({ sceneSlot: 0 });
  const ticks = Array.from({ length: 161 }, () => seq.next());
  assert.equal(ticks[0].length, 80);
  assert.deepEqual(ticks[70].events.map((e) => e.trackIndex), [0]);
  assert.equal(ticks[79].wrapped, false);
  assert.equal(ticks[80].wrapped, true);
  assert.deepEqual(ticks[80].events.map((e) => e.trackIndex), [1]);
  assert.deepEqual(ticks[150].events.map((e) => e.trackIndex), [0]);
});

test('saved sp16appMutes / sp16appSolos set the initial mute and solo state; muteSetting is replaced', () => {
  const pads = Array.from({ length: 16 }, (_, i) => ({ muteSetting: i === 0 }));
  const free = audibleTracks({ appMutes: Array.from({ length: 16 }, (_, i) => i === 2) }, pads);
  assert.equal(free[0], true, 'the saved pattern mask replaces the scene mute of pad 0');
  assert.equal(free[2], false);
  const solo = audibleTracks({ appSolos: Array.from({ length: 16 }, (_, i) => i === 5) }, pads);
  assert.deepEqual(solo.map((x, i) => (x ? i : -1)).filter((i) => i >= 0), [5]);
  const stock = audibleTracks({ trackMutes: Array.from({ length: 16 }, (_, i) => i === 4) }, pads);
  assert.equal(stock[0], false); assert.equal(stock[4], false); assert.equal(stock[1], true);
  assert.equal(audibleTracks({ appMutes: Array(16).fill(false) }, pads, new Map([[0, true]]))[0], false, 'the preview MUTE override still wins');
});

// ── probability and conditions ───────────────────────────────────────
async function passesOf(prob, passes, { seed } = {}) {
  const r = await read(oneScene([{ index: 0, length: 4, steps: [{ track: 0, step: 0, prob }] }]));
  const seq = createSequencer({ scenes: r.scenes, projectBpm: 120, seed });
  seq.start({ sceneSlot: 0 });
  const fired = [];
  for (let p = 0; p < passes; p += 1) {
    fired.push(seq.next().events.length === 1);
    seq.next(); seq.next(); seq.next();
  }
  return fired;
}

test('percent probability fires about that share of passes (seeded, repeatable)', async () => {
  const a = await passesOf(4, 4000); // value 4 = 50%
  const share = a.filter(Boolean).length / a.length;
  assert.ok(share > 0.46 && share < 0.54, `50% fired ${share}`);
  assert.deepEqual(await passesOf(4, 200), a.slice(0, 200), 'same seed, same sequence');
  const ninety = (await passesOf(7, 4000)).filter(Boolean).length / 4000;
  assert.ok(ninety > 0.86 && ninety < 0.94, `90% fired ${ninety}`);
  const ten = (await passesOf(1, 4000)).filter(Boolean).length / 4000;
  assert.ok(ten > 0.07 && ten < 0.13, `10% fired ${ten}`);
});

test('conditions are exact: 1ST, NOT 1ST, A:B, ALWAYS and none', async () => {
  const first = await passesOf(VALUE_FIRST, 9);
  assert.deepEqual(first, [true, ...Array(8).fill(false)]);
  assert.deepEqual(await passesOf(VALUE_NOT_FIRST, 5), [false, true, true, true, true]);
  assert.deepEqual(await passesOf(conditionValue(2, 3), 7), [false, true, false, false, true, false, false]); // pass mod 3 == 1
  assert.deepEqual(await passesOf(conditionValue(1, 4), 9), [true, false, false, false, true, false, false, false, true]);
  assert.deepEqual(await passesOf(45, 3), [true, true, true]);
  assert.deepEqual(await passesOf(0, 3), [true, true, true]);
});

test('the pass counter restarts on a pattern change', async () => {
  const r = await read(oneScene([
    { index: 0, length: 4, steps: [{ track: 0, step: 0, prob: VALUE_NOT_FIRST }] },
    { index: 1, length: 4, steps: [{ track: 0, step: 0, prob: VALUE_NOT_FIRST }] },
  ]));
  const seq = createSequencer({ scenes: r.scenes, projectBpm: 120 });
  seq.start({ sceneSlot: 0, patternIndex: 0 });
  const hit = () => { const t = seq.next(); seq.next(); seq.next(); seq.next(); return t.events.length === 1; };
  assert.deepEqual([hit(), hit()], [false, true]);
  seq.requestPattern(1); // takes effect at the end of the current pass
  assert.equal(hit(), true, 'pass 2 of pattern 0 still plays');
  assert.equal(hit(), false, 'pattern 1 starts at pass 0 again');
  assert.equal(hit(), true);
});

// ── voice: pitch, envelope, velocity ─────────────────────────────────
test('pitchCent changes the playback rate (Off stretch); MT stretch is left alone', () => {
  const base = { startSample: 0, lengthSample: 0, stretchMode: 'Off', volume: 100, pan: 0 };
  assert.equal(voiceParams(base, null, 44100, 1).rate, 1);
  assert.ok(Math.abs(voiceParams({ ...base, pitchCent: 1200 }, null, 44100, 1).rate - 2) < 1e-9);
  assert.ok(Math.abs(voiceParams({ ...base, pitchCent: -500 }, null, 44100, 1).rate - 2 ** (-500 / 1200)) < 1e-9);
  assert.equal(voiceParams({ ...base, pitchCent: 1200, stretchMode: 'MT' }, null, 44100, 1).rate, 1);
  // the voice lasts duration / rate on the clock
  assert.ok(Math.abs(voiceParams({ ...base, pitchCent: 1200 }, null, 44100, 1).wallDuration - 0.5) < 1e-9);
});

test('velocity scales the gain only when bVelocityEffective is true', () => {
  const pad = { volume: 100, startSample: 0, lengthSample: 0, ampEnv: { bVelocityEffective: true } };
  assert.equal(voiceParams(pad, { velocity: 127 }, 44100, 1).vel, 1);
  assert.ok(Math.abs(voiceParams(pad, { velocity: 64 }, 44100, 1).vel - 64 / 127) < 1e-9);
  assert.equal(voiceParams(pad, {}, 44100, 1).vel, 1);
  assert.equal(voiceParams({ ...pad, ampEnv: { bVelocityEffective: false } }, { velocity: 10 }, 44100, 1).vel, 1);
  assert.equal(voiceParams({ ...pad, ampEnv: {} }, { velocity: 10 }, 44100, 1).vel, 1, 'undefined leaf: no change');
  assert.equal(voiceParams({ ...pad, ampEnv: undefined }, { velocity: 10 }, 44100, 1).vel, 1);
});

test('amp envelope: HOLD INFINITY plays the region; a finite HOLD + RELEASE ends the voice; bypass = flat', () => {
  const pad = (env) => ({ volume: 100, startSample: 0, lengthSample: 0, ampEnv: env });
  const inf = voiceParams(pad({ attackNorm: 0, holdNorm: 1, releaseNorm: 0.5 }), null, 44100, 4);
  assert.equal(inf.env, null, 'attack 0 + hold INFINITY: flat, whole region'); assert.equal(inf.wallDuration, 4); assert.equal(inf.stopAt, undefined);
  assert.equal(voiceParams(pad({ attackNorm: 0.5, holdNorm: 0, releaseNorm: 0.5, bBypass: true }), null, 44100, 4).env, null);
  const cut = voiceParams(pad({ attackNorm: 0, holdNorm: 0.1, releaseNorm: 0.1 }), null, 44100, 30);
  assert.equal(cut.duration, 30, 'the buffer region is unchanged');
  assert.ok(cut.wallDuration < 1 && cut.wallDuration === cut.stopAt, 'the voice ends at attack + hold + release');
  const shortRegion = voiceParams(pad({ attackNorm: 0, holdNorm: 0.9, releaseNorm: 0.9 }), null, 44100, 0.5);
  assert.equal(shortRegion.wallDuration, 0.5, 'never longer than the region');
});

test('arrangement rows repeating the same scene + pattern keep counting passes; a new pattern restarts', async () => {
  const r = await read(oneScene([
    { index: 0, length: 4, steps: [{ track: 0, step: 0, prob: VALUE_FIRST }] },
    { index: 1, length: 4, steps: [{ track: 0, step: 0, prob: VALUE_FIRST }] },
  ]));
  const rows = [0, 0, 1].map((pattern, row) => ({ row, scene: 0, pattern, repeats: 1, bpm: 0 }));
  const seq = createSequencer({ scenes: r.scenes, projectBpm: 120, arrangement: { rows } });
  seq.start({ arr: true });
  const hits = [];
  for (let i = 0; i < 3; i += 1) { const t = seq.next(); hits.push(t.events.length === 1); seq.next(); seq.next(); seq.next(); }
  assert.deepEqual(hits, [true, false, true]);
});

// ── UI helpers ───────────────────────────────────────────────────────
test('long pattern UI: LENGTH text to 256, bar LED wraps inside its 64-step block', async () => {
  const { lengthText, barLedOfStep, pageOfStep } = await import('../sp16-preview-ui.js');
  assert.equal(lengthText(128), 'LENGTH 128');
  assert.equal(lengthText(999), 'LENGTH 256');
  assert.equal(lengthText(24), 'LENGTH 24');
  assert.deepEqual([0, 15, 16, 63, 64, 100, 255].map(barLedOfStep), [0, 0, 1, 3, 0, 2, 3]);
  assert.deepEqual([0, 63].map((s) => barLedOfStep(s) === pageOfStep(s)), [true, true]);
});
