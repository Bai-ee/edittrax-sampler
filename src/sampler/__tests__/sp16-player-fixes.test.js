// SP-16 preview player fixes (phase 5): a new AudioContext after dispose / revive starts clean; mute beats solo on the same track;
// a HALF step's new envelope end reaches the voice book; a roll runs on across a scene change.
// Synthetic data, fake clock (fixtures/fake-audio.mjs).
import assert from 'node:assert/strict';
import test from 'node:test';
import { createPreviewPlayer, audibleTracks } from '../sp16-preview-player.js';
import { parseSampleRef } from '../sp16-project-reader.js';
import { installFakeAudio, labelBytes } from './fixtures/fake-audio.mjs';

const T = { timeout: 5000 };
const pad = (name) => ({ volume: 100, pan: 0, startSample: 0, lengthSample: 0, sample: parseSampleRef(`$Int0/%Smp/kit/${name}.wav`) });
const tracksOf = (pads) => Array.from({ length: 16 }, (_, i) => pads[i] || { sample: null });
const projectOf = (pads, events) => ({
  scenes: [{ slot: 0, name: 'fake 0', bpm: 0, effectiveBpm: 120, tracks: tracksOf(pads), patterns: [{ index: 0, length: 4, events }] }],
  rootId: 'fake-root', fileKey: 'fake-root:fake.prj', bpm: 120, swingRate: 0, arrangement: null,
});

test('dispose then revive: the first PLAY on the new context is scheduled on its own clock; sample status is cleared', T, async () => {
  const fa = installFakeAudio({ manualClock: true });
  const ticks = [];
  const player = createPreviewPlayer({ loadBytes: async (src) => labelBytes(src.ref), onSchedule: (t) => ticks.push(t) });
  try {
    const project = projectOf([pad('fake-a')], [{ trackIndex: 0, stepIndex: 0 }]);
    player.setProject(project);
    await player.preloadScene(0, { wait: true });
    const key = player.sampleKeyFor(project.scenes[0], 0);
    assert.equal(player.getSampleStatus(key), 'ok');
    await player.play({ sceneSlot: 0 });
    fa.ctx().currentTime = 100; // the old context has run for 100 s
    player.stop(); // STOP ducks the master until 100.02 s on the OLD clock
    player.dispose();
    const statusAfterDispose = player.getSampleStatus(key);
    player.revive();
    ticks.length = 0;
    assert.equal(await player.play({ sceneSlot: 0 }), true);
    assert.equal(fa.contexts.length, 2);
    assert.equal(fa.ctx().currentTime, 0, 'the new context starts at 0');
    fa.advance(25);
    assert.ok(ticks.length > 0, 'the scheduler runs at once on the new clock (not 100 s later)');
    assert.equal(statusAfterDispose, undefined, 'dispose clears the sample status with the cache');
  } finally { player.dispose(); fa.restore(); }
});

test('dispose then revive: a sample that failed before is requested again at once (no load back-off left over)', T, async () => {
  const fa = installFakeAudio();
  let calls = 0;
  const player = createPreviewPlayer({ loadBytes: async (src) => { calls += 1; return calls === 1 ? null : labelBytes(src.ref); } });
  try {
    const project = projectOf([pad('fake-a')], [{ trackIndex: 0, stepIndex: 0 }]);
    player.setProject(project);
    await player.preloadScene(0, { wait: true });
    const key = player.sampleKeyFor(project.scenes[0], 0);
    assert.equal(player.getSampleStatus(key), 'missing');
    player.dispose();
    player.revive();
    await player.preloadScene(0, { wait: true });
    assert.equal(calls, 2, 'the revived player fetches it again');
    assert.equal(player.getSampleStatus(key), 'ok');
  } finally { player.dispose(); fa.restore(); }
});

test('a muted track gives up its solo: the only soloed track muted leaves the plain tracks playing', () => {
  const plain = () => ({ sample: null });
  const soloPad = { sample: null, soloSetting: true };
  assert.deepEqual(audibleTracks(null, [plain(), plain(), soloPad], new Map([[2, true]])).slice(0, 3), [true, true, false],
    'preview mute on the only soloed track');
  assert.deepEqual(audibleTracks(null, [plain(), plain(), { ...soloPad, muteSetting: true }]).slice(0, 3), [true, true, false],
    'file mute and file solo on the same pad');
  assert.deepEqual(audibleTracks(null, [plain(), soloPad, soloPad], new Map([[2, true]])).slice(0, 3), [false, true, false],
    'another soloed track still holds the solo');
  assert.deepEqual(audibleTracks(null, [plain(), plain(), soloPad], new Map([[2, false]])).slice(0, 3), [false, false, true],
    'a preview un-mute keeps the solo');
});

// HOLD 0.05 -> 0.08 s, RELEASE 0.05 -> 0.08 s: a voice ends 0.16 s after its trigger (or after a HALF step that restarts the envelope)
const ENV = { attackNorm: 0, holdNorm: 0.05, releaseNorm: 0.05 };
async function envRig(events, scenes = null) {
  const fa = installFakeAudio();
  const player = createPreviewPlayer({ loadBytes: async (src) => labelBytes(src.ref.split('/').pop()) });
  const project = scenes ? { ...projectOf([], []), scenes } : projectOf([{ ...pad('fake-env'), ampEnv: ENV }], events);
  player.setProject(project);
  await player.prime();
  for (const sc of project.scenes) await player.preloadScene(sc.slot, { wait: true });
  return { fa, player };
}
const r6 = (x) => Math.round(x * 1e6) / 1e6;
const named = (fa, label) => fa.sources().filter((n) => fa.sourceLabel(n) === label);
const stops = (fa, n) => fa.ops(n, 'stop').map((e) => e.args.map(r6));
const starts = (fa, label) => named(fa, label).map((n) => r6(fa.ops(n, 'start')[0].args[0]));

test('HALF step: the voice book takes the restarted envelope end (a later HALF still reaches the voice, a FULL cuts it)', T, async () => {
  const half = await envRig([{ trackIndex: 0, stepIndex: 0 }, { trackIndex: 0, stepIndex: 1, trig: 'half' }, { trackIndex: 0, stepIndex: 2, trig: 'half' }]);
  try {
    await half.player.play({ sceneSlot: 0 });
    half.fa.advance(400);
    const [v] = named(half.fa, 'fake-env.wav');
    assert.deepEqual(stops(half.fa, v), [[0.225], [0.35], [0.475]], 'the HALF at 0.31 restarts the envelope again: the voice sounds until 0.47');
  } finally { half.player.dispose(); half.fa.restore(); }

  const full = await envRig([{ trackIndex: 0, stepIndex: 0 }, { trackIndex: 0, stepIndex: 1, trig: 'half' }, { trackIndex: 0, stepIndex: 2 }]);
  try {
    await full.player.play({ sceneSlot: 0 });
    full.fa.advance(400);
    const [first] = named(full.fa, 'fake-env.wav');
    assert.deepEqual(stops(full.fa, first).at(-1), [0.318], 'the FULL at 0.31 cuts the voice the HALF kept sounding (4 ms fade)');
  } finally { full.player.dispose(); full.fa.restore(); }
});

test('a roll runs on across a scene change; a looping pad\'s roll ends with its loop at the boundary', T, async () => {
  const tracks = (pads) => Array.from({ length: 16 }, (_, i) => pads[i] || { sample: null });
  const roll = (track) => ({ trackIndex: track, stepIndex: 3, retrigCount: 8, retrigSpeed: 0 }); // 8 hits, 1/16 beat apart (31.25 ms at 120)
  const s0 = { slot: 0, name: 'fake 0', bpm: 0, effectiveBpm: 120, tracks: tracks([pad('fake-roll'), { ...pad('fake-loop'), bLoop: true }]),
    patterns: [{ index: 0, length: 4, events: [roll(0), roll(1)] }] };
  const s1 = { slot: 1, name: 'fake 1', bpm: 0, effectiveBpm: 120, tracks: tracks([null, null, pad('fake-next')]),
    patterns: [{ index: 0, length: 4, events: [{ trackIndex: 2, stepIndex: 0 }] }] };
  const { fa, player } = await envRig(null, [s0, s1]);
  try {
    await player.play({ sceneSlot: 0 });
    player.requestScene(1);
    fa.advance(800);
    assert.deepEqual(starts(fa, 'fake-next.wav'), [0.56], 'scene 1 starts at 0.56');
    assert.deepEqual(starts(fa, 'fake-roll.wav'), [0.435, 0.46625, 0.4975, 0.52875, 0.56, 0.59125, 0.6225, 0.65375], 'all 8 hits of the roll play');
    assert.deepEqual(starts(fa, 'fake-loop.wav'), [0.435, 0.46625, 0.4975, 0.52875], 'the looping pad stops rolling at the boundary');
  } finally { player.dispose(); fa.restore(); }
});
