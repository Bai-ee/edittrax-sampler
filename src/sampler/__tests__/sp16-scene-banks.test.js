// SP-16 banks B-D: reading Sp16xSceneData16..63, the scene-add op (view + tree), bank rules, scene tempo for bank scenes. Synthetic projects only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readSp16File } from '../sp16-project-reader.js';
import { createSequencer } from '../sp16-preview-player.js';
import { buildProject, fullProject, nodeDeflate, nodeInflate } from './fixtures/ember-project-builder.js';
import { cleanPatternOps, pushPatternOp, scenesWithPatternOps, editProjectPayload } from '../sp16-pattern-edit.js';
import { parse, getNode } from '../ember/prj/valuetree.mjs';
import { unwrapContainer } from '../ember/prj/container.mjs';

const io = { inflate: nodeInflate, deflate: nodeDeflate };
const read = (bytes) => readSp16File(bytes, 'T.prj');
const treeOf = async (bytes) => parse((await unwrapContainer(bytes, { inflate: nodeInflate })).payload);
const bankScene = (slot, name, steps = [{ track: 1, step: 3 }]) => ({ slot, name, bpm: 100 + slot, pads: [{ url: '$Ext0/%Smp/Kit/b.wav' }], patterns: [{ index: 0, length: 16, steps }, { index: 16, length: 32, steps: [{ track: 2, step: 9 }] }] });
const withBanks = (n = 2, o = {}) => fullProject(Array.from({ length: n }, (_, i) => bankScene(16 + i, `B${i + 1}`)), o);
const add = (o = {}) => ({ op: 'scene-add', scene: 16, from: 0, empty: false, ...o });

// ── reader ──────────────────────────────────────────────────────────────────

test('reader: Sp16xSceneData16.. are scenes 17.., their Sp16xPatternData16.. are patterns 17.., sp16xSceneIndex is the real start scene', async () => {
  const r = await read(await withBanks(3, { startScene: 17, startPattern: 16 }));
  assert.deepEqual(r.warnings, []);
  assert.deepEqual(r.scenes.map((s) => s.slot), Array.from({ length: 19 }, (_, i) => i));
  const b = r.scenes.find((s) => s.slot === 17);
  assert.equal(b.name, 'B2'); assert.equal(b.bpm, 117);
  assert.deepEqual(b.patterns.map((p) => [p.index, p.length]), [[0, 16], [16, 32]]);
  assert.deepEqual(b.patterns[1].events.map((e) => [e.trackIndex, e.stepIndex]), [[2, 9]]);
  assert.equal(r.sceneIndex, 17); assert.equal(r.patternIndex, 16);
});

test('reader: a start scene below 16 is the stock sceneIndex; the extra is only for 16..63', async () => {
  const r = await read(await withBanks(1, { startScene: 5 }));
  assert.equal(r.sceneIndex, 5);
});

test('reader: a scene past a gap is invisible (warning), and a short bank A warns that EMBER16 loads no banks', async () => {
  const gap = await read(await fullProject([bankScene(16, 'B1'), bankScene(18, 'B3')]));
  assert.deepEqual(gap.scenes.map((s) => s.slot).slice(16), [16]);
  assert.match(gap.warnings.join('|'), /scenes 19 are invisible/);
  const short = await read(await buildProject({ scenes: [{ slot: 0, name: 'A', pads: [] }, bankScene(16, 'B1')] }));
  assert.match(short.warnings.join('|'), /bank A holds fewer than 16/);
  assert.deepEqual(short.scenes.map((s) => s.slot), [0, 16]);
});

// ── player ──────────────────────────────────────────────────────────────────

test('sequencer plays a bank scene: request, loop, its own tempo', async () => {
  const r = await read(await withBanks(2));
  const seq = createSequencer({ scenes: r.scenes, projectBpm: r.bpm });
  seq.start({ sceneSlot: 0, patternIndex: 0 });
  seq.requestScene(17, 16);
  let tick;
  const seen = [];
  for (let i = 0; i < 40; i += 1) { tick = seq.next(); if (tick.events.length) seen.push([tick.sceneSlot, tick.patternIndex, tick.step, tick.events[0].trackIndex, tick.bpm]); }
  assert.ok(seen.some((e) => e[0] === 17 && e[1] === 16 && e[2] === 9 && e[3] === 2 && e[4] === 117), JSON.stringify(seen));
});

// ── ops ─────────────────────────────────────────────────────────────────────

test('scene-add: validation (bank scenes only, from is a scene, empty is a bool)', () => {
  for (const bad of [add({ scene: 15 }), add({ scene: 64 }), add({ from: -1 }), add({ from: null }), add({ empty: 'yes' }), { op: 'scene-add', scene: 16 }]) assert.throws(() => cleanPatternOps([bad]), (e) => e.code === 'BAD_EDIT');
  assert.deepEqual(cleanPatternOps([{ ...add(), junk: 1 }]), [add()]);
  assert.equal(pushPatternOp([add()], add()).length, 1);
});

test('scene-add (copy): a new Sp16xSceneData16 node after the last scene, its name / patterns / tempo cloned, reads back as scene 17; the source is untouched; flagged banks', async () => {
  const src = await fullProject();
  const out = await editProjectPayload(src, [add({ from: 3 })], io);
  assert.equal(out.changed, true);
  assert.deepEqual(out.unverified, ['banks']);
  const root = await treeOf(out.bytes);
  const kinds = root.children.map((c) => c.type);
  assert.equal(kinds.indexOf('Sp16xSceneData16'), kinds.indexOf('SceneData15') + 1);
  const r = await read(out.bytes);
  const copy = r.scenes.find((s) => s.slot === 16);
  const before = await read(src);
  assert.equal(copy.name, 'A4');
  assert.deepEqual(copy.patterns, before.scenes[3].patterns);
  assert.deepEqual(r.scenes.slice(0, 16), before.scenes);
  assert.equal(r.scenes.length, 17);
});

test('scene-add (empty): no samples, one empty pattern 1, then it takes edits like any scene; the source scene stays', async () => {
  const src = await fullProject();
  const ops = [add({ empty: true }), { op: 'step', scene: 16, pattern: 0, track: 4, step: 6, on: true }];
  const out = await editProjectPayload(src, ops, io);
  const r = await read(out.bytes);
  const n = r.scenes.find((s) => s.slot === 16);
  assert.equal(n.name, '');
  assert.ok(n.tracks.every((t) => !t.sample));
  assert.deepEqual(n.patterns.map((p) => [p.index, p.length]), [[0, 16]]);
  assert.deepEqual(n.patterns[0].events.map((e) => [e.trackIndex, e.stepIndex]), [[4, 6]]);
  assert.deepEqual(r.scenes[0], (await read(src)).scenes[0]);
  assert.deepEqual(out.unverified, ['banks']);
});

test('scene-add: view layer builds the same scene the tree does', async () => {
  const src = await fullProject();
  const base = (await read(src)).scenes;
  for (const empty of [false, true]) {
    const ops = [add({ from: 2, empty }), { op: 'step', scene: 16, pattern: 0, track: 7, step: 2, on: true }];
    const view = scenesWithPatternOps(base, base, ops).find((s) => s.slot === 16);
    const tree = (await read((await editProjectPayload(src, ops, io)).bytes)).scenes.find((s) => s.slot === 16);
    assert.deepEqual(view.patterns, tree.patterns, `empty ${empty}`);
    assert.equal(view.name, tree.name);
    assert.deepEqual(view.tracks.map((t) => !!t.sample), tree.tracks.map((t) => !!t.sample));
    assert.equal(view.empty, false);
  }
});

test('scene-add: contiguous (takes the NEXT index), a second add follows the first, 64 is the cap', async () => {
  const src = await withBanks(2);
  await assert.rejects(editProjectPayload(src, [add({ scene: 20 })], io), (e) => e.code === 'BAD_EDIT' && /next free scene \(19\)/.test(e.message));
  const out = await editProjectPayload(src, [add({ scene: 18, from: 16 }), add({ scene: 19, from: 18, empty: true })], io);
  const r = await read(out.bytes);
  assert.deepEqual(r.scenes.map((s) => s.slot).slice(16), [16, 17, 18, 19]);
  assert.equal(r.scenes[18].name, 'B1');
  const full = await fullProject(Array.from({ length: 48 }, (_, i) => bankScene(16 + i, `B${i}`, [])));
  await assert.rejects(editProjectPayload(full, [add({ scene: 64 })], io), (e) => e.code === 'BAD_EDIT');
});

test('scene-add: bank A must hold all 16 scenes first (refused with a clear message, nothing is padded); a missing source is SCENE_MISSING', async () => {
  const short = await buildProject({ scenes: [{ slot: 0, name: 'A', pads: [] }, { slot: 1, name: 'B', pads: [] }] });
  await assert.rejects(editProjectPayload(short, [add()], io), (e) => e.code === 'UNSUPPORTED' && /bank A must hold all 16 scenes/.test(e.message));
  await assert.rejects(editProjectPayload(await fullProject(), [add({ from: 30 })], io), (e) => e.code === 'SCENE_MISSING');
});

test('edits inside a bank scene write Sp16xSceneData / Sp16xPatternData leaves and are flagged banks; others untouched', async () => {
  const src = await withBanks(2);
  const ops = [{ op: 'step', scene: 17, pattern: 16, track: 5, step: 1, on: true }, { op: 'length', scene: 16, pattern: 0, length: 32 }];
  const out = await editProjectPayload(src, ops, io);
  assert.deepEqual(out.unverified, ['banks']);
  const r = await read(out.bytes); const before = await read(src);
  assert.deepEqual(r.scenes[17].patterns[1].events.map((e) => [e.trackIndex, e.stepIndex]), [[2, 9], [5, 1]]);
  assert.equal(r.scenes[16].patterns[0].realLength, 32);
  assert.deepEqual(r.scenes.slice(0, 16), before.scenes.slice(0, 16));
  assert.ok(getNode(await treeOf(out.bytes), 'ProjectData/Sp16xSceneData17/Sp16xPatternData16'));
});

test('an edit that touches only bank A is not flagged banks; an unedited save is byte identical', async () => {
  const src = await withBanks(1);
  const out = await editProjectPayload(src, [{ op: 'step', scene: 1, pattern: 0, track: 3, step: 8, on: true }], io);
  assert.equal(out.unverified, undefined);
  const none = await editProjectPayload(src, [{ op: 'step', scene: 16, pattern: 0, track: 1, step: 3, on: true }], io); // already on
  assert.equal(none.changed, false); assert.deepEqual([...none.bytes], [...src]);
});

test('scene tempo covers bank scenes (slot 16..63): tree edit, flagged banks; bad slot refused', async () => {
  const src = await withBanks(2);
  const out = await editProjectPayload(src, [], { ...io, tempo: { sceneBpm: { 17: 133.5 } } });
  assert.equal((await read(out.bytes)).scenes[17].bpm, 133.5);
  assert.deepEqual(out.unverified, ['banks']);
  const bankA = await editProjectPayload(src, [], { ...io, tempo: { sceneBpm: { 2: 90 } } });
  assert.equal(bankA.unverified, undefined);
  await assert.rejects(editProjectPayload(src, [], { ...io, tempo: { sceneBpm: { 25: 90 } } }), (e) => e.code === 'SCENE_MISSING');
});

test('arrangement rows cannot target scenes 17+ (sp16xBanks out of scope): arr ops refuse scene > 15', () => {
  assert.throws(() => cleanPatternOps([{ op: 'arr-set', row: 0, scene: 16 }]), (e) => e.code === 'BAD_EDIT');
  assert.throws(() => cleanPatternOps([{ op: 'arr-insert', at: 0, scene: 16, pattern: 0 }]), (e) => e.code === 'BAD_EDIT');
});

test('tree layer: the arrangement scene check finds bank B-D scenes by their Sp16xSceneData node name', async () => {
  const { applyArrangementToTree } = await import('../sp16-edit-tree-arrangement.js');
  const arrangement = [{ sceneIndex: 0, patternIndex: 0, repeats: 1, bpm: 0 }];
  const root = await treeOf(await withBanks(1, { arrangement }));
  await applyArrangementToTree(root, [{ op: 'arr-set', row: 0, scene: 16 }], io);
  await assert.rejects(applyArrangementToTree(await treeOf(await withBanks(1, { arrangement })), [{ op: 'arr-insert', at: 0, scene: 17, pattern: 0 }], io),
    (e) => e.code === 'SCENE_MISSING');
});

test('tempo-only save path (byte patch): bank scene slots 16..63 patch Sp16xSceneData<n>.bpm; bank A is unchanged', async () => {
  const { patchPrjBlob } = await import('../sp16-bpm-edit.js');
  const src = await withBanks(3);
  const out = await patchPrjBlob(src, { sceneBpm: { 18: 150, 1: 90 } });
  const r = await read(out);
  assert.equal(r.scenes[18].bpm, 150); assert.equal(r.scenes[1].bpm, 90); assert.equal(r.scenes[17].bpm, 117);
  await assert.rejects(patchPrjBlob(src, { sceneBpm: { 30: 90 } }), (e) => e.code === 'SCENE_MISSING');
});

test('a new scene takes its own tempo edit: the copy starts with the source tempo, inherit (0) is a real edit against it', async () => {
  const { setTempoEdit, applyTempoEdits, emptyTempoEdits, tempoBaseOf, tempoPayload } = await import('../sp16-bpm-edit.js');
  const src = await withBanks(1);
  const file = await read(src);
  const ops = [add({ scene: 17, from: 16 })];
  const scenes = scenesWithPatternOps(file.scenes, file.scenes, ops);
  const project = { ...file, scenes };
  assert.equal(scenes.find((s) => s.slot === 17).bpm, 116);
  const base = tempoBaseOf(file); base.scenes[17] = base.scenes[16]; // what the screen does when it adds the scene
  const edits = setTempoEdit(emptyTempoEdits(), base, { target: 'scene', slot: 17, value: 0 });
  assert.deepEqual(tempoPayload(edits), { sceneBpm: { 17: 0 } });
  const t = applyTempoEdits(project, base, edits);
  assert.equal(t.scenes.find((s) => s.slot === 17).effectiveBpm, file.bpm);
  const out = await editProjectPayload(src, ops, { ...io, tempo: { sceneBpm: { 17: 0 } } });
  assert.equal((await read(out.bytes)).scenes[17].bpm, 0);
});

test('scene-add: a bank A scene missing its child nodes refuses the bank add with a clear message', async () => {
  const src = await fullProject([], { bankA: (slot) => ({ name: `A${slot}`, pads: [], noSendFx: slot === 5 }) });
  await assert.rejects(editProjectPayload(src, [add()], io), (e) => e.code === 'UNSUPPORTED' && /bank A scene 6 is incomplete/.test(e.message));
});

test('NEW EMPTY: the tree and the view agree (no sample, trim zeroed, no steps, no name)', async () => {
  const src = await fullProject([], { bankA: (slot) => ({ name: `A${slot}`, pads: [{ url: '$Ext0/%Smp/Kit/a.wav', startSample: 100, lengthSample: 5000 }], patterns: [{ index: 0, length: 16, steps: [{ track: 0, step: 1 }] }] }) });
  const file = await read(src);
  const ops = [add({ scene: 16, from: 0, empty: true })];
  const view = scenesWithPatternOps(file.scenes, file.scenes, ops).find((s) => s.slot === 16);
  const tree = (await read((await editProjectPayload(src, ops, io)).bytes)).scenes.find((s) => s.slot === 16);
  assert.equal(view.tracks[0].startSample, 0); assert.equal(view.tracks[0].lengthSample, 0);
  for (const t of [0, 1]) for (const k of ['startSample', 'lengthSample']) assert.equal(tree.tracks[t][k], view.tracks[t][k], `${k} track ${t}`);
  assert.equal(tree.tracks[0].sample, null); assert.equal(tree.patterns.length, 1); assert.equal((tree.patterns[0].events || []).length, 0);
});
