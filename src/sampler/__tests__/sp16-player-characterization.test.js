// Characterization of the createPreviewPlayer driver (A1-A11): the golden schedule (swing, offsets, timed tracks, retriggers), scene
// boundaries, mono cut and choke groups, preview mute and solo, pause / resume, soft and hard STOP, the arrangement end, dispose / revive,
// setProject, gain and arrangement overrides, and the HALF step envelope.
// A refactor of sp16-preview-player.js must leave every assertion here unchanged.
// The scheduler runs on the virtual clock of fixtures/fake-audio.mjs: no real timers, no real audio. Synthetic data only.
// Not characterized: what happens when a source ends (the fake never fires onended). Each test has a 5 s timeout: a load that
// never settles would otherwise wait on a virtual timer forever.
import assert from 'node:assert/strict';
import test from 'node:test';
import { createPreviewPlayer } from '../sp16-preview-player.js';
import { parseSampleRef } from '../sp16-project-reader.js';
import { installFakeAudio, labelBytes, flush } from './fixtures/fake-audio.mjs';

const T = { timeout: 5000 };
const r6 = (x) => (typeof x === 'number' ? Math.round(x * 1e6) / 1e6 : x);
const pad = (name, extra = {}) => ({
  volume: 100, pan: 0, startSample: 0, lengthSample: 0, sample: parseSampleRef(`$Int0/%Smp/kit/${name}.wav`), ...extra,
});
const emptyPad = () => ({ sample: null });
const tracksOf = (pads) => Array.from({ length: 16 }, (_, i) => pads[i] || emptyPad());
const sceneOf = (slot, pads, patterns, extra = {}) => ({ slot, name: `fake ${slot}`, bpm: 0, effectiveBpm: 120, tracks: tracksOf(pads), patterns, ...extra });
const projectOf = (scenes, extra = {}) => ({ scenes, rootId: 'fake-root', fileKey: 'fake-root:fake.prj', bpm: 120, swingRate: 0, arrangement: null, ...extra });
const hits = (track, steps, extra = {}) => steps.map((s) => ({ trackIndex: track, stepIndex: s, ...extra }));

/** A player on the fake clock with every sample of scene 0 decoded. loadBytes returns the file name as bytes (the buffer label). */
async function rig(project, { duration = 1, state = 'running', preload = [0], loadBytes } = {}) {
  const fa = installFakeAudio({ duration, state });
  const ticks = [];
  const events = [];
  const player = createPreviewPlayer({
    loadBytes: loadBytes || (async (src) => labelBytes(src.ref.split('/').pop())),
    onSchedule: (t) => ticks.push(t),
    onEvent: (ev) => events.push({ ...ev, now: fa.now() }),
  });
  try {
    player.setProject(project);
    if (state === 'running') {
      await player.prime();
      for (const slot of preload) await player.preloadScene(slot, { wait: true });
    }
  } catch (err) { player.dispose(); fa.restore(); throw err; } // never leave the fake timers installed
  return { fa, player, ticks, events };
}

const startsOf = (fa) => fa.sources().map((n) => ({ n, s: fa.ops(n, 'start')[0] })).filter((x) => x.s)
  .map(({ n, s }) => [fa.sourceLabel(n), ...s.args.map(r6)]);
const sourcesNamed = (fa, label) => fa.sources().filter((n) => fa.sourceLabel(n) === label);
const envGain = (source) => source.connections[0]; // source -> gain (envelope x velocity) -> level -> panner
const levelGain = (source) => envGain(source).connections[0];
const opsR = (fa, node, prefix) => fa.ops(node).filter((e) => e.op.startsWith(prefix)).map((e) => [e.op, ...e.args.map(r6)]);
const highpassOf = (fa) => fa.ctx().nodes.find((n) => n.kind === 'biquad' && n.type === 'highpass');
const masterOf = (fa) => fa.ctx().nodes.find((n) => n.kind === 'gain' && n.connections.includes(highpassOf(fa))); // master -> highpass
const stopsOf = (fa, n) => fa.ops(n, 'stop').map((e) => e.args.map(r6));
const startAt = (fa, n) => r6(fa.ops(n, 'start')[0].args[0]);
const fade = (at, end) => [['gain.cancelScheduledValues', at], ['gain.setValueAtTime', 1, at], ['gain.linearRampToValueAtTime', 0, end]]; // the 4 ms cut fade

test('A1 golden schedule: two bars with swing, track offset, a timed track and a retrigger', T, async () => {
  const pads = [pad('fake-t0'), pad('fake-t1'), pad('fake-t2', { seq: { offset: 6 } }), pad('fake-t3'), pad('fake-t4')];
  const rates = Array(16).fill(2);
  rates[3] = 4; // 48 ticks: one hit every other 16th, walking pattern steps 0, 1, 2, ...
  const timing = { reset: 0, rates, lengths: Array(16).fill(0), starts: Array(16).fill(0) };
  const events = [
    ...hits(0, [0, 4, 8, 12]), ...hits(1, [1, 5, 9, 13]), ...hits(2, [2]), ...hits(3, [0, 1, 2, 3]),
    { trackIndex: 4, stepIndex: 8, retrigCount: 3, retrigSpeed: 4 },
  ];
  const project = projectOf([sceneOf(0, pads, [{ index: 0, length: 16, events, timing }])], { swingRate: 25 });
  const { fa, player, ticks, events: ui } = await rig(project, { duration: 0.05 });
  try {
    assert.equal(await player.play({ sceneSlot: 0 }), true);
    fa.advance(4000);
    const twoBars = startsOf(fa).filter((s) => s[1] < 4.06 - 1e-9);
    assert.deepEqual(twoBars, [
      ['fake-t0.wav', 0.06, 0, 0.05], ['fake-t3.wav', 0.06, 0, 0.05], ['fake-t1.wav', 0.2475, 0, 0.05],
      ['fake-t2.wav', 0.34125, 0, 0.05], ['fake-t3.wav', 0.31, 0, 0.05], ['fake-t0.wav', 0.56, 0, 0.05],
      ['fake-t3.wav', 0.56, 0, 0.05], ['fake-t1.wav', 0.7475, 0, 0.05], ['fake-t3.wav', 0.81, 0, 0.05],
      ['fake-t0.wav', 1.06, 0, 0.05], ['fake-t4.wav', 1.06, 0, 0.05], ['fake-t1.wav', 1.2475, 0, 0.05],
      ['fake-t4.wav', 1.185, 0, 0.05], ['fake-t4.wav', 1.31, 0, 0.05], ['fake-t0.wav', 1.56, 0, 0.05],
      ['fake-t1.wav', 1.7475, 0, 0.05], ['fake-t0.wav', 2.06, 0, 0.05], ['fake-t1.wav', 2.2475, 0, 0.05],
      ['fake-t2.wav', 2.34125, 0, 0.05], ['fake-t0.wav', 2.56, 0, 0.05], ['fake-t1.wav', 2.7475, 0, 0.05],
      ['fake-t0.wav', 3.06, 0, 0.05], ['fake-t4.wav', 3.06, 0, 0.05], ['fake-t1.wav', 3.2475, 0, 0.05],
      ['fake-t4.wav', 3.185, 0, 0.05], ['fake-t4.wav', 3.31, 0, 0.05], ['fake-t0.wav', 3.56, 0, 0.05],
      ['fake-t1.wav', 3.7475, 0, 0.05],
    ]);
    // onSchedule sees every 16th in order, before audio time; the timed track's hits sit on its own grid
    assert.deepEqual(ticks.slice(0, 32).map((t) => t.step), Array.from({ length: 32 }, (_, i) => i % 16));
    assert.deepEqual(ticks.slice(0, 32).map((t) => t.wrapped), Array.from({ length: 32 }, (_, i) => i % 16 === 0));
    assert.deepEqual(ticks[2].events.map((e) => [e.trackIndex, e.stepIndex, e.offset]), [[2, 2, undefined], [3, 1, undefined]]);
    // step UI events carry the audio time of the step; trigger events fire at the voice's start time
    const steps = ui.filter((e) => e.type === 'step').slice(0, 3).map((e) => [e.tick.step, r6(e.tick.at), e.tick.events]);
    assert.deepEqual(steps, [[0, 0.06, undefined], [1, 0.185, undefined], [2, 0.31, undefined]]);
    const firstTriggers = ui.filter((e) => e.type === 'trigger').slice(0, 5).map((e) => e.track);
    assert.deepEqual(firstTriggers, [0, 3, 1, 3, 2], 'UI queue flushes in push order per pump');
    assert.ok(ui.every((e) => e.type !== 'step' || e.now >= e.tick.at - 1e-9), 'a step event is never early');
  } finally { player.dispose(); fa.restore(); }
});

test('A2 scene boundary: looping voices of the old scene fade at the boundary, one-shots and rolls ring on', T, async () => {
  const s0 = sceneOf(0, [pad('fake-loop', { bLoop: true }), null, pad('fake-long'), pad('fake-roll')], [{
    index: 0, length: 4, events: [...hits(0, [0]), ...hits(2, [0]), { trackIndex: 3, stepIndex: 3, retrigCount: 8, retrigSpeed: 0 }],
  }]);
  const s1 = sceneOf(1, [null, pad('fake-next')], [{ index: 0, length: 4, events: hits(1, [0]) }]);
  const { fa, player, ticks } = await rig(projectOf([s0, s1]), { preload: [0, 1] });
  try {
    await player.play({ sceneSlot: 0 });
    player.requestScene(1);
    fa.advance(700);
    assert.deepEqual(ticks.map((t) => t.sceneSlot), [0, 0, 0, 0, 1, 1]);
    const [loop] = sourcesNamed(fa, 'fake-loop.wav');
    assert.deepEqual(opsR(fa, envGain(loop), 'gain.'), fade(0.56, 0.564));
    assert.deepEqual(stopsOf(fa, loop), [[0.568]]);
    const [long] = sourcesNamed(fa, 'fake-long.wav');
    assert.deepEqual(fa.ops(long, 'stop'), [], 'a one-shot of the old scene is not cut at the boundary');
    const roll = sourcesNamed(fa, 'fake-roll.wav').map((n) => startAt(fa, n));
    assert.deepEqual(roll, [0.435, 0.46625, 0.4975, 0.52875, 0.56, 0.59125, 0.6225, 0.65375], 'the roll plays all 8 hits across the boundary');
    assert.deepEqual(sourcesNamed(fa, 'fake-next.wav').map((n) => startAt(fa, n)), [0.56]);
  } finally { player.dispose(); fa.restore(); }
});

test('A3 mono cut per track and choke groups (> 0 only); an ended voice is not cut', T, async () => {
  const pads = [
    pad('fake-mono'), pad('fake-ch1a', { chokeGroup: 1 }), pad('fake-ch1b', { chokeGroup: 1 }), null, null,
    pad('fake-z0a', { chokeGroup: 0 }), pad('fake-z0b', { chokeGroup: 0 }), pad('fake-short', { lengthSample: 2205 }),
  ];
  const events = [...hits(0, [0, 1]), ...hits(1, [0]), ...hits(2, [2]), ...hits(5, [0]), ...hits(6, [2]), ...hits(7, [0, 1])];
  const { fa, player } = await rig(projectOf([sceneOf(0, pads, [{ index: 0, length: 4, events }])]));
  try {
    await player.play({ sceneSlot: 0 });
    fa.advance(350);
    const cut = (label, i = 0) => {
      const n = sourcesNamed(fa, label)[i];
      return { gain: opsR(fa, envGain(n), 'gain.'), stop: stopsOf(fa, n) };
    };
    assert.deepEqual(cut('fake-mono.wav'), {
      gain: fade(0.185, 0.189),
      stop: [[0.193]],
    });
    assert.deepEqual(cut('fake-mono.wav', 1), { gain: [], stop: [] });
    assert.deepEqual(cut('fake-ch1a.wav'), {
      gain: fade(0.31, 0.314),
      stop: [[0.318]],
    });
    assert.deepEqual(cut('fake-z0a.wav'), { gain: [], stop: [] }, 'choke group 0 is not a group');
    assert.deepEqual(cut('fake-short.wav'), { gain: [], stop: [] }, 'a voice that already ended is not cut');
  } finally { player.dispose(); fa.restore(); }
});

test('A4 setPreviewMute takes the next step; a saved solo mask replaces pad solos; a muted track gives up its solo', T, async () => {
  const pads = [pad('fake-a'), pad('fake-b'), pad('fake-c', { soloSetting: true })];
  const evs = [...hits(0, [0, 1, 2, 3]), ...hits(1, [0, 1, 2, 3]), ...hits(2, [0, 1, 2, 3])];
  const solo = Array(16).fill(false);
  solo[1] = true;
  const scenes = [
    sceneOf(0, pads, [{ index: 0, length: 4, events: evs }, { index: 1, length: 4, events: evs, appSolos: solo }]),
  ];
  const { fa, player, ticks } = await rig(projectOf(scenes));
  const tracksAt = (from, to) => ticks.slice(from, to).map((t) => t.events.map((e) => e.trackIndex));
  try {
    await player.play({ sceneSlot: 0, patternIndex: 0 });
    fa.advance(100);
    assert.deepEqual(tracksAt(0), [[2], [2]], 'pad soloSetting on track 2: only it sounds');
    player.setPreviewMute(2, true);
    fa.advance(125);
    assert.deepEqual(tracksAt(2), [[0, 1]], 'a preview mute on the only soloed track silences it and drops its solo: the rest play');
    player.setPreviewMute(2, null);
    player.setPreviewMute(0, true);
    fa.advance(125);
    assert.deepEqual(tracksAt(3), [[2]]);
    player.setPreviewMute(0, null);
    player.requestPattern(1);
    fa.advance(1000);
    assert.deepEqual(tracksAt(4, 8), [[2], [2], [2], [2]], 'the requested pattern waits for the next pattern end');
    assert.deepEqual(tracksAt(8, 12), [[1], [1], [1], [1]], 'appSolos replaces the pad soloSetting');
    player.setPreviewMute(1, true);
    fa.advance(125);
    assert.deepEqual(tracksAt(12), [[0, 2]], 'muting the only soloed track drops the solo: the plain tracks play');
  } finally { player.dispose(); fa.restore(); }
});

test('A5 pause keeps the position and stops the timer; resume carries on 60 ms ahead', T, async () => {
  const pads = [pad('fake-loop', { bLoop: true }), pad('fake-hit')];
  const evs = [...hits(0, [0]), ...hits(1, [0, 1, 2, 3])];
  const { fa, player, ticks, events } = await rig(projectOf([sceneOf(0, pads, [{ index: 0, length: 4, events: evs }])]));
  try {
    assert.equal(player.pause(), false, 'nothing running yet');
    await player.play({ sceneSlot: 0 });
    fa.advance(300);
    assert.deepEqual(ticks.map((t) => t.step), [0, 1, 2]);
    assert.equal(player.pause(), true);
    assert.equal(player.pause(), false, 'already paused');
    assert.deepEqual(fa.timerCount(), { intervals: 0, timeouts: 0 });
    assert.equal(player.isPaused(), true);
    assert.equal(player.isPlaying(), true, 'paused still counts as playing');
    const [loop] = sourcesNamed(fa, 'fake-loop.wav');
    assert.deepEqual(opsR(fa, envGain(loop), 'gain.'), fade(0.31, 0.314));
    const stepsBefore = events.filter((e) => e.type === 'step').length;
    fa.advance(1000);
    assert.equal(ticks.length, 3);
    assert.equal(events.filter((e) => e.type === 'step').length, stepsBefore, 'pending UI events were dropped');
    assert.equal(await player.resume(), true);
    assert.equal(await player.resume(), false, 'not paused any more');
    assert.deepEqual([ticks[3].step, startAt(fa, sourcesNamed(fa, 'fake-hit.wav')[3])], [3, 1.36]);
    assert.deepEqual(fa.timerCount(), { intervals: 1, timeouts: 0 });
  } finally { player.dispose(); fa.restore(); }
});

test('A6 stopSoft ends the sequence and fades loops only; stop ramps the master and stops every voice', T, async () => {
  const pads = [pad('fake-loop', { bLoop: true }), pad('fake-hit')];
  const { fa, player } = await rig(projectOf([sceneOf(0, pads, [{ index: 0, length: 4, events: [...hits(0, [0]), ...hits(1, [0])] }])]));
  try {
    await player.play({ sceneSlot: 0 });
    fa.advance(100);
    const master = masterOf(fa);
    const masterBefore = fa.ops(master).length;
    player.stopSoft();
    assert.equal(player.isPlaying(), false);
    assert.deepEqual(fa.timerCount(), { intervals: 0, timeouts: 0 });
    const [loop] = sourcesNamed(fa, 'fake-loop.wav');
    const [hit] = sourcesNamed(fa, 'fake-hit.wav');
    assert.deepEqual(opsR(fa, envGain(loop), 'gain.'), fade(0.11, 0.114));
    assert.deepEqual(fa.ops(hit, 'stop'), [], 'a one-shot rings on after the first STOP');
    assert.equal(fa.ops(master).length, masterBefore, 'stopSoft leaves the master alone');
    player.stop();
    assert.deepEqual(opsR(fa, master, '').slice(masterBefore), [
      ['gain.cancelScheduledValues', 0.1], ['gain.setValueAtTime', 0.9, 0.1], ['gain.linearRampToValueAtTime', 0, 0.11],
      ['gain.setValueAtTime', 0.9, 0.115], ['disconnect'], ['connect', highpassOf(fa).id],
    ]);
    assert.deepEqual(stopsOf(fa, hit), [[0.112]]);
    assert.deepEqual(stopsOf(fa, loop), [[0.118], [0.112]]);
    assert.equal(await player.play({ sceneSlot: 0 }), true);
    assert.equal(startAt(fa, sourcesNamed(fa, 'fake-hit.wav')[1]), 0.16, 'next PLAY: 60 ms ahead (past the duck)');
  } finally { player.dispose(); fa.restore(); }
});

test('A7 arrangement end: last tick, every voice fades at the end, ended event, timer stops', T, async () => {
  const pads = [pad('fake-loop', { bLoop: true })];
  const arrangement = { rows: [{ scene: 0, pattern: 0, repeats: 2, bpm: 0 }] };
  const { fa, player, ticks, events } = await rig(projectOf([sceneOf(0, pads, [{ index: 0, length: 4, events: hits(0, [0]) }])], { arrangement }));
  try {
    assert.equal(await player.play({ sceneSlot: 0, arr: true }), true);
    fa.advance(2000);
    assert.deepEqual(ticks.map((t) => [t.step, t.arrRow, t.last]), [
      [0, 0, false], [1, 0, false], [2, 0, false], [3, 0, false], [0, 0, false], [1, 0, false], [2, 0, false], [3, 0, true],
    ]);
    const [first, second] = sourcesNamed(fa, 'fake-loop.wav');
    assert.deepEqual(stopsOf(fa, first), [[0.568]], 'the repeat retriggers the loop (mono cut)');
    assert.deepEqual(opsR(fa, envGain(second), 'gain.'), fade(1.06, 1.064));
    const ended = events.filter((e) => e.type === 'ended');
    assert.deepEqual(ended.map((e) => r6(e.now)), [1.075], 'flushed by the first pump at or after 1.06');
    assert.equal(player.isPlaying(), false);
    assert.deepEqual(fa.timerCount(), { intervals: 0, timeouts: 0 });
  } finally { player.dispose(); fa.restore(); }
});

test('A8 dispose closes the context and refuses play; revive makes a fresh context', T, async () => {
  const { fa, player } = await rig(projectOf([sceneOf(0, [pad('fake-a')], [{ index: 0, length: 4, events: hits(0, [0]) }])]));
  try {
    await player.play({ sceneSlot: 0 });
    fa.advance(100);
    const first = fa.ctx();
    player.dispose();
    assert.equal(first.closed, true);
    assert.equal(player.isPlaying(), false);
    assert.equal(player.now(), 0);
    assert.equal(await player.play({ sceneSlot: 0 }), false);
    assert.equal(await player.prime(), false);
    assert.equal(fa.contexts.length, 1);
    player.revive();
    assert.equal(await player.play({ sceneSlot: 0 }), true);
    assert.equal(fa.contexts.length, 2);
    assert.notEqual(fa.ctx(), first);
    fa.advance(100);
    assert.equal(sourcesNamed(fa, 'fake-a.wav').length, 0, 'the sample cache went with dispose: the first hit only requests it');
    await flush(20);
    fa.advance(500);
    assert.equal(sourcesNamed(fa, 'fake-a.wav').length, 1, 'it plays once decoded, on the next pass');
  } finally { player.dispose(); fa.restore(); }
});

test('A9 setProject drops in-flight loads, cancels a waiting play and stops a running one', T, async () => {
  let release;
  const gate = new Promise((r) => { release = r; });
  const p1 = projectOf([sceneOf(0, [pad('fake-a')], [{ index: 0, length: 4, events: hits(0, [0, 1, 2, 3]) }])]);
  const p2 = { ...p1, rootId: 'fake-root-2', fileKey: 'fake-root-2:other.prj' };
  const { fa, player, ticks, events } = await rig(p1, { preload: [], loadBytes: async (src) => { await gate; return labelBytes(src.ref); } });
  try {
    player.preloadScene(0);
    assert.deepEqual(events.map((e) => [e.type, e.status]), [['sample', 'loading']]);
    player.setProject(p2);
    release();
    await flush(20);
    assert.deepEqual(events.map((e) => [e.type, e.status]), [['sample', 'loading']], 'the old project\'s result is dropped');
    assert.equal(player.getDecoded(0, 0), null);
    assert.equal(ticks.length, 0);
  } finally { player.dispose(); fa.restore(); }

  const s = await rig(p1, { state: 'suspended' });
  try {
    const waiting = s.player.play({ sceneSlot: 0 });
    s.player.setProject(p2);
    assert.equal(await waiting, null, 'a play waiting on the context is cancelled');
    assert.equal(s.ticks.length, 0);
  } finally { s.player.dispose(); s.fa.restore(); }

  const run = await rig(p1);
  try {
    run.player.setPreviewMute(0, true);
    run.player.setTrackGainDb(0, -6);
    await run.player.play({ sceneSlot: 0 });
    run.fa.advance(100);
    assert.equal(run.ticks.length, 2);
    run.player.setProject(p2);
    assert.equal(run.player.isPlaying(), false);
    assert.deepEqual(run.fa.timerCount().intervals, 0);
    run.fa.advance(500);
    assert.equal(run.ticks.length, 2);
    await run.player.play({ sceneSlot: 0 });
    run.fa.advance(25);
    assert.deepEqual(run.ticks[2].events.map((e) => e.trackIndex), [0], 'setProject clears preview mutes');
  } finally { run.player.dispose(); run.fa.restore(); }
});

test('A10 setTrackGainDb replaces the pad volume; setArrangement / setProjectArrangement rebuild the walk', T, async () => {
  const s0 = sceneOf(0, [pad('fake-a', { volume: 50 })], [{ index: 0, length: 2, events: hits(0, [0]) }]);
  const s1 = sceneOf(1, [pad('fake-b')], [{ index: 0, length: 2, events: hits(0, [0]) }]);
  const s2 = sceneOf(2, [pad('fake-c')], [{ index: 0, length: 2, events: hits(0, [0]) }]);
  const fileRows = [{ scene: 0, pattern: 0, repeats: 1, bpm: 0 }];
  const { fa, player, ticks } = await rig(projectOf([s0, s1, s2], { arrangement: { rows: fileRows } }), { preload: [0, 1, 2] });
  const level = () => r6(levelGain(fa.sources().at(-1)).gain.value);
  try {
    await player.audition(0, 0);
    assert.equal(level(), 0.5, 'pad volume / 100');
    player.setTrackGainDb(0, -6);
    await player.audition(0, 0);
    assert.equal(level(), r6(10 ** (-6 / 20)));
    player.setTrackGainDb(0, -12, 0);
    await player.audition(0, 0);
    assert.equal(level(), r6(10 ** (-12 / 20)), 'a scene-scoped gain wins over the all-scene one');
    await player.audition(1, 0);
    assert.equal(level(), r6(10 ** (-6 / 20)), 'other scenes keep the all-scene gain');
    player.setTrackGainDb(0, null, 0);
    player.setTrackGainDb(0, undefined);
    await player.audition(0, 0);
    assert.equal(level(), 0.5);

    const walk = async () => {
      ticks.length = 0;
      await player.play({ sceneSlot: 0, arr: true });
      fa.advance(400);
      return ticks.map((t) => t.sceneSlot);
    };
    assert.deepEqual(await walk(), [0, 0]);
    const override = [{ scene: 1, pattern: 0, repeats: 2, bpm: 0 }];
    await player.play({ sceneSlot: 0 });
    player.setArrangement(override);
    assert.equal(player.isPlaying(), false, 'setArrangement stops');
    assert.equal(player.getArrangementOverride(), override);
    assert.deepEqual(await walk(), [1, 1, 1, 1]);
    player.setProjectArrangement({ rows: [{ scene: 2, pattern: 0, repeats: 1, bpm: 0 }] });
    assert.deepEqual(await walk(), [1, 1, 1, 1], 'an AUTO ARR override keeps winning');
    player.setArrangement(null);
    assert.equal(player.getArrangementOverride(), null);
    assert.deepEqual(await walk(), [2, 2], 'clearing it walks the edited file rows');
    player.setProjectArrangement({ rows: [{ scene: 1, pattern: 0, repeats: 1, bpm: 0 }] });
    assert.deepEqual(await walk(), [1, 1]);
  } finally { player.dispose(); fa.restore(); }
});

test('A11 HALF step restarts the envelope on the sounding voice; the voice book takes the new end', T, async () => {
  // HOLD 0.05 -> 0.08 s, RELEASE 0.05 -> 0.08 s: a FULL voice ends 0.16 s after its trigger
  const env = { attackNorm: 0, holdNorm: 0.05, releaseNorm: 0.05 };
  const events = [{ trackIndex: 0, stepIndex: 0 }, { trackIndex: 0, stepIndex: 1, trig: 'half' }, { trackIndex: 0, stepIndex: 2, trig: 'half' }];
  const { fa, player, events: ui } = await rig(projectOf([sceneOf(0, [pad('fake-env', { ampEnv: env })], [{ index: 0, length: 4, events }])]));
  try {
    await player.play({ sceneSlot: 0 });
    fa.advance(400);
    const voices = sourcesNamed(fa, 'fake-env.wav');
    assert.equal(voices.length, 1, 'HALF never starts a sample');
    const [v] = voices;
    assert.deepEqual(fa.ops(v, 'start').map((e) => e.args.map(r6)), [[0.06, 0, 1]]);
    assert.deepEqual(stopsOf(fa, v), [[0.225], [0.35], [0.475]], 'FULL end, then each restarted envelope\'s end');
    assert.deepEqual(opsR(fa, envGain(v), 'gain.'), [
      ['gain.setValueAtTime', 1, 0.06], ['gain.setValueAtTime', 1, 0.14], ['gain.linearRampToValueAtTime', 0, 0.22],
      ['gain.cancelScheduledValues', 0.185], ['gain.setValueAtTime', 1, 0.185],
      ['gain.setValueAtTime', 1, 0.185], ['gain.setValueAtTime', 1, 0.265], ['gain.linearRampToValueAtTime', 0, 0.345],
      ['gain.cancelScheduledValues', 0.31], ['gain.setValueAtTime', 1, 0.31],
      ['gain.setValueAtTime', 1, 0.31], ['gain.setValueAtTime', 1, 0.39], ['gain.linearRampToValueAtTime', 0, 0.47],
    ], 'the HALF at 0.31 reaches the voice the first HALF kept sounding until 0.35');
    assert.deepEqual(ui.filter((e) => e.type === 'trigger').map((e) => r6(e.now)), [0.075, 0.2, 0.325], 'a trigger event for each step');
  } finally { player.dispose(); fa.restore(); }
});
