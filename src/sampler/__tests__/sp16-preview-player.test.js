import test from 'node:test';
import assert from 'node:assert/strict';
import {
  stepSeconds, patternSteps, audibleTracks, sniffSampleRate, voiceParams, sampleSourceFor, padSampleName,
  createVoiceTracks, createSequencer, resolveRowBpms, createGuard, chokeGroupOf, resyncNextTime, planEviction, pcmBytes, decodableBuffer,
} from '../sp16-preview-player.js';
import { parseSampleRef } from '../sp16-project-reader.js';

const pad = (extra = {}) => ({ volume: 100, pan: 0, startSample: 0, lengthSample: 0, sample: parseSampleRef('$Int0/%Smp/a/kick.wav'), ...extra });
const scene = (slot, { patterns = [], pads = {}, bpm = 0, effectiveBpm = 120 } = {}) => ({
  slot, name: `s${slot}`, bpm, effectiveBpm, tracks: Array.from({ length: 16 }, (_, i) => pads[i] || { notEmulated: [], sample: null }), patterns,
});
const pat = (index, length, events, extra = {}) => ({ index, length, events, trackMutes: Array(16).fill(false), trackSolos: Array(16).fill(false), ...extra });
const ev = (trackIndex, stepIndex, extra = {}) => ({ trackIndex, stepIndex, ...extra });

function run(seq, n) { const out = []; for (let i = 0; i < n; i += 1) out.push(seq.next()); return out; }

test('step timing: 16th at bpm', () => {
  assert.equal(stepSeconds(120), 0.125);
  assert.equal(stepSeconds(60), 0.25);
  assert.equal(stepSeconds(0), 0.125, 'bad bpm falls back to 120');
});

test('pattern length: stored 1..64, else 16', () => {
  assert.equal(patternSteps({ length: 32 }), 32);
  assert.equal(patternSteps({ length: 200 }), 64);
  assert.equal(patternSteps({}), 16);
  assert.equal(patternSteps(null), 16);
});

test('pattern loop: steps count up, wrap at length, events land on their step', () => {
  const seq = createSequencer({ scenes: [scene(0, { patterns: [pat(0, 4, [ev(0, 0), ev(1, 2), ev(2, 9)])] })], projectBpm: 120 });
  assert.equal(seq.start({ sceneSlot: 0 }), true);
  const ticks = run(seq, 9);
  assert.deepEqual(ticks.map((t) => t.step), [0, 1, 2, 3, 0, 1, 2, 3, 0]);
  assert.deepEqual(ticks.map((t) => t.events.map((e) => e.trackIndex)), [[0], [], [1], [], [0], [], [1], [], [0]], 'step 9 event (beyond length) never plays');
  assert.deepEqual(ticks.map((t) => t.wrapped), [true, false, false, false, true, false, false, false, true]);
});

test('bpm: scene bpm wins, 0 inherits the project via effectiveBpm', () => {
  const seq = createSequencer({ scenes: [scene(0, { bpm: 90, effectiveBpm: 90 }), scene(1, { bpm: 0, effectiveBpm: 100 })], projectBpm: 100 });
  seq.start({ sceneSlot: 0 });
  assert.equal(seq.next().bpm, 90);
  seq.start({ sceneSlot: 1 });
  assert.equal(seq.next().bpm, 100);
});

test('mute / solo: pattern mutes, pad mutes, solos override', () => {
  const pads = [pad({ muteSetting: true }), pad(), pad({ soloSetting: false })];
  assert.deepEqual(audibleTracks(null, pads).slice(0, 3), [false, true, true]);
  const withMute = pat(0, 16, [], { trackMutes: Array.from({ length: 16 }, (_, i) => i === 2) });
  assert.deepEqual(audibleTracks(withMute, pads).slice(0, 3), [false, true, false]);
  const withSolo = pat(0, 16, [], { trackSolos: Array.from({ length: 16 }, (_, i) => i === 2) });
  const a = audibleTracks(withSolo, pads);
  assert.equal(a.filter(Boolean).length, 1);
  assert.equal(a[2], true);
  assert.equal(audibleTracks(null, [pad({ soloSetting: true }), pad()]).slice(0, 2).join(), 'true,false', 'pad solo silences the rest');
});

test('muted tracks do not trigger in the sequencer', () => {
  const s = scene(0, { pads: { 0: pad({ muteSetting: true }), 1: pad() }, patterns: [pat(0, 2, [ev(0, 0), ev(1, 0)], { trackMutes: Array.from({ length: 16 }, (_, i) => i === 1) })] });
  const seq = createSequencer({ scenes: [s], projectBpm: 120 });
  seq.start({ sceneSlot: 0 });
  assert.equal(seq.next().events.length, 0);
});

test('mono-per-track cut: a new trigger ends that track\'s previous voice', () => {
  const v = createVoiceTracks();
  assert.deepEqual(v.trigger(3, 1.0, 2.0, 'a'), []);
  assert.deepEqual(v.trigger(4, 1.2, 2.0, 'other'), [], 'a different track is not cut');
  assert.deepEqual(v.trigger(3, 1.5, 2.0, 'b'), [{ voice: 'a', at: 1.5 }]);
  assert.deepEqual(v.trigger(3, 9.0, 1.0, 'c'), [], 'a voice that already ended is not cut');
  assert.equal(v.all().length, 2);
});

test('choke group cuts the other tracks of the group', () => {
  const v = createVoiceTracks();
  v.trigger(0, 0, 4, 'hat-closed', 1);
  v.trigger(1, 0, 4, 'kick', -1);
  assert.deepEqual(v.trigger(2, 0.5, 4, 'hat-open', 1), [{ voice: 'hat-closed', at: 0.5 }]);
});

test('slice events carry their slice; voiceParams uses slice start/length in file frames', () => {
  const p = voiceParams(pad({ startSample: 0, lengthSample: 0 }), { slice: { startFrame: 48000, lengthFrames: 24000 } }, 48000, 4);
  assert.equal(p.offset, 1);
  assert.equal(p.duration, 0.5);
  const seq = createSequencer({ scenes: [scene(0, { patterns: [pat(0, 1, [ev(0, 0, { slice: { startFrame: 1, lengthFrames: 2 } })])] })] });
  seq.start({ sceneSlot: 0 });
  assert.deepEqual(seq.next().events[0].slice, { startFrame: 1, lengthFrames: 2 });
});

test('voiceParams: pad region in file frames, reverse maps into the reversed copy, raw volume, clamped pan', () => {
  // file rate 22050, buffer decoded at another rate: only the duration (seconds) matters.
  const p = voiceParams(pad({ startSample: 22050, lengthSample: 11025, volume: 127, pan: 200 }), null, 22050, 3);
  assert.equal(p.offset, 1);
  assert.equal(p.duration, 0.5);
  assert.equal(p.gain, 1.27);
  assert.equal(p.pan, 1);
  const r = voiceParams(pad({ startSample: 22050, lengthSample: 11025, bReverse: true }), null, 22050, 3);
  assert.equal(r.reverse, true);
  assert.equal(r.offset, 3 - 1.5, 'forward region [1,1.5] sits at [1.5,2] of the reversed copy');
  assert.equal(r.duration, 0.5);
  const whole = voiceParams(pad({ lengthSample: 0 }), null, 44100, 2);
  assert.equal(whole.duration, 2);
  const over = voiceParams(pad({ startSample: 44100, lengthSample: 999999 }), null, 44100, 2);
  assert.equal(over.duration, 1, 'region clamps to the buffer');
  assert.equal(voiceParams(pad({ volume: 0 }), null, 44100, 1).gain, 0);
  assert.equal(voiceParams(pad({ bLoop: true }), null, 44100, 1).loop, true);
  assert.equal(voiceParams(pad({ bLoop: true }), null, 44100, 1, { audition: true }).loop, false);
});

test('scene switch happens at the NEXT pattern end while playing, immediately while stopped', () => {
  const seq = createSequencer({ scenes: [scene(0, { patterns: [pat(0, 4, [ev(0, 0)])] }), scene(1, { patterns: [pat(0, 2, [ev(5, 0)])] })], projectBpm: 120 });
  seq.requestScene(1); // stopped: immediate
  assert.equal(seq.getState().sceneSlot, 1);
  seq.start({ sceneSlot: 0 });
  assert.equal(seq.next().step, 0);
  seq.requestScene(1);
  const rest = run(seq, 6);
  assert.deepEqual(rest.map((t) => [t.sceneSlot, t.step]), [[0, 1], [0, 2], [0, 3], [1, 0], [1, 1], [1, 0]]);
  assert.equal(rest[3].events[0].trackIndex, 5);
  assert.equal(rest[3].wrapped, true);
});

test('pattern select switches at pattern end; a new scene starts at pattern 0 unless one is requested', () => {
  const seq = createSequencer({ scenes: [scene(0, { patterns: [pat(0, 2, [ev(0, 0)]), pat(1, 2, [ev(1, 0)]), pat(2, 2, [ev(2, 0)])] }), scene(1, { patterns: [pat(0, 1, []), pat(3, 1, [ev(7, 0)])] })] });
  seq.start({ sceneSlot: 0 });
  seq.next();
  seq.requestPattern(1);
  assert.deepEqual(run(seq, 3).map((t) => t.patternIndex), [0, 1, 1]);
  seq.requestScene(1, 3);
  assert.deepEqual(run(seq, 3).map((t) => [t.sceneSlot, t.patternIndex]), [[0, 1], [0, 1], [1, 3]]);
});

test('arrangement row walk: scene, pattern, repeats, row bpm (0 = the previous row bpm), then ends', () => {
  const scenes = [
    scene(0, { bpm: 100, effectiveBpm: 100, patterns: [pat(0, 2, [ev(0, 0)]), pat(1, 1, [ev(1, 0)])] }),
    scene(2, { bpm: 0, effectiveBpm: 110, patterns: [pat(0, 1, [ev(2, 0)])] }),
  ];
  const arrangement = { length: 4, rows: [
    { row: 0, scene: 0, pattern: 0, repeats: 2, bpm: 0 },
    { row: 1, scene: 9, pattern: 0, repeats: 1, bpm: 0 }, // missing scene: skipped
    { row: 2, scene: 0, pattern: 1, repeats: 1, bpm: 140 },
    { row: 3, scene: 2, pattern: 0, repeats: 1, bpm: 0 },
  ] };
  const seq = createSequencer({ scenes, projectBpm: 120, arrangement });
  assert.equal(seq.start({ arr: true }), true);
  const ticks = [];
  for (let t = seq.next(); t; t = seq.next()) ticks.push(t);
  assert.deepEqual(ticks.map((t) => [t.sceneSlot, t.patternIndex, t.step, t.bpm]), [
    [0, 0, 0, 100], [0, 0, 1, 100], [0, 0, 0, 100], [0, 0, 1, 100],
    [0, 1, 0, 140],
    [2, 0, 0, 140], // row bpm 0 ("--") = the PREVIOUS row (140), not this scene's own 110
  ]);
  assert.equal(ticks.at(-1).last, true);
  assert.equal(ticks.filter((t) => t.last).length, 1);
  assert.equal(seq.next(), null);
  assert.equal(seq.getState().running, false);
  assert.equal(createSequencer({ scenes, arrangement: { rows: [] } }).start({ arr: true }), false);
});

test('sniffSampleRate: WAV and AIFF headers', () => {
  const wav = new Uint8Array(44); const dv = new DataView(wav.buffer);
  wav.set([0x52, 0x49, 0x46, 0x46], 0); dv.setUint32(4, 36, true); wav.set([0x57, 0x41, 0x56, 0x45], 8);
  wav.set([0x66, 0x6d, 0x74, 0x20], 12); dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); dv.setUint16(22, 2, true); dv.setUint32(24, 48000, true);
  assert.equal(sniffSampleRate(wav), 48000);
  const aif = new Uint8Array(12 + 8 + 18); const av = new DataView(aif.buffer);
  aif.set([0x46, 0x4f, 0x52, 0x4d], 0); aif.set([0x41, 0x49, 0x46, 0x46], 8); aif.set([0x43, 0x4f, 0x4d, 0x4d], 12); av.setUint32(16, 18, false);
  av.setUint16(20, 2, false); av.setUint32(22, 100, false); av.setUint16(26, 24, false);
  aif.set([0x40, 0x0e, 0xac, 0x44, 0, 0, 0, 0, 0, 0], 28); // 44100
  assert.equal(sniffSampleRate(aif), 44100);
  assert.equal(sniffSampleRate(new Uint8Array(4)), 0);
});

test('sampleSourceFor: package member, library ref, unplaceable', () => {
  const samples = new Map([['a/kick.wav', new Uint8Array(1)], ['snare.wav', new Uint8Array(1)]]);
  assert.deepEqual(sampleSourceFor(pad(), samples), { kind: 'pkg', rel: 'a/kick.wav' });
  assert.deepEqual(sampleSourceFor(pad({ sample: parseSampleRef('$Int0/%Tmp/x/snare.wav') }), samples), { kind: 'pkg', rel: 'snare.wav' });
  assert.deepEqual(sampleSourceFor(pad({ sample: parseSampleRef('$Int0/%Smp/x/snare.wav') }), samples), { kind: 'lib', ref: '$Int0/%Smp/x/snare.wav' }, 'no basename guess for %Smp');
  assert.deepEqual(sampleSourceFor(pad(), undefined), { kind: 'lib', ref: '$Int0/%Smp/a/kick.wav' });
  assert.deepEqual(sampleSourceFor(pad({ sample: parseSampleRef('$Ext0/%Smp/k.wav') })), { kind: 'lib', ref: '$Ext0/%Smp/k.wav' });
  assert.equal(sampleSourceFor(pad({ sample: parseSampleRef('$Int0/%Tmp/take.wav') })), null, '%Tmp outside a package cannot be served');
  assert.equal(sampleSourceFor({ sample: null }), null);
  assert.equal(padSampleName(pad()), 'kick');
  assert.equal(padSampleName({ sample: null }), null);
});

test('legacy (112-byte) patterns are never played', () => {
  const legacy = { ...pat(0, 4, [ev(0, 0)]), legacy: true };
  const seq = createSequencer({ scenes: [scene(0, { patterns: [legacy] })] });
  seq.start({ sceneSlot: 0 });
  assert.equal(run(seq, 4).flatMap((t) => t.events).length, 0);
});

test('generation guard: a result from before the bump is stale, the new token is current', () => {
  const g = createGuard();
  const t1 = g.bump();
  assert.equal(g.isCurrent(t1), true);
  const t2 = g.bump(); // setProject / stop / dispose
  assert.equal(g.isCurrent(t1), false, 'the old request is ignored');
  assert.equal(g.isCurrent(t2), true);
  // the driver's pattern: capture at call time, check after the await
  const cache = new Map();
  const land = (tok, key) => { if (g.isCurrent(tok)) cache.set(key, 1); };
  const oldTok = g.current(); g.bump();
  land(oldTok, 'old-project-sample');
  land(g.current(), 'new-project-sample');
  assert.deepEqual([...cache.keys()], ['new-project-sample']);
});

test('play token: stop / setProject / ARR toggle invalidate a pending play', () => {
  const play = createGuard();
  const token = play.bump(); // play() starts awaiting its preload
  const stillWanted = () => play.isCurrent(token);
  assert.equal(stillWanted(), true);
  play.bump(); // stop()
  assert.equal(stillWanted(), false, 'the preload finishing later does not start the sequencer');
  const second = play.bump(); // a newer play() supersedes an older one
  const third = play.bump();
  assert.equal(play.isCurrent(second), false);
  assert.equal(play.isCurrent(third), true);
});

test('choke: only a group > 0 chokes; -1 (proven off) and the unproven 0 never do', () => {
  assert.equal(chokeGroupOf({ chokeGroup: -1 }), -1);
  assert.equal(chokeGroupOf({ chokeGroup: 0 }), -1, '0 is unproven: treated as off');
  assert.equal(chokeGroupOf({ chokeGroup: 2 }), 2);
  assert.equal(chokeGroupOf({}), -1);
  assert.equal(chokeGroupOf(null), -1);
  assert.equal(chokeGroupOf({ chokeGroup: 1.5 }), -1);
  const v = createVoiceTracks();
  v.trigger(0, 0, 4, 'a', chokeGroupOf({ chokeGroup: 0 }));
  assert.deepEqual(v.trigger(1, 0.5, 4, 'b', chokeGroupOf({ chokeGroup: 0 })), [], 'two group-0 tracks do not cut each other');
  v.trigger(2, 0, 4, 'c', 0);
  assert.deepEqual(v.trigger(3, 0.5, 4, 'd', 0), [], 'even a raw 0 handed to the voice book is not a group');
});

test('resync: a scheduler that lags by more than one lookahead restarts ahead instead of bursting', () => {
  assert.equal(resyncNextTime(10, 10.05, 0.1), 10, 'within one lookahead: untouched');
  assert.equal(resyncNextTime(10, 10.1, 0.1), 10, 'exactly one lookahead: untouched');
  assert.equal(resyncNextTime(10, 14, 0.1), 14.02, 'a throttled background tab: resync to now + lead');
  assert.equal(resyncNextTime(12, 10, 0.1), 12, 'ahead of the clock: untouched');
});

test('eviction: LRU first, protected scenes kept, stops once under budget', () => {
  const entries = [
    { key: 'a', bytes: 100, lastUsed: 1 },
    { key: 'b', bytes: 100, lastUsed: 2 },
    { key: 'c', bytes: 100, lastUsed: 3 },
    { key: 'd', bytes: 100, lastUsed: 4 },
  ];
  assert.deepEqual(planEviction(entries, 400), [], 'at budget: nothing');
  assert.deepEqual(planEviction(entries, 250), ['a', 'b'], 'oldest first until under');
  assert.deepEqual(planEviction(entries, 250, new Set(['a'])), ['b', 'c'], 'a displayed / queued scene is never evicted');
  assert.deepEqual(planEviction(entries, 0, new Set(['a', 'b', 'c', 'd'])), [], 'everything protected: over budget is allowed');
  assert.equal(pcmBytes({ length: 1000, numberOfChannels: 2 }), 8000);
  assert.equal(pcmBytes(null), 0);
});

test('decodableBuffer: owned whole buffers pass through, views are copied', () => {
  const whole = new Uint8Array([1, 2, 3, 4]);
  assert.equal(decodableBuffer(whole, true), whole.buffer, 'a library fetch is handed over without a copy');
  const view = new Uint8Array([9, 1, 2, 3, 9]).subarray(1, 4);
  const copy = decodableBuffer(view, true);
  assert.notEqual(copy, view.buffer);
  assert.deepEqual([...new Uint8Array(copy)], [1, 2, 3], 'a package member view is copied (the package keeps its bytes)');
  assert.notEqual(decodableBuffer(whole, false), whole.buffer, 'not owned: copied');
});

test('sampleSourceFor: package stays on the server -> pkgmember by name (no Map)', () => {
  const members = new Set(['snare.wav', 'a/kick.wav']);
  assert.deepEqual(sampleSourceFor(pad(), undefined, members), { kind: 'pkgmember', name: 'a/kick.wav' });
  assert.deepEqual(sampleSourceFor(pad({ sample: parseSampleRef('$Int0/%Tmp/x/snare.wav') }), undefined, members), { kind: 'pkgmember', name: 'snare.wav' });
  assert.deepEqual(sampleSourceFor(pad({ sample: parseSampleRef('$Int0/%Smp/x/hat.wav') }), undefined, members), { kind: 'lib', ref: '$Int0/%Smp/x/hat.wav' });
  assert.equal(sampleSourceFor(pad({ sample: parseSampleRef('$Int0/%Tmp/other.wav') }), undefined, members), null);
});

test('row bpm "--" (0) holds the previous row, the first row falls back to its scene tempo', () => {
  const rows = [{ scene: 0, bpm: 0 }, { scene: 1, bpm: 90 }, { scene: 2, bpm: 0 }, { scene: 0, bpm: 0 }, { scene: 1, bpm: 130 }];
  assert.deepEqual(resolveRowBpms(rows, (r) => ({ 0: 100, 1: 111, 2: 122 })[r.scene]), [100, 90, 90, 90, 130]);
  assert.deepEqual(resolveRowBpms([], () => 120), []);
});

test('arrangement start({ row }) begins at that row and inherits the previous row bpm', () => {
  const scenes = [scene(0, { bpm: 100, effectiveBpm: 100, patterns: [pat(0, 1, [ev(0, 0)]), pat(1, 1, [])] })];
  const arrangement = { rows: [
    { row: 0, scene: 0, pattern: 0, repeats: 1, bpm: 150 },
    { row: 1, scene: 0, pattern: 1, repeats: 1, bpm: 0 },
  ] };
  const seq = createSequencer({ scenes, projectBpm: 120, arrangement });
  assert.equal(seq.start({ arr: true, row: 1 }), true);
  const t = seq.next();
  assert.deepEqual([t.patternIndex, t.arrRow, t.bpm], [1, 1, 150]);
  assert.equal(t.last, true);
  seq.start({ arr: true, row: 99 }); // clamped to the last row
  assert.equal(seq.next().arrRow, 1);
});
