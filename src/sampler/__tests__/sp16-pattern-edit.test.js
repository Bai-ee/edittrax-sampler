// SP-16 pattern edit: op list, view layer and ValueTree layer agree; unedited = byte-identical; synthetic projects only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readSp16File } from '../sp16-project-reader.js';
import { buildProject, nodeDeflate, nodeInflate } from './fixtures/ember-project-builder.js';
import {
  cleanPatternOps, pushPatternOp, scenesWithPatternOps, editProjectPayload, Sp16PatternEditError, stepVelocityOf, stepSetOf, sampleRefsOfTree,
} from '../sp16-pattern-edit.js';
import { parse, getNode } from '../ember/prj/valuetree.mjs';
import { unwrapContainer } from '../ember/prj/container.mjs';
import { emptyStepWords, setStep, stepFromBytes, STEP_BYTES } from '../ember/pattern/step-word.mjs';

const io = { inflate: nodeInflate, deflate: nodeDeflate };
const project = (patterns, extra = {}) => buildProject({ scenes: [{ slot: 0, name: 'A', pads: [{ url: '$Ext0/%Smp/Kit/a.wav' }], patterns }, { slot: 1, name: 'B', patterns: [{ index: 0, length: 16, steps: [{ track: 3, step: 3 }] }] }], ...extra });
const read = async (bytes) => readSp16File(bytes, 'T.prj');
const pat = (r, scene = 0, index = 0) => r.scenes.find((s) => s.slot === scene).patterns.find((p) => p.index === index);
const cells = (p) => [...p.events, ...p.extEvents].map((e) => [e.trackIndex, e.stepIndex, e.velocity]);
const step = (o) => ({ op: 'step', scene: 0, pattern: 0, ...o });
const base = () => project([{ index: 0, length: 16, steps: [{ track: 0, step: 0 }, { track: 0, step: 4, velocity: 100 }, { track: 5, step: 8 }] }, { index: 1, length: 32, steps: [{ track: 1, step: 1 }] }]);

test('step on / off on the tree: the reader sees exactly the edit, other patterns and scenes are untouched', async () => {
  const src = await base();
  const out = await editProjectPayload(src, [step({ track: 2, step: 6, on: true }), step({ track: 0, step: 4, on: false }), step({ track: 5, step: 8, on: false })], io);
  assert.equal(out.changed, true);
  const r = await read(out.bytes);
  assert.deepEqual(r.warnings, []);
  assert.deepEqual(cells(pat(r)), [[0, 0, undefined], [2, 6, undefined]]);
  const before = await read(src);
  assert.deepEqual(pat(r, 0, 1), pat(before, 0, 1)); // same scene, other pattern
  assert.deepEqual(pat(r, 1, 0), pat(before, 1, 0)); // other scene
});

test('a new step is the spec default record: flags 0xF, no locks, no unrecognized slice words', async () => {
  const src = await base();
  const out = await editProjectPayload(src, [step({ track: 7, step: 9, on: true })], io);
  const u = await unwrapContainer(out.bytes, { inflate: nodeInflate });
  const node = getNode(parse(u.payload), 'ProjectData/SceneData0/PatternData0');
  const raw = nodeInflate(node.props.find((p) => p.name === 'Steps').var.value);
  assert.deepEqual([...stepFromBytes(raw, (7 * 64 + 9) * STEP_BYTES)], [...setStep(7, 9)]);
  const ev = pat(await read(out.bytes)).events.find((e) => e.trackIndex === 7);
  assert.equal(ev.velocity, undefined); assert.equal(ev.sliceUnrecognized, undefined);
});

test('velocity: set, replace, clear the lock; a velocity on an empty step is ignored; step on with velocity', async () => {
  const src = await base();
  const out = await editProjectPayload(src, [
    { op: 'vel', scene: 0, pattern: 0, track: 0, step: 0, velocity: 33 },
    { op: 'vel', scene: 0, pattern: 0, track: 0, step: 4, velocity: null },
    { op: 'vel', scene: 0, pattern: 0, track: 9, step: 9, velocity: 50 },
    step({ track: 2, step: 2, on: true, velocity: 77 }),
  ], io);
  const p = pat(await read(out.bytes));
  assert.deepEqual(cells(p), [[0, 0, 33], [0, 4, undefined], [2, 2, 77], [5, 8, undefined]]);
});

test('length: 4..64 round trips; shortening a long pattern keeps both leaves (the app leaf goes neutral, nothing dropped)', async () => {
  const src = await base();
  for (const len of [4, 40, 64]) {
    const r = await read((await editProjectPayload(src, [{ op: 'length', scene: 0, pattern: 0, length: len }], io)).bytes);
    assert.equal(pat(r).length, len); assert.equal(pat(r).realLength, len);
  }
  const longSrc = await project([{ index: 0, length: 64, steps: [{ track: 4, step: 100 }], patternLength: 130 }]);
  const out = await editProjectPayload(longSrc, [{ op: 'length', scene: 0, pattern: 0, length: 32 }], io);
  assert.deepEqual(out.unverified, ['long-pattern']);
  const r = await read(out.bytes);
  assert.equal(pat(r).length, 32); assert.equal(pat(r).realLength, 32);
  const u = await unwrapContainer(out.bytes, { inflate: nodeInflate });
  const node = getNode(parse(u.payload), 'ProjectData/SceneData0/PatternData0');
  assert.ok(node.props.some((p) => p.name === 'sp16appSteps'), 'extension block kept');
  assert.equal(node.props.find((p) => p.name === 'sp16appPatternLength').var.value, 64);
  const same = await editProjectPayload(longSrc, [step({ track: 1, step: 2, on: true })], io); // a step inside the first 64 still edits
  const r2 = await read(same.bytes);
  assert.equal(pat(r2).length, 64); assert.equal(pat(r2).realLength, 130);
  assert.deepEqual(pat(r2).extEvents.map((e) => [e.trackIndex, e.stepIndex]), [[4, 100]]);
  assert.deepEqual(same.unverified, ['long-pattern']); // any saved edit of a pattern over 64 steps is flagged
});

test('limits: length 4..256 and step 0..255 are clean; the rest is BAD_EDIT; a step past the pattern is refused on the tree', async () => {
  assert.throws(() => cleanPatternOps([{ op: 'length', scene: 0, pattern: 0, length: 3 }]), (e) => e.code === 'BAD_EDIT');
  assert.throws(() => cleanPatternOps([{ op: 'length', scene: 0, pattern: 0, length: 257 }]), (e) => e.code === 'BAD_EDIT');
  assert.equal(cleanPatternOps([{ op: 'length', scene: 0, pattern: 0, length: 256 }])[0].length, 256);
  assert.equal(cleanPatternOps([step({ track: 0, step: 255, on: true })])[0].step, 255);
  assert.throws(() => cleanPatternOps([step({ track: 0, step: 256, on: true })]), (e) => e.code === 'BAD_EDIT');
  await assert.rejects(editProjectPayload(await base(), [step({ track: 0, step: 70, on: true })], io), (e) => e.code === 'BAD_EDIT'); // a 16-step pattern has no step 71
});

test('clear empties the pattern (locks go too) and leaves the others', async () => {
  const src = await project([{ index: 0, length: 64, steps: [{ track: 0, step: 0, velocity: 90 }, { track: 3, step: 70 }], patternLength: 80 }, { index: 1, length: 16, steps: [{ track: 1, step: 1 }] }]);
  const r = await read((await editProjectPayload(src, [{ op: 'clear', scene: 0, pattern: 0 }], io)).bytes);
  assert.deepEqual(cells(pat(r)), []);
  assert.equal(pat(r).realLength, 80);
  assert.deepEqual(cells(pat(r, 0, 1)), [[1, 1, undefined]]);
  assert.deepEqual(r.warnings, []);
});

test('nothing edited: the original bytes come back (empty list, a no-op toggle, a velocity on an empty step, the same length)', async () => {
  const src = await base();
  for (const ops of [[], [step({ track: 9, step: 9, on: false })], [{ op: 'vel', scene: 0, pattern: 0, track: 9, step: 9, velocity: 40 }], [{ op: 'length', scene: 0, pattern: 0, length: 16 }], [step({ track: 0, step: 0, on: true })]]) {
    const out = await editProjectPayload(src, ops, io);
    assert.equal(out.changed, false);
    assert.deepEqual(out.bytes, src);
  }
});

test('an edit recompresses only the edited pattern: every other leaf keeps its original bytes', async () => {
  const src = await base();
  const out = await editProjectPayload(src, [step({ track: 2, step: 6, on: true })], io);
  const a = parse((await unwrapContainer(src, { inflate: nodeInflate })).payload);
  const b = parse((await unwrapContainer(out.bytes, { inflate: nodeInflate })).payload);
  const raw = (root, path) => getNode(root, path).raw;
  assert.deepEqual(raw(b, 'ProjectData/SceneData0/PatternData1'), raw(a, 'ProjectData/SceneData0/PatternData1'));
  assert.deepEqual(raw(b, 'ProjectData/SceneData1'), raw(a, 'ProjectData/SceneData1'));
  assert.notDeepEqual(raw(b, 'ProjectData/SceneData0/PatternData0'), raw(a, 'ProjectData/SceneData0/PatternData0'));
});

test('tempo edits ride along on the tree', async () => {
  const src = await base();
  const r = await read((await editProjectPayload(src, [], { ...io, tempo: { projectBpm: 131.5, sceneBpm: { 1: 90 } } })).bytes);
  assert.equal(r.bpm, 131.5);
  assert.equal(r.scenes.find((s) => s.slot === 1).bpm, 90);
});

test('errors: missing pattern, bad ops', async () => {
  const src = await base();
  await assert.rejects(editProjectPayload(src, [step({ pattern: 9, track: 0, step: 0, on: true })], io), (e) => e instanceof Sp16PatternEditError && e.code === 'PATTERN_MISSING');
  for (const bad of [{ op: 'nope', scene: 0, pattern: 0 }, step({ track: 16, step: 0, on: true }), step({ track: 0, step: 300, on: true }), step({ track: 0, step: 0 }), { op: 'vel', scene: 0, pattern: 0, track: 0, step: 0, velocity: 200 }, { op: 'length', scene: 0, pattern: 0, length: 0 }, { op: 'clear', scene: 64, pattern: 0 }]) {
    assert.throws(() => cleanPatternOps([bad]), (e) => e.code === 'BAD_EDIT');
  }
  assert.throws(() => cleanPatternOps('x'), (e) => e.code === 'BAD_EDIT');
  assert.throws(() => cleanPatternOps(Array.from({ length: 5000 }, () => ({ op: 'clear', scene: 0, pattern: 0 }))), (e) => e.code === 'BAD_EDIT');
});

test('pushPatternOp keeps the list compact: later ops on a step replace earlier ones, clear drops step edits, velocity folds into a step on', () => {
  let ops = [];
  ops = pushPatternOp(ops, step({ track: 1, step: 1, on: true }));
  ops = pushPatternOp(ops, { op: 'vel', scene: 0, pattern: 0, track: 1, step: 1, velocity: 60 });
  assert.deepEqual(ops, [step({ track: 1, step: 1, on: true, velocity: 60 })]);
  ops = pushPatternOp(ops, { op: 'vel', scene: 0, pattern: 0, track: 1, step: 1, velocity: null });
  assert.deepEqual(ops, [step({ track: 1, step: 1, on: true })]);
  ops = pushPatternOp(ops, step({ track: 1, step: 1, on: false }));
  assert.equal(ops.length, 1); assert.equal(ops[0].on, false);
  ops = pushPatternOp(ops, { op: 'length', scene: 0, pattern: 0, length: 32 });
  ops = pushPatternOp(ops, { op: 'length', scene: 0, pattern: 0, length: 48 });
  ops = pushPatternOp(ops, step({ track: 2, step: 2, on: true }));
  ops = pushPatternOp(ops, { op: 'clear', scene: 0, pattern: 0 });
  assert.deepEqual(ops.map((o) => o.op), ['length', 'clear']);
  assert.equal(ops[0].length, 48);
});

test('the view layer and the tree layer agree on a mixed edit list', async () => {
  const src = await base();
  const baseR = await read(src);
  let ops = [];
  for (const o of [
    step({ track: 2, step: 6, on: true, velocity: 90 }), step({ track: 0, step: 0, on: false }), { op: 'vel', scene: 0, pattern: 0, track: 5, step: 8, velocity: 12 },
    step({ track: 15, step: 63, on: true }), { op: 'length', scene: 0, pattern: 1, length: 48 }, step({ pattern: 1, track: 3, step: 40, on: true }),
    { op: 'clear', scene: 0, pattern: 1 }, step({ pattern: 1, track: 1, step: 30, on: true }), step({ scene: 1, track: 4, step: 4, on: true }),
  ]) ops = pushPatternOp(ops, o);
  const viewScenes = scenesWithPatternOps(baseR.scenes, baseR.scenes, ops);
  const treeR = await read((await editProjectPayload(src, ops, io)).bytes);
  for (const slot of [0, 1]) {
    const v = viewScenes.find((s) => s.slot === slot);
    const t = treeR.scenes.find((s) => s.slot === slot);
    assert.deepEqual(v.patterns.map((p) => [p.index, p.length, p.realLength, cells(p)]), t.patterns.map((p) => [p.index, p.length, p.realLength, cells(p)]), `scene ${slot}`);
  }
  // Undo: with no ops the original patterns (same objects) come back.
  const undone = scenesWithPatternOps(viewScenes, baseR.scenes, []);
  assert.equal(undone[0].patterns, baseR.scenes[0].patterns);
  assert.equal(stepVelocityOf(viewScenes[0].patterns[0], 2, 6), 90);
  assert.deepEqual([...stepSetOf(viewScenes[0].patterns[0], 2)], [6]);
  assert.equal(emptyStepWords().length, 38);
});

test('the sequencer plays an edit on the very next tick (setScenes), without a restart', async () => {
  const { createSequencer } = await import('../sp16-preview-player.js');
  const r = await read(await base());
  const seq = createSequencer({ scenes: r.scenes, projectBpm: 120, seed: 1 });
  seq.start?.({ sceneSlot: 0, patternIndex: 0 });
  const first = seq.next();
  assert.deepEqual(first.events.map((e) => e.trackIndex), [0]); // step 0 of the file
  const edited = scenesWithPatternOps(r.scenes, r.scenes, pushPatternOp([], step({ track: 7, step: 1, on: true, velocity: 64 })));
  seq.setScenes(edited);
  const second = seq.next(); // step 1
  assert.deepEqual(second.events.map((e) => [e.trackIndex, e.velocity]), [[7, 64]]);
});

test('sampleRefsOfTree reads every scene node present, not only bank A', async () => {
  const { makeNode, V } = await import('../ember/prj/valuetree.mjs');
  const root = parse((await unwrapContainer(await project([{ index: 0, length: 16, steps: [] }]), { inflate: nodeInflate })).payload);
  const pad = makeNode('TrackData0', {}, [makeNode('PlaybackData', { audioSourceUrl: V.string('$Ext0/%Smp/Bank/b.wav') })]);
  root.children.push(makeNode('Sp16xSceneData16', {}, [pad]));
  assert.deepEqual(sampleRefsOfTree(root), ['$Ext0/%Smp/Kit/a.wav', '$Ext0/%Smp/Bank/b.wav']);
});
