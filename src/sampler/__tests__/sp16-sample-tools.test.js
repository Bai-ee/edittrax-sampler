// SP-16 sample tools (CLASSIC and EMBER): CHOP TO PADS, COPY / PASTE sample settings, NORMALIZE, and the PLAYBACK fields (reverse, stretch,
// pitch, loop, trigger, gain, fades) as edit ops: view, SAVE and read-back. Synthetic projects and fake names only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readSp16File } from '../sp16-project-reader.js';
import { buildProject, nodeDeflate, nodeInflate } from './fixtures/ember-project-builder.js';
import { pushPatternOp, scenesWithPatternOps, editProjectPayload } from '../sp16-pattern-edit.js';
import {
  chopTargets, chopToPadsOps, copySampleSettings, pasteSampleOps, regionPeak, normalizeVolume, stepVolume,
} from '../sp16-sample-tools.js';
import { stepTrackField } from '../sp16-ember-track.js';

const io = { inflate: nodeInflate, deflate: nodeDeflate };
const REF = '$Int0/%Smp/fake/break-a.wav';
const project = () => buildProject({
  scenes: [{
    slot: 0,
    name: 'Fake A',
    pads: [
      { url: REF, frames: 40000, grids: [], nGrids: 1, pitch: 0, env: { attackNorm: 0, holdNorm: 1, releaseNorm: 0, volumeIndex: 127, bVelocityEffective: false } },
      { url: '$Int0/%Smp/fake/kick-b.wav', frames: 1000, grids: [] },
      { grids: [] }, { grids: [] }, { grids: [] },
    ],
  }],
});
const opsOf = (list) => list.reduce((ops, op) => pushPatternOp(ops, op), []);

test('chop: targets are tracks with no sample, in pad order, never the source or a used track', async () => {
  const r = await readSp16File(await project(), 'T.prj');
  const t = r.scenes[0].tracks;
  assert.deepEqual(chopTargets(t, 0, 3), [2, 3, 4]);
  assert.equal(chopTargets(t, 0, 99).length, 14);
  assert.ok(!chopTargets(t, 0, 99).includes(1));
});

test('chop: slice k becomes track k\'s sample + region; view, SAVE and read-back agree', async () => {
  const src = await project();
  const r = await readSp16File(src, 'T.prj');
  const points = [0, 10000, 25000, 40000];
  const res = chopToPadsOps({ tracks: r.scenes[0].tracks, slot: 0, source: 0, points, ref: REF, frames: 40000 });
  assert.deepEqual(res.targets, [2, 3, 4]);
  assert.equal(res.dropped, 0);
  const ops = opsOf(res.ops);
  const view = scenesWithPatternOps(r.scenes, r.scenes, ops)[0].tracks;
  assert.deepEqual([2, 3, 4].map((t) => [view[t].sample.raw, view[t].startSample, view[t].lengthSample, view[t].loopStartSample]), [
    [REF, 0, 10000, 0], [REF, 10000, 15000, 10000], [REF, 25000, 15000, 25000],
  ]);
  const out = await editProjectPayload(src, ops, io);
  const back = (await readSp16File(out.bytes, 'T.prj')).scenes[0].tracks;
  assert.deepEqual([2, 3, 4].map((t) => [back[t].sample.raw, back[t].startSample, back[t].lengthSample]), [[REF, 0, 10000], [REF, 10000, 15000], [REF, 25000, 15000]]);
  assert.equal(back[1].sample.raw, '$Int0/%Smp/fake/kick-b.wav'); // a used track is left alone
});

test('chop: nothing to chop without slices or a card ref; slices past the free tracks are reported', () => {
  const tracks = Array.from({ length: 16 }, (_, i) => (i < 15 ? { sample: { raw: REF }, lengthSample: 10 } : { lengthSample: 0 }));
  assert.equal(chopToPadsOps({ tracks, slot: 0, source: 0, points: [0, 10], ref: REF, frames: 10 }).targets.length, 1);
  const res = chopToPadsOps({ tracks, slot: 0, source: 0, points: [0, 1, 2, 3], ref: REF, frames: 10 });
  assert.deepEqual([res.targets, res.dropped], [[15], 2]);
  assert.equal(chopToPadsOps({ tracks, slot: 0, source: 0, points: [], ref: REF, frames: 10 }).ops.length, 0);
  assert.equal(chopToPadsOps({ tracks, slot: 0, source: 0, points: [0, 5, 10], ref: '/x.wav', frames: 10 }).ops.length, 0);
});

test('copy / paste: ref, region, slices and PLAYBACK fields move to another track and save', async () => {
  const src = await project();
  const r = await readSp16File(src, 'T.prj');
  const edited = opsOf([
    { op: 'rgn', scene: 0, track: 0, start: 1000, loopStart: 2000, length: 30000 },
    { op: 'slc', scene: 0, track: 0, grids: [1000, 11000, 31000] },
    { op: 'trk', scene: 0, track: 0, field: 'pitchCent', value: -700 },
    { op: 'trk', scene: 0, track: 0, field: 'bReverse', value: true },
    { op: 'trk', scene: 0, track: 0, field: 'stretchMode', value: 'MT' },
  ]);
  const view = scenesWithPatternOps(r.scenes, r.scenes, edited)[0].tracks;
  const clip = copySampleSettings(view[0], 40000);
  assert.equal(clip.ref, REF);
  assert.deepEqual([clip.start, clip.loopStart, clip.length, clip.frames], [1000, 2000, 30000, 40000]);
  assert.deepEqual(clip.grids, [1000, 11000, 31000]);
  assert.equal(copySampleSettings(view[2]), null);
  const ops = opsOf([...edited, ...pasteSampleOps(clip, 0, 3, view[3])]);
  const pasted = scenesWithPatternOps(r.scenes, r.scenes, ops)[0].tracks[3];
  assert.deepEqual([pasted.sample.raw, pasted.startSample, pasted.loopStartSample, pasted.lengthSample, pasted.pitchCent, pasted.bReverse, pasted.stretchMode],
    [REF, 1000, 2000, 30000, -700, true, 'MT']);
  assert.deepEqual(pasted.grids, [1000, 11000, 31000]);
  const back = (await readSp16File((await editProjectPayload(src, ops, io)).bytes, 'T.prj')).scenes[0].tracks[3];
  assert.deepEqual([back.sample.raw, back.startSample, back.lengthSample, back.pitchCent, back.bReverse, back.stretchMode, back.grids], [REF, 1000, 30000, -700, true, 'MT', [1000, 11000, 31000]]);
});

test('normalize: peak to full scale at the linear taper, capped at 127, silent = no change', () => {
  const ch = new Float32Array([0, 0.25, -0.5, 0.1, 0.9]);
  assert.equal(regionPeak([ch], 0, 4), 0.5);
  assert.ok(Math.abs(regionPeak([ch], 0, 99) - 0.9) < 1e-6);
  assert.equal(normalizeVolume(0.5), 127); // 200 capped
  assert.equal(normalizeVolume(1), 100);
  assert.equal(normalizeVolume(0.9), 111);
  assert.equal(normalizeVolume(0), null);
  assert.deepEqual([stepVolume(100, 1), stepVolume(100, -1, true), stepVolume(125, 1), stepVolume(3, -1)], [108, 99, 127, 0]);
});

test('playback fields: reverse, stretch (OFF / RSMPL / M.TMP), pitch, loop, trigger, volume, fades step and save in the unit\'s values', async () => {
  const src = await project();
  const r = await readSp16File(src, 'T.prj');
  const pad = r.scenes[0].tracks[0];
  assert.equal(stepTrackField(pad, 'bReverse', 1), true);
  assert.equal(stepTrackField(pad, 'stretchMode', 1), 'Resample');
  assert.equal(stepTrackField({ ...pad, stretchMode: 'Resample' }, 'stretchMode', 1), 'MT');
  assert.equal(stepTrackField(pad, 'pitchCent', 1), 100);
  assert.equal(stepTrackField(pad, 'triggerMode', 1), 'Gate');
  const ops = opsOf([
    { op: 'trk', scene: 0, track: 0, field: 'bReverse', value: true },
    { op: 'trk', scene: 0, track: 0, field: 'stretchMode', value: 'Resample' },
    { op: 'trk', scene: 0, track: 0, field: 'pitchCent', value: 300 },
    { op: 'trk', scene: 0, track: 0, field: 'bLoop', value: true },
    { op: 'trk', scene: 0, track: 0, field: 'triggerMode', value: 'Gate' },
    { op: 'trk', scene: 0, track: 0, field: 'volume', value: 111 },
    { op: 'trk', scene: 0, track: 0, field: 'amp.attackNorm', value: stepTrackField(pad, 'amp.attackNorm', 10) },
    { op: 'trk', scene: 0, track: 0, field: 'amp.releaseNorm', value: stepTrackField(pad, 'amp.releaseNorm', 20) },
  ]);
  const out = await editProjectPayload(src, ops, io);
  const back = (await readSp16File(out.bytes, 'T.prj')).scenes[0].tracks[0];
  assert.deepEqual([back.bReverse, back.stretchMode, back.pitchCent, back.bLoop, back.triggerMode, back.volume], [true, 'Resample', 300, true, 'Gate', 111]);
  assert.equal(Math.round(back.ampEnv.attackNorm * 127), 10);
  assert.equal(Math.round(back.ampEnv.releaseNorm * 127), 20);
});
