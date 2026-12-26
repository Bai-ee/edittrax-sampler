// SP-16 preview player: transport and voice edge cases (rolls at the arrangement end, HALF after a one-shot ended, preview MUTE and rolls).
// Synthetic data, fake clock (fixtures/fake-audio.mjs).
import assert from 'node:assert/strict';
import test from 'node:test';
import { createPreviewPlayer } from '../sp16-preview-player.js';
import { parseSampleRef } from '../sp16-project-reader.js';
import { installFakeAudio, labelBytes } from './fixtures/fake-audio.mjs';
import { applySlotOp } from '../sp16-fx-edit.js';

const T = { timeout: 5000 };
const pad = (name, extra = {}) => ({ volume: 100, pan: 0, startSample: 0, lengthSample: 0, sample: parseSampleRef(`$Int0/%Smp/kit/${name}.wav`), ...extra });
const tracksOf = (pads) => Array.from({ length: 16 }, (_, i) => pads[i] || { sample: null });
const projectOf = (pads, events, extra = {}) => ({
  scenes: [{ slot: 0, name: 'fake 0', bpm: 0, effectiveBpm: 120, tracks: tracksOf(pads), patterns: [{ index: 0, length: 4, events }] }],
  rootId: 'fake-root', fileKey: 'fake-root:fake.prj', bpm: 120, swingRate: 0, arrangement: null, ...extra,
});
const r6 = (x) => Math.round(x * 1e6) / 1e6;
const starts = (fa, label) => fa.sources().filter((n) => fa.sourceLabel(n) === label).map((n) => r6(fa.ops(n, 'start')[0].args[0]));

async function rig(project, opts = {}) {
  const fa = installFakeAudio(opts);
  const events = [];
  const player = createPreviewPlayer({ loadBytes: async (src) => labelBytes(src.ref.split('/').pop()), onEvent: (ev) => events.push(ev) });
  player.setProject(project);
  await player.prime();
  await player.preloadScene(0, { wait: true });
  return { fa, player, events };
}

// 8 hits, 1/16 beat apart (31.25 ms at 120 BPM) from step 3: four ring inside the 4-step pattern, four would fall after its end
const roll = { trackIndex: 0, stepIndex: 3, retrigCount: 8, retrigSpeed: 0 };

test('arrangement end: a quick PLAY again fires no repeats left over from the roll that ran into the end', T, async () => {
  const project = projectOf([pad('fake-roll')], [roll], { arrangement: { rows: [{ scene: 0, pattern: 0, repeats: 1, bpm: 0 }] } });
  const { fa, player, events } = await rig(project);
  try {
    await player.play({ sceneSlot: 0, arr: true });
    fa.advance(575); // just past the end (0.56 s) and its 'ended' event, while the leftover repeats (0.59 s on) are still ahead
    assert.ok(events.some((e) => e.type === 'ended'), 'the arrangement ended');
    assert.deepEqual(starts(fa, 'fake-roll.wav'), [0.435, 0.46625, 0.4975, 0.52875], 'the roll stops at the arrangement end');
    assert.equal(await player.play({ sceneSlot: 0, arr: true }), true);
    const secondStart = fa.now();
    fa.advance(200);
    const early = starts(fa, 'fake-roll.wav').filter((t) => t >= 0.56 && t < secondStart + 0.375);
    assert.deepEqual(early, [], 'no stale repeat before the new run reaches step 3');
  } finally { player.dispose(); fa.restore(); }
});

test('HALF after a one-shot reached its natural end: nothing applies, the pad does not flash', T, async () => {
  // a 0.2 s sample; HOLD 0.08 s + RELEASE 0.08 s: the FULL at 0.06 ends at 0.22, the sample itself at 0.26
  const env = { attackNorm: 0, holdNorm: 0.05, releaseNorm: 0.05 };
  const events = [{ trackIndex: 0, stepIndex: 0 }, { trackIndex: 0, stepIndex: 1, trig: 'half' }, { trackIndex: 0, stepIndex: 2, trig: 'half' }];
  const { fa, player, events: ui } = await rig(projectOf([pad('fake-short', { ampEnv: env })], events), { duration: 0.2 });
  try {
    await player.play({ sceneSlot: 0 });
    fa.advance(400);
    const [v] = fa.sources().filter((n) => fa.sourceLabel(n) === 'fake-short.wav');
    assert.deepEqual(fa.ops(v, 'stop').map((e) => e.args.map(r6)), [[0.225], [0.265]], 'the HALF at 0.185 keeps the voice only to the sample end (0.26)');
    const triggers = ui.filter((e) => e.type === 'trigger').length;
    assert.equal(triggers, 2, 'the HALF at 0.31 falls after the sample ended: no trigger event');
  } finally { player.dispose(); fa.restore(); }
});

test('HALF with a pitch-down lock: the capped end follows the slower rate (the sample is not cut early)', T, async () => {
  const env = { attackNorm: 0, holdNorm: 0.05, releaseNorm: 0.05 };
  // FULL at 0.06 (0.2 s sample ends at 0.26); HALF at 0.185 an octave down: the 0.075 s left now takes 0.15 s, so the sample ends at 0.335
  const events = [{ trackIndex: 0, stepIndex: 0 }, { trackIndex: 0, stepIndex: 1, trig: 'half', pitch: -1200 }];
  const { fa, player } = await rig(projectOf([pad('fake-short', { ampEnv: env })], events), { duration: 0.2 });
  try {
    await player.play({ sceneSlot: 0 });
    fa.advance(400);
    const [v] = fa.sources().filter((n) => fa.sourceLabel(n) === 'fake-short.wav');
    assert.deepEqual(fa.ops(v, 'stop').map((e) => e.args.map(r6)), [[0.225], [0.34]], 'ends at the slowed sample end (0.335) plus the tail');
  } finally { player.dispose(); fa.restore(); }
});

test('preview MUTE ends the track\'s running roll from the next step, as it silences the track\'s own hits', T, async () => {
  const { fa, player } = await rig(projectOf([pad('fake-roll')], [roll]));
  try {
    await player.play({ sceneSlot: 0 });
    fa.advance(400); // step 3 and its first four repeats (to 0.53) are scheduled; the other four (0.56 on) wait in the queue
    player.setPreviewMute(0, true);
    fa.advance(800);
    assert.deepEqual(starts(fa, 'fake-roll.wav'), [0.435, 0.46625, 0.4975, 0.52875], 'no repeat after the mute');
  } finally { player.dispose(); fa.restore(); }
});

test('isEnding: true from the arrangement\'s last step until its ended event, false before and after', T, async () => {
  const project = projectOf([pad('fake-roll')], [roll], { arrangement: { rows: [{ scene: 0, pattern: 0, repeats: 1, bpm: 0 }] } });
  const { fa, player, events } = await rig(project);
  try {
    await player.play({ sceneSlot: 0, arr: true });
    fa.advance(100);
    assert.equal(player.isEnding(), false, 'mid-arrangement');
    fa.advance(400); // the last step (0.435) is scheduled, the end (0.56) not reached
    assert.equal(player.isPlaying(), false, 'the sequence is over');
    assert.equal(player.isEnding(), true, 'its end is still to come');
    fa.advance(100);
    assert.ok(events.some((e) => e.type === 'ended'));
    assert.equal(player.isEnding(), false, 'after the ended event');
  } finally { player.dispose(); fa.restore(); }
});

test('the player characterization header describes what it covers (no cleanup-plan words)', async () => {
  const { readFileSync } = await import('node:fs');
  const head = readFileSync(new URL('./sp16-player-characterization.test.js', import.meta.url), 'utf8').split('\n').filter((l) => l.startsWith('//')).join('\n');
  assert.doesNotMatch(head, /audit|phase 5/i);
});

test('soft STOP while the arrangement is ending: the FX tails still end with the arrangement', T, async () => {
  const blank = { exists: true, type: 'Off', bypass: false, sync: false, t1: 'FilterTypeOff', t2: 'FilterTypeOff', x: Array(12).fill(0), names: Array(6).fill('None'), values: Array(12).fill(null), known: true, child: false };
  const slotOf = (type) => applySlotOp(blank, { op: 'fx-type', type }, 'insert', 0);
  const off = () => [slotOf('Off'), slotOf('Off'), slotOf('Off')];
  const fx = { assignMode: 'Master', effectMode: 'EffectModeSend', busBoth: false, send: slotOf('Off'), master: slotOf('Off'),
    tracks: Array.from({ length: 16 }, (_, i) => ({ trackMode: 'Sample', sendAmount: 0, slots: i === 0 ? [slotOf('FxType_InsertDelay'), slotOf('Off'), slotOf('Off')] : off() })) };
  const project = projectOf([pad('fake-fx')], [{ trackIndex: 0, stepIndex: 0 }], { arrangement: { rows: [{ scene: 0, pattern: 0, repeats: 1, bpm: 0 }] } });
  project.scenes[0].fx = fx;
  const { fa, player } = await rig(project);
  try {
    await player.play({ sceneSlot: 0, arr: true });
    fa.advance(400); // the last step (0.435) is scheduled, the end (0.56) is not reached
    assert.ok(player.liveState().voices[0].stripSig, 'the hit runs through its insert delay');
    assert.equal(player.isEnding(), true);
    player.stopSoft();
    fa.advance(400);
    assert.equal(player.liveState().voices[0].stripSig, null, 'the delay strip was reset at the arrangement end');
  } finally { player.dispose(); fa.restore(); }
});
