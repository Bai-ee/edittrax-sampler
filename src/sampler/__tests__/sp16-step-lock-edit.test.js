// SP-16 step locks (PITCH / SLICE) and arrangement row BPM: op list, view layer and tree layer agree; synthetic projects only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readSp16File } from '../sp16-project-reader.js';
import { buildProject, nodeDeflate, nodeInflate } from './fixtures/ember-project-builder.js';
import {
  cleanPatternOps, pushPatternOp, scenesWithPatternOps, editProjectPayload,
} from '../sp16-pattern-edit.js';
import { padSlices, sliceIndexOf } from '../sp16-step-lock-edit.js';

const io = { inflate: nodeInflate, deflate: nodeDeflate };
const read = (bytes) => readSp16File(bytes, 'T.prj');
const pat = (r, scene = 0, index = 0) => r.scenes.find((s) => s.slot === scene).patterns.find((p) => p.index === index);
const ev = (p, t, s) => p.events.find((e) => e.trackIndex === t && e.stepIndex === s);
const lock = (o) => ({ op: 'lock', scene: 0, pattern: 0, ...o });
const src = () => buildProject({
  scenes: [{
    slot: 0, name: 'A', pads: [{ url: '$Ext0/%Smp/Kit/a.wav', nGrids: 4 }],
    patterns: [{ index: 0, length: 16, steps: [{ track: 0, step: 0 }, { track: 0, step: 4, velocity: 90 }, { track: 1, step: 2, slice: { startFrame: 400, lengthFrames: 100 } }] }],
  }],
  arrangement: [{ sceneIndex: 0, patternIndex: 0, repeats: 1, bpm: 0 }, { sceneIndex: 0, patternIndex: 0, repeats: 2, bpm: 120 }],
});

test('lock ops validate: kind, ranges, null clears', () => {
  assert.deepEqual(cleanPatternOps([lock({ track: 0, step: 0, kind: 'pitch', value: -1200 })])[0].value, -1200);
  assert.equal(cleanPatternOps([lock({ track: 0, step: 0, kind: 'slice', value: null })])[0].value, null);
  for (const bad of [{ kind: 'pitch', value: 2401 }, { kind: 'pitch', value: 1.5 }, { kind: 'nope', value: 1 }, { kind: 'slice', value: { start: -1, length: 4 } }, { kind: 'slice', value: { start: 0, length: 0 } }]) {
    assert.throws(() => cleanPatternOps([lock({ track: 0, step: 0, ...bad })]), (e) => e.code === 'BAD_EDIT', JSON.stringify(bad));
  }
});

test('pushPatternOp: a later lock of the same kind on the same step replaces the earlier one; other kinds stay; a step off drops them', () => {
  let ops = [];
  ops = pushPatternOp(ops, lock({ track: 0, step: 0, kind: 'pitch', value: 100 }));
  ops = pushPatternOp(ops, lock({ track: 0, step: 0, kind: 'slice', value: { start: 0, length: 10 } }));
  ops = pushPatternOp(ops, lock({ track: 0, step: 0, kind: 'pitch', value: 200 }));
  assert.deepEqual(ops.map((o) => [o.kind, o.value?.start ?? o.value]), [['slice', 0], ['pitch', 200]]);
  ops = pushPatternOp(ops, { op: 'step', scene: 0, pattern: 0, track: 0, step: 0, on: false });
  assert.deepEqual(ops.map((o) => o.op), ['step']);
});

test('pitch lock round trips through the tree; view and tree agree; clearing restores the no-lock word', async () => {
  const s = await src();
  const ops = [lock({ track: 0, step: 0, kind: 'pitch', value: -1200 }), lock({ track: 0, step: 4, kind: 'pitch', value: 700 }), lock({ track: 5, step: 5, kind: 'pitch', value: 300 })];
  const out = await editProjectPayload(s, ops, io);
  assert.ok(out.unverified.includes('step-lock'));
  const tree = pat(await read(out.bytes));
  assert.equal(ev(tree, 0, 0).pitch, -1200);
  assert.equal(ev(tree, 0, 4).pitch, 700);
  assert.equal(ev(tree, 0, 4).velocity, 90, 'other locks kept');
  assert.equal(ev(tree, 5, 5), undefined, 'a lock on an empty step is ignored');
  const base = await read(s);
  const view = pat({ scenes: scenesWithPatternOps(base.scenes, base.scenes, ops) });
  assert.deepEqual(view.events, tree.events);
  const cleared = pat(await read((await editProjectPayload(out.bytes, [lock({ track: 0, step: 0, kind: 'pitch', value: null })], io)).bytes));
  assert.equal(ev(cleared, 0, 0).pitch, undefined);
  assert.equal(ev(cleared, 0, 4).pitch, 700);
});

test('slice lock round trips: set on a plain step, replace an existing slice, clear back to the pad region', async () => {
  const s = await src();
  const ops = [lock({ track: 0, step: 0, kind: 'slice', value: { start: 200, length: 100 } }), lock({ track: 1, step: 2, kind: 'slice', value: { start: 0, length: 100 } })];
  const tree = pat(await read((await editProjectPayload(s, ops, io)).bytes));
  assert.deepEqual(ev(tree, 0, 0).slice, { startFrame: 200, lengthFrames: 100 });
  assert.deepEqual(ev(tree, 1, 2).slice, { startFrame: 0, lengthFrames: 100 });
  const base = await read(s);
  assert.deepEqual(pat({ scenes: scenesWithPatternOps(base.scenes, base.scenes, ops) }).events, tree.events);
  const cleared = pat(await read((await editProjectPayload(s, [lock({ track: 1, step: 2, kind: 'slice', value: null })], io)).bytes));
  assert.equal(ev(cleared, 1, 2).slice, undefined);
  assert.equal(ev(cleared, 1, 2).sliceUnrecognized, undefined);
});

test('a lock on a step switched on in the same list lands on the new step', async () => {
  const s = await src();
  const ops = [{ op: 'step', scene: 0, pattern: 0, track: 3, step: 7, on: true }, lock({ track: 3, step: 7, kind: 'pitch', value: 500 })];
  assert.equal(ev(pat(await read((await editProjectPayload(s, ops, io)).bytes)), 3, 7).pitch, 500);
});

test('padSlices / sliceIndexOf: uniform cells over the pad region', () => {
  assert.equal(padSlices({ nGrids: 1, lengthSample: 100 }, { fallback: 0 }), null);
  assert.equal(padSlices({ nGrids: 1, lengthSample: 100 }).length, 16, 'an unsliced pad: 16 equal slices, as the unit slices it in SLICE mode');
  assert.deepEqual(padSlices({ nGrids: 4, startSample: 10, lengthSample: 400 }).map((x) => x.start), [10, 110, 210, 310]);
  const sl = padSlices({ nGrids: 4, startSample: 0, lengthSample: 400 });
  assert.equal(sliceIndexOf({ slice: { startFrame: 205, lengthFrames: 100 } }, sl), 2);
  assert.equal(sliceIndexOf({}, sl), -1);
});

test('arr-set bpm: row tempo set and cleared (0 = keep), round trips; bad tempo refused', async () => {
  const s = await src();
  const out = await editProjectPayload(s, [{ op: 'arr-set', row: 0, bpm: 98.5 }, { op: 'arr-set', row: 1, bpm: 0 }], io);
  const r = await read(out.bytes);
  assert.deepEqual(r.arrangement.rows.map((x) => [x.repeats, x.bpm]), [[1, 98.5], [2, 0]]);
  assert.throws(() => cleanPatternOps([{ op: 'arr-set', row: 0, bpm: -1 }]), (e) => e.code === 'BAD_EDIT');
  let ops = pushPatternOp([], { op: 'arr-set', row: 0, bpm: 100 });
  ops = pushPatternOp(ops, { op: 'arr-set', row: 0, bpm: 101 });
  assert.deepEqual(ops, [{ op: 'arr-set', row: 0, bpm: 101 }]);
});

test('a velocity folded into a step op keeps the cell order: earlier pitch / prob locks on the new step survive', async () => {
  let ops = [];
  ops = pushPatternOp(ops, { op: 'step', scene: 0, pattern: 0, track: 3, step: 7, on: true });
  ops = pushPatternOp(ops, lock({ track: 3, step: 7, kind: 'pitch', value: 100 }));
  ops = pushPatternOp(ops, { op: 'prob', scene: 0, pattern: 0, track: 3, step: 7, prob: 4 });
  ops = pushPatternOp(ops, { op: 'vel', scene: 0, pattern: 0, track: 3, step: 7, velocity: 60 });
  assert.deepEqual(ops.map((o) => o.op), ['step', 'lock', 'prob']);
  const s = await src();
  const base = await read(s);
  const view = ev(pat({ scenes: scenesWithPatternOps(base.scenes, base.scenes, ops) }), 3, 7);
  const tree = ev(pat(await read((await editProjectPayload(s, ops, io)).bytes)), 3, 7);
  for (const e of [view, tree]) { assert.equal(e.pitch, 100); assert.equal(e.prob, 4); assert.equal(e.velocity, 60); }
});

test('pattern paste ops copy triggers, velocity, prob, pitch and slice locks and the length; track clear turns one track off', async () => {
  const { patternPasteOps, trackClearOps } = await import('../sp16-pattern-copy.js');
  const s = await src();
  const base = await read(s);
  const from = pat(base);
  const ops0 = [lock({ track: 0, step: 0, kind: 'pitch', value: 300 }), { op: 'prob', scene: 0, pattern: 0, track: 0, step: 4, prob: 5 }];
  const edited = pat({ scenes: scenesWithPatternOps(base.scenes, base.scenes, ops0) });
  let ops = ops0;
  for (const o of patternPasteOps(edited, { scene: 1, pattern: 0 })) ops = pushPatternOp(ops, o);
  const proj2 = await buildProject({ scenes: [{ slot: 0, name: 'A', pads: [{ url: '$Ext0/%Smp/Kit/a.wav', nGrids: 4 }], patterns: [{ index: 0, length: 16, steps: from.events.map((e) => ({ track: e.trackIndex, step: e.stepIndex, velocity: e.velocity, slice: e.slice })) }] }, { slot: 1, name: 'B', patterns: [{ index: 0, length: 32, steps: [{ track: 9, step: 9 }] }] }] });
  const r = await read((await editProjectPayload(proj2, ops, io)).bytes);
  const dst = pat(r, 1, 0);
  assert.equal(dst.length, 16);
  const strip = (p) => p.events.map((e) => [e.trackIndex, e.stepIndex, e.velocity, e.prob, e.pitch, e.slice?.startFrame]);
  assert.deepEqual(strip(dst), strip(pat(r, 0, 0)));
  const clr = trackClearOps(dst, 1, 0, 0);
  assert.deepEqual(clr.map((o) => o.step), [0, 4]);
  assert.equal(patternPasteOps(null, { scene: 0, pattern: 0 }).length, 0);
});

test('pattern paste carries every lock the step codec knows, HALF / PARAM flags, per-track timing, reset and follow; view and saved file agree', async () => {
  const { patternPasteOps } = await import('../sp16-pattern-copy.js');
  const rawLocks = { 0: 700, 6: 5000, 10: -3, 11: 2, 12: 3, 13: 90, 14: -20, 15: 40 };
  const built = await buildProject({
    scenes: [
      {
        slot: 0, name: 'Fake A', pads: [{ url: '$Ext0/%Smp/Fake/a.wav', nGrids: 4 }],
        patterns: [{
          index: 0, length: 80, follow: { act: 1, count: 2, chance: 100, target: 0 }, timing: { lengths: [8, 0, 12], starts: [0, 2], rates: [2, 3, 1] },
          steps: [
            { track: 0, step: 0, velocity: 100, prob: 4, locks: rawLocks },
            { track: 1, step: 2, flags: 8, locks: { 13: 64 } },
            { track: 2, step: 3, slice: { startFrame: 400, lengthFrames: 100 }, locks: { 10: 1 } },
            { track: 3, step: 70, locks: { 6: 1234, 14: 30 } },
          ],
        }],
      },
      { slot: 1, name: 'Fake B', pads: [{ url: '$Ext0/%Smp/Fake/b.wav' }], patterns: [{ index: 0, length: 32, follow: { act: 2, count: 1, chance: 50, target: 0 }, timing: { lengths: [0, 0, 0, 16] }, steps: [{ track: 9, step: 9 }] }] },
    ],
  });
  const withReset = (await editProjectPayload(built, [{ op: 'reset', scene: 0, pattern: 0, mode: 3 }], io)).bytes;
  const base = await read(withReset);
  const from = pat(base);
  assert.equal(from.timing.reset, 3); assert.equal(from.follow.act, 1); // the source really holds them
  assert.equal(ev(from, 1, 2).trig, 'param'); assert.equal(ev(from, 0, 0).send, 40);
  const strip = (p) => [...p.events, ...p.extEvents].map((e) => { const { trackIndex, stepIndex, ...rest } = e; return [trackIndex, stepIndex, rest]; });
  for (const dest of [pat(base, 1, 0), undefined]) {
    const ops = patternPasteOps(from, { scene: 1, pattern: 0 }, dest).reduce((list, o) => pushPatternOp(list, o), []);
    const r = await read((await editProjectPayload(withReset, ops, io)).bytes);
    const dst = pat(r, 1, 0);
    assert.equal(dst.realLength, 80);
    assert.deepEqual(strip(dst), strip(pat(r, 0, 0)));
    assert.deepEqual(dst.timing, from.timing);
    assert.deepEqual(dst.follow, from.follow);
    const view = scenesWithPatternOps(base.scenes, base.scenes, ops).find((s) => s.slot === 1).patterns.find((p) => p.index === 0);
    assert.deepEqual(strip(view), strip(dst)); // what the player plays before the save is what the file holds after it
    assert.deepEqual(view.timing, dst.timing); assert.deepEqual(view.follow, dst.follow);
  }
  // A plain source pasted onto a pattern with timing / follow clears them (dest known); without dest they are left alone.
  const plain = { ...from, timing: undefined, follow: undefined };
  const cleared = await read((await editProjectPayload(withReset, patternPasteOps(plain, { scene: 1, pattern: 0 }, pat(base, 1, 0)), io)).bytes);
  assert.equal(pat(cleared, 1, 0).timing, undefined); assert.equal(pat(cleared, 1, 0).follow, undefined);
  assert.equal(patternPasteOps(plain, { scene: 1, pattern: 0 }).some((o) => ['timing', 'reset', 'follow'].includes(o.op)), false);
});

test('raw and trig lock ops validate and clear', () => {
  assert.equal(cleanPatternOps([lock({ track: 0, step: 0, kind: 'hold', value: 5000 })])[0].value, 5000);
  assert.equal(cleanPatternOps([lock({ track: 0, step: 0, kind: 'trig', value: 15 })])[0].value, null); // FULL is the default
  for (const bad of [{ kind: 'pan', value: -0x8000 }, { kind: 'send', value: 1 << 21 }, { kind: 'trig', value: 0 }, { kind: 'trig', value: 16 }]) {
    assert.throws(() => cleanPatternOps([lock({ track: 0, step: 0, ...bad })]), (e) => e.code === 'BAD_EDIT', JSON.stringify(bad));
  }
});
