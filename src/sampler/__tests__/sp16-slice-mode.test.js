// SP-16 SLICE pad mode: pad -> slice mapping and pages, SET SLICE grid vs even split, live-record quantise, slice step ops and their round trip
// through the save path (synthetic project only).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readSp16File } from '../sp16-project-reader.js';
import { buildProject, nodeDeflate, nodeInflate } from './fixtures/ember-project-builder.js';
import { pushPatternOp, scenesWithPatternOps, editProjectPayload } from '../sp16-pattern-edit.js';
import { padSlices } from '../sp16-step-lock-edit.js';
import { stepLockCells } from '../useSp16StepLocks.js';
import {
  slicesOf, sliceOfPad, pageOfSlice, pageCountOf, sliceText, pageText, liveRecordStep, sliceStepMap, sliceStepOps, sliceLockValue, stepIsOn,
} from '../sp16-slice-mode.js';

const io = { inflate: nodeInflate, deflate: nodeDeflate };
const read = (bytes) => readSp16File(bytes, 'T.prj');
const pat = (r) => r.scenes.find((s) => s.slot === 0).patterns.find((p) => p.index === 0);
const ev = (p, t, s) => p.events.find((e) => e.trackIndex === t && e.stepIndex === s);

test('pad -> slice: pad 1 (track 0) = slice 1, 16 a page, past the last slice = -1', () => {
  assert.equal(sliceOfPad(0, 0, 16), 0);
  assert.equal(sliceOfPad(4, 0, 16), 4);
  assert.equal(sliceOfPad(15, 0, 8), -1);
  assert.equal(sliceOfPad(0, 1, 20), 16);
  assert.equal(sliceOfPad(4, 1, 20), -1);
  assert.equal(pageOfSlice(17), 1);
  assert.equal(pageCountOf(64), 4);
  assert.equal(pageCountOf(0), 1);
  assert.equal(sliceText(4, 16), '05/16');
  assert.equal(sliceText(-1, 16), '--');
  assert.equal(pageText(1, 20), 'PADS 17-20');
});

test('grid vs even: the SET SLICE grid wins; nGrids equal cells; else 16 equal cells; LENGTH 0 uses the file length', () => {
  const grid = slicesOf({ startSample: 0, lengthSample: 1000, nGrids: 3, grids: [100, 250, 700, 900] });
  assert.deepEqual(grid, [{ start: 100, length: 150 }, { start: 250, length: 450 }, { start: 700, length: 200 }]);
  assert.deepEqual(slicesOf({ startSample: 40, lengthSample: 400, nGrids: 4, grids: [] }).map((s) => s.start), [40, 140, 240, 340]);
  const even = slicesOf({ startSample: 0, lengthSample: 1600, nGrids: 1 });
  assert.equal(even.length, 16);
  assert.deepEqual(even[4], { start: 400, length: 100 });
  assert.equal(slicesOf({ startSample: 0, lengthSample: 0, nGrids: 1 }), null, 'LENGTH 0 and no file length: unknown');
  assert.equal(slicesOf({ startSample: 0, lengthSample: 0, nGrids: 1 }, 3200)[1].start, 200);
  assert.equal(padSlices({ grids: [0, 10, 20, 30, 40] }).length, 4, 'up to 64 slices from a grid, paged on the pads');
});

test('live record quantise: under half a step = this step, half or more = the next, wrapping at the end', () => {
  assert.equal(liveRecordStep({ step: 3, frac: 0.2, length: 16 }), 3);
  assert.equal(liveRecordStep({ step: 3, frac: 0.5, length: 16 }), 4);
  assert.equal(liveRecordStep({ step: 15, frac: 0.9, length: 16 }), 0);
  assert.equal(liveRecordStep({ step: 63, frac: 0.7, length: 128 }), 64);
  assert.equal(liveRecordStep({ step: 2, frac: -3, length: 16 }), 2);
  assert.equal(liveRecordStep({ step: 2, frac: NaN, length: 16 }), 2);
  assert.equal(liveRecordStep({ step: null, frac: 0, length: 16 }), -1);
});

test('slice step ops: an empty step goes on with the lock; a set step gets the lock only (its velocity / locks stay)', () => {
  const at = { scene: 0, pattern: 0, track: 0, step: 6 };
  const v = { start: 400, length: 100 };
  assert.deepEqual(sliceStepOps(at, false, v).map((o) => o.op), ['step', 'lock']);
  assert.deepEqual(sliceStepOps(at, true, v).map((o) => o.op), ['lock']);
  assert.deepEqual(sliceStepOps(at, true, v)[0], { op: 'lock', ...at, kind: 'slice', value: v });
  assert.equal(sliceLockValue([{ start: 1, length: 2 }], 3), null);
});

const project = () => buildProject({
  scenes: [{
    slot: 0, name: 'A', pads: [{ url: '$Ext0/%Smp/Kit/loop.wav', nGrids: 16, frames: 16000 }],
    patterns: [{ index: 0, length: 16, steps: [{ track: 0, step: 0, velocity: 100 }] }],
  }],
});

test('slice ops round trip: live-recorded and step-set slices save, re-read and match the view; the step map shows them', async () => {
  const src = await project();
  const base = await read(src);
  const pad = base.scenes[0].tracks[0];
  const slices = slicesOf(pad);
  assert.equal(slices.length, 16);
  const at = (step) => ({ scene: 0, pattern: 0, track: 0, step });
  let ops = [];
  for (const o of sliceStepOps(at(4), false, sliceLockValue(slices, 4))) ops = pushPatternOp(ops, o); // live record: slice 5 on step 5
  for (const o of sliceStepOps(at(0), true, sliceLockValue(slices, 11))) ops = pushPatternOp(ops, o); // hold step 1 + pad 12
  const view = pat({ scenes: scenesWithPatternOps(base.scenes, base.scenes, ops) });
  const saved = pat(await read((await editProjectPayload(src, ops, io)).bytes));
  assert.deepEqual(ev(saved, 0, 4).slice, { startFrame: 4000, lengthFrames: 1000 });
  assert.deepEqual(ev(saved, 0, 0).slice, { startFrame: 11000, lengthFrames: 1000 });
  assert.equal(ev(saved, 0, 0).velocity, 100, 'the step kept its velocity');
  assert.deepEqual(saved.events.map((e) => [e.stepIndex, e.slice]), view.events.map((e) => [e.stepIndex, e.slice]));
  assert.deepEqual([...sliceStepMap(saved, 0, slices)], [[0, 11], [4, 4]]);
  assert.equal(stepIsOn(saved, 0, 4), true);
  assert.equal(stepIsOn(saved, 0, 5), false);
});

test('held-step SLICE knob reads the SET SLICE grid (not an even split) when the pad has one', () => {
  const pad = { startSample: 0, lengthSample: 1000, nGrids: 3, grids: [0, 100, 600, 1000] };
  const cells = stepLockCells({ ev: { slice: { startFrame: 600, lengthFrames: 400 } }, pad, ops: { slice: () => {} } });
  assert.equal(cells.find((c) => c.id === 'lock-slice').text, '3/3');
});
