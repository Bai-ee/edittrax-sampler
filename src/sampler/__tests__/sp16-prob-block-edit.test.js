// SP-16 probability and block edit ops: step probability / condition, arrangement rows + ARR on/off, long patterns. Synthetic projects only.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { readSp16File } from '../sp16-project-reader.js';
import { createSequencer } from '../sp16-preview-player.js';
import { buildProject, nodeDeflate, nodeInflate } from './fixtures/ember-project-builder.js';
import {
  cleanPatternOps, pushPatternOp, scenesWithPatternOps, editProjectPayload, stepProbOf, arrangementWithOps,
} from '../sp16-pattern-edit.js';
import { applyArrangementOps, arrangementOnAtLoad, cleanArrangementOp } from '../sp16-arrangement-edit.js';
import { parse, getNode } from '../ember/prj/valuetree.mjs';
import { unwrapContainer } from '../ember/prj/container.mjs';
import { PROB_TABLE, readProbability, stepFromBytes, STEP_BYTES } from '../ember/pattern/step-word.mjs';

const io = { inflate: nodeInflate, deflate: nodeDeflate };
const scene = (slot, patterns) => ({ slot, name: `S${slot}`, pads: [{ url: '$Ext0/%Smp/Kit/a.wav' }], patterns });
const proj = (o = {}) => buildProject({
  scenes: [scene(0, [{ index: 0, length: 16, steps: [{ track: 0, step: 0 }, { track: 0, step: 4, prob: 4 }] }, { index: 1, length: 16, steps: [{ track: 1, step: 1 }] }]), scene(1, [{ index: 0, length: 16, steps: [{ track: 2, step: 2 }] }])],
  ...o,
});
const read = (bytes) => readSp16File(bytes, 'T.prj');
const pat = (r, s = 0, i = 0) => r.scenes.find((x) => x.slot === s).patterns.find((p) => p.index === i);
const prob = (o) => ({ op: 'prob', scene: 0, pattern: 0, track: 0, step: 0, ...o });
const treeOf = async (bytes) => parse((await unwrapContainer(bytes, { inflate: nodeInflate })).payload);

// ── 1. probability ──────────────────────────────────────────────────────────

test('prob: every table value 0..45 writes word 25 and reads back as the stock entry; null/0 removes it', async () => {
  const src = await proj();
  for (const e of PROB_TABLE) {
    const out = await editProjectPayload(src, [prob({ prob: e.value })], io);
    const ev = pat(await read(out.bytes)).events.find((x) => x.trackIndex === 0 && x.stepIndex === 0);
    if (e.value === 0) { assert.equal(out.changed, false); assert.equal(ev.prob, undefined); } else assert.equal(ev.prob, e.value, e.label);
  }
  const cleared = await editProjectPayload(src, [prob({ step: 4, prob: null })], io);
  assert.equal(pat(await read(cleared.bytes)).events.find((x) => x.stepIndex === 4).prob, undefined);
  const n = parse((await unwrapContainer((await editProjectPayload(src, [prob({ prob: 45 })], io)).bytes, { inflate: nodeInflate })).payload);
  const raw = nodeInflate(getNode(n, 'ProjectData/SceneData0/PatternData0').props.find((p) => p.name === 'Steps').var.value);
  assert.equal(readProbability(stepFromBytes(raw, 0 * STEP_BYTES)).kind, 'always');
});

test('prob: an empty step ignores it, a bad value is BAD_EDIT, other steps and patterns are untouched, unedited = identical bytes', async () => {
  const src = await proj();
  const none = await editProjectPayload(src, [prob({ step: 9, prob: 3 })], io);
  assert.equal(none.changed, false); assert.deepEqual([...none.bytes], [...src]);
  assert.throws(() => cleanPatternOps([prob({ prob: 46 })]), (e) => e.code === 'BAD_EDIT');
  assert.throws(() => cleanPatternOps([prob({ prob: 1.5 })]), (e) => e.code === 'BAD_EDIT');
  const out = await editProjectPayload(src, [prob({ prob: 12 })], io);
  const r = await read(out.bytes); const before = await read(src);
  assert.deepEqual(pat(r, 0, 1), pat(before, 0, 1)); assert.deepEqual(pat(r, 1, 0), pat(before, 1, 0));
  assert.equal(pat(r).events.find((x) => x.stepIndex === 4).prob, 4);
});

test('prob: view layer matches the tree; vel and prob on one step both survive the compact list', async () => {
  const src = await proj();
  let ops = [];
  ops = pushPatternOp(ops, { op: 'step', scene: 0, pattern: 0, track: 5, step: 5, on: true });
  ops = pushPatternOp(ops, { op: 'vel', scene: 0, pattern: 0, track: 5, step: 5, velocity: 60 });
  ops = pushPatternOp(ops, { op: 'prob', scene: 0, pattern: 0, track: 5, step: 5, prob: 8 });
  ops = pushPatternOp(ops, { op: 'prob', scene: 0, pattern: 0, track: 5, step: 5, prob: 9 });
  ops = pushPatternOp(ops, { op: 'vel', scene: 0, pattern: 0, track: 0, step: 0, velocity: 70 });
  ops = pushPatternOp(ops, { op: 'prob', scene: 0, pattern: 0, track: 0, step: 0, prob: 1 });
  assert.equal(ops.length, 4);
  const base = await read(src);
  const view = scenesWithPatternOps(base.scenes, base.scenes, ops);
  const tree = await read((await editProjectPayload(src, ops, io)).bytes);
  assert.deepEqual(pat({ scenes: view }), pat(tree));
  assert.equal(stepProbOf(pat({ scenes: view }), 5, 5), 9);
  assert.equal(pat(tree).events.find((x) => x.trackIndex === 5).velocity, 60);
});

// ── 2. arrangement ──────────────────────────────────────────────────────────

const ROWS = [
  { sceneIndex: 0, patternIndex: 0, repeats: 2, bpm: 0 },
  { sceneIndex: 1, patternIndex: 0, repeats: 1, bpm: 133.5 },
  { sceneIndex: 0, patternIndex: 1, repeats: 3, bpm: 0 },
];
const withArr = () => proj({ arrangement: ROWS });
const arrOf = (r) => r.arrangement.rows.map((x) => [x.scene, x.pattern, x.repeats, x.bpm]);

test('arrangement: unedited and no-op edits keep the original bytes', async () => {
  const src = await withArr();
  const out = await editProjectPayload(src, [{ op: 'arr-set', row: 0, repeats: 2 }, { op: 'arr-on', on: true }], io); // already so
  assert.equal(out.changed, false); assert.deepEqual([...out.bytes], [...src]);
  assert.equal(out.arrangement, false);
});

test('arrangement: set, insert, delete, move round trip through the reader; view layer and tree layer agree; length leaf = row count', async () => {
  const src = await withArr();
  const ops = [
    { op: 'arr-set', row: 0, scene: 1, repeats: 4 },
    { op: 'arr-insert', at: 1, scene: 0, pattern: 1 },
    { op: 'arr-move', from: 3, to: 0 },
    { op: 'arr-delete', row: 2 },
  ];
  const out = await editProjectPayload(src, ops, io);
  assert.equal(out.changed, true); assert.equal(out.arrangement, true);
  const r = await read(out.bytes);
  assert.deepEqual(r.warnings, []);
  const expected = applyArrangementOps(ROWS.map((x) => ({ scene: x.sceneIndex, pattern: x.patternIndex, repeats: x.repeats, bpm: x.bpm })), ops).rows;
  assert.deepEqual(arrOf(r), expected.map((x) => [x.scene, x.pattern, x.repeats, x.bpm]));
  assert.equal(r.arrangement.length, expected.length);
  const node = getNode(await treeOf(out.bytes), 'ProjectData/ArrangementData0');
  assert.equal(node.props.find((p) => p.name === 'length').var.value, expected.length);
  const base = await read(src);
  assert.deepEqual(arrangementWithOps(base.arrangement, ops).arrangement.rows, r.arrangement.rows);
  assert.equal(arrOf(r).find((x) => x[3] === 133.5)?.[0], 1); // the pinned bpm travelled with its row
});

test('arrangement: deleting rows resets the freed rows to the native default; ARR on/off writes bPlayArrangement; scenes are checked', async () => {
  const src = await withArr();
  const out = await editProjectPayload(src, [{ op: 'arr-delete', row: 2 }, { op: 'arr-on', on: false }], io);
  const r = await read(out.bytes);
  assert.equal(r.playArrangement, false); assert.equal(r.arrangement.length, 2);
  const sections = nodeInflate(getNode(await treeOf(out.bytes), 'ProjectData/ArrangementData0').props.find((p) => p.name === 'Sections').var.value);
  assert.deepEqual([...sections.subarray(16, 24)], [0, 0, 1, 0, 0, 0, 0, 0]);
  await assert.rejects(editProjectPayload(src, [{ op: 'arr-insert', at: 0, scene: 9, pattern: 0 }], io), (e) => e.code === 'SCENE_MISSING');
  await assert.rejects(editProjectPayload(src, [{ op: 'arr-delete', row: 7 }], io), (e) => e.code === 'BAD_EDIT');
  await assert.rejects(editProjectPayload(await proj(), [{ op: 'arr-delete', row: 0 }], io), (e) => e.code === 'UNSUPPORTED'); // no ArrangementData
});

test('arrangement: a file saved with ARRANGEMENT on opens in arrangement playback; off, or no rows, opens in pattern mode', async () => {
  const on = await read(await withArr()); // the fixture writes bPlayArrangement true
  assert.equal(on.playArrangement, true); assert.equal(arrangementOnAtLoad(on), true);
  const off = await read((await editProjectPayload(await withArr(), [{ op: 'arr-on', on: false }], io)).bytes);
  assert.equal(arrangementOnAtLoad(off), false);
  assert.equal(arrangementOnAtLoad(await read(await proj())), false); // flag on, but no rows to play
  assert.equal(arrangementOnAtLoad(null), false);
});

test('arrangement: limits (999 rows, repeats 1..4, indexes) and a compact list', () => {
  assert.throws(() => cleanArrangementOp({ op: 'arr-set', row: 0, repeats: 5 }), (e) => e.code === 'BAD_EDIT');
  assert.throws(() => cleanArrangementOp({ op: 'arr-set', row: 0 }), (e) => e.code === 'BAD_EDIT');
  assert.throws(() => cleanArrangementOp({ op: 'arr-insert', at: 0, scene: 16, pattern: 0 }), (e) => e.code === 'BAD_EDIT');
  assert.throws(() => cleanArrangementOp({ op: 'arr-move', from: 999, to: 0 }), (e) => e.code === 'BAD_EDIT');
  const full = Array.from({ length: 999 }, () => ({ scene: 0, pattern: 0, repeats: 1, bpm: 0 }));
  assert.throws(() => applyArrangementOps(full, [cleanArrangementOp({ op: 'arr-insert', at: 0, scene: 0, pattern: 0 })]), (e) => e.code === 'BAD_EDIT');
  let ops = [];
  for (let i = 0; i < 50; i += 1) ops = pushPatternOp(ops, { op: 'arr-set', row: 1, repeats: (i % 4) + 1 });
  ops = pushPatternOp(ops, { op: 'arr-on', on: true }); ops = pushPatternOp(ops, { op: 'arr-on', on: false });
  assert.equal(ops.length, 2);
});

test('arrangement: the sequencer plays the edited rows immediately', async () => {
  const base = await read(await withArr());
  const { arrangement } = arrangementWithOps(base.arrangement, [{ op: 'arr-delete', row: 0 }, { op: 'arr-set', row: 0, scene: 0, pattern: 1, repeats: 1 }]);
  const seq = createSequencer({ scenes: base.scenes, projectBpm: 120, arrangement });
  seq.start({ arr: true });
  const t = seq.next();
  assert.equal(t.sceneSlot, 0); assert.equal(t.patternIndex, 1);
});

// ── 3. long patterns ────────────────────────────────────────────────────────

test('long: lengthen a pattern, set an extension step, read it back; Length 64 + sp16appPatternLength + sp16appSteps', async () => {
  const src = await proj();
  const ops = [{ op: 'length', scene: 0, pattern: 0, length: 130 }, { op: 'step', scene: 0, pattern: 0, track: 3, step: 129, on: true, velocity: 90 }, { op: 'step', scene: 0, pattern: 0, track: 3, step: 64, on: true }, { op: 'prob', scene: 0, pattern: 0, track: 3, step: 64, prob: 5 }];
  const out = await editProjectPayload(src, ops, io);
  assert.deepEqual(out.unverified, ['long-pattern', 'probability']); // the prob op is flagged too
  const r = await read(out.bytes);
  assert.deepEqual(r.warnings, []);
  const p = pat(r);
  assert.equal(p.length, 64); assert.equal(p.realLength, 130);
  assert.deepEqual(p.extEvents.map((e) => [e.trackIndex, e.stepIndex, e.velocity, e.prob]), [[3, 64, undefined, 5], [3, 129, 90, undefined]]);
  const node = getNode(await treeOf(out.bytes), 'ProjectData/SceneData0/PatternData0');
  const ext = nodeInflate(node.props.find((x) => x.name === 'sp16appSteps').var.value);
  assert.equal(ext.length, 128 * 16 * 152); // n = 128 per track
  assert.equal(node.props.find((x) => x.name === 'sp16appPatternLength').var.value, 130);
  assert.equal(node.props.find((x) => x.name === 'Length').var.value, 64);
  const base = await read(src);
  const view = scenesWithPatternOps(base.scenes, base.scenes, ops);
  assert.deepEqual(pat({ scenes: view }).extEvents, p.extEvents);
  assert.equal(pat({ scenes: view }).realLength, 130);
  assert.deepEqual(pat(r, 0, 1), pat(base, 0, 1));
});

test('long: grow 64..256, an existing extension keeps its steps and other sp16app leaves; 256 steps edit; clear empties the extension', async () => {
  const src = await proj({ scenes: [scene(0, [{ index: 0, length: 64, steps: [{ track: 4, step: 100 }], patternLength: 130, appMutes: [2] }])] });
  const grown = await editProjectPayload(src, [{ op: 'length', scene: 0, pattern: 0, length: 256 }, { op: 'step', scene: 0, pattern: 0, track: 0, step: 255, on: true }], io);
  const r = await read(grown.bytes);
  assert.equal(pat(r).realLength, 256);
  assert.deepEqual(pat(r).extEvents.map((e) => [e.trackIndex, e.stepIndex]), [[4, 100], [0, 255]]);
  assert.deepEqual(pat(r).appMutes, pat(await read(src)).appMutes); assert.ok(pat(r).appMutes[2]); // other leaves survive
  const cleared = await editProjectPayload(src, [{ op: 'clear', scene: 0, pattern: 0 }], io);
  assert.deepEqual(pat(await read(cleared.bytes)).extEvents, []);
  assert.equal(pat(await read(cleared.bytes)).realLength, 130);
  const off = await editProjectPayload(src, [{ op: 'step', scene: 0, pattern: 0, track: 4, step: 100, on: false }], io);
  assert.deepEqual(pat(await read(off.bytes)).extEvents, []);
});

test('long: shortening to 4..64 and a step past the final length', async () => {
  const src = await proj();
  const out = await editProjectPayload(src, [{ op: 'length', scene: 0, pattern: 0, length: 4 }], io);
  assert.equal(pat(await read(out.bytes)).realLength, 4);
  assert.equal(out.unverified, undefined);
  await assert.rejects(editProjectPayload(src, [{ op: 'length', scene: 0, pattern: 0, length: 80 }, { op: 'step', scene: 0, pattern: 0, track: 0, step: 130, on: true }], io), (e) => e.code === 'BAD_EDIT'); // 80 steps hold one 64-step extension block: steps up to 128
});

test('long: the player plays extension steps of an edited long pattern', async () => {
  const base = await read(await proj());
  const ops = [{ op: 'length', scene: 0, pattern: 0, length: 80 }, { op: 'step', scene: 0, pattern: 0, track: 3, step: 70, on: true }];
  const scenes = scenesWithPatternOps(base.scenes, base.scenes, ops);
  const seq = createSequencer({ scenes, projectBpm: 120 });
  seq.start({ scene: 0, pattern: 0 });
  let hit = null;
  for (let i = 0; i < 90 && !hit; i += 1) { const t = seq.next(); if (t.events.some((e) => e.trackIndex === 3)) hit = t.step; }
  assert.equal(hit, 70);
});

// ── long-pattern grow, save line, unverified edits ──
import { savedEditText, savePatternEditsToVirtual as clientSave } from '../sp16-virtual-client.js';

test('a length-only grow writes an extension sized for the new length (16 -> 128, 130 -> 256)', async () => {
  const grown = await editProjectPayload(await proj(), [{ op: 'length', scene: 0, pattern: 0, length: 128 }], io);
  const n1 = getNode(await treeOf(grown.bytes), 'ProjectData/SceneData0/PatternData0');
  assert.equal(nodeInflate(n1.props.find((x) => x.name === 'sp16appSteps').var.value).length, 64 * 16 * 152);
  assert.equal(pat(await read(grown.bytes)).realLength, 128);
  const src = await proj({ scenes: [scene(0, [{ index: 0, length: 64, steps: [{ track: 4, step: 100 }], patternLength: 130 }])] });
  const to256 = await editProjectPayload(src, [{ op: 'length', scene: 0, pattern: 0, length: 256 }], io);
  const n2 = getNode(await treeOf(to256.bytes), 'ProjectData/SceneData0/PatternData0');
  assert.equal(nodeInflate(n2.props.find((x) => x.name === 'sp16appSteps').var.value).length, 192 * 16 * 152);
  assert.deepEqual(pat(await read(to256.bytes)).extEvents.map((e) => [e.trackIndex, e.stepIndex]), [[4, 100]]);
});

test('grow, add a step past 64, shrink: the list prunes the unreachable step edit and the save works', async () => {
  let ops = [];
  ops = pushPatternOp(ops, { op: 'length', scene: 0, pattern: 0, length: 128 });
  ops = pushPatternOp(ops, { op: 'step', scene: 0, pattern: 0, track: 1, step: 100, on: true });
  ops = pushPatternOp(ops, { op: 'step', scene: 0, pattern: 0, track: 1, step: 70, on: true });
  ops = pushPatternOp(ops, { op: 'step', scene: 0, pattern: 0, track: 1, step: 5, on: true });
  ops = pushPatternOp(ops, { op: 'length', scene: 0, pattern: 0, length: 80 });
  assert.deepEqual(ops.filter((o) => o.op === 'step').map((o) => o.step), [70, 5]);
  const out = await editProjectPayload(await proj(), ops, io);
  assert.deepEqual(pat(await read(out.bytes)).extEvents.map((e) => e.stepIndex), [70]);
  ops = pushPatternOp(ops, { op: 'length', scene: 0, pattern: 0, length: 32 });
  assert.deepEqual(ops.filter((o) => o.op === 'step').map((o) => o.step), [5]);
  assert.equal(pat(await read((await editProjectPayload(await proj(), ops, io)).bytes)).realLength, 32);
});

test('probability is UNVERIFIED; sp16xBanks blocks row shifts; a missing or non-bool bPlayArrangement is UNSUPPORTED', async () => {
  const prob5 = await editProjectPayload(await proj(), [prob({ prob: 5 })], io);
  assert.deepEqual(prob5.unverified, ['probability']);
  const { parse: p2, serialize: ser, setVar, V } = await import('../ember/prj/valuetree.mjs');
  const { wrapContainer } = await import('../ember/prj/container.mjs');
  const mutate = async (fn) => {
    const u = await unwrapContainer(await withArr(), { inflate: nodeInflate });
    const root = p2(u.payload); fn(root, setVar, V);
    return wrapContainer(ser(root), { deflate: nodeDeflate });
  };
  const banks = await mutate((root, sv, V) => sv(root, 'ProjectData/ArrangementData0', 'sp16xBanks', V.int(3)));
  for (const op of [{ op: 'arr-insert', at: 0, scene: 0, pattern: 0 }, { op: 'arr-delete', row: 0 }, { op: 'arr-move', from: 0, to: 1 }]) {
    await assert.rejects(editProjectPayload(banks, [op], io), (e) => e.code === 'UNSUPPORTED');
  }
  const ok = await editProjectPayload(banks, [{ op: 'arr-set', row: 0, repeats: 4 }], io);
  assert.equal(ok.changed, true);
  const noFlag = await mutate((root) => { const n = getNode(root, 'ProjectData'); n.props = n.props.filter((x) => x.name !== 'bPlayArrangement'); n.dirty = true; });
  await assert.rejects(editProjectPayload(noFlag, [{ op: 'arr-on', on: false }], io), (e) => e.code === 'UNSUPPORTED');
});


// ── view helpers ──
import { blockCount, blockKeys, blockLengthOf, blockRangeText, probText, stepProb } from '../sp16-prob-block-view.js';
import { trackEventSteps } from '../sp16-preview-ui.js';

test('view: 64-step blocks, absolute step keys, ranges', () => {
  assert.deepEqual([16, 64, 65, 130, 256].map(blockCount), [1, 1, 2, 3, 4]);
  assert.deepEqual([blockLengthOf(130, 0), blockLengthOf(130, 1), blockLengthOf(130, 2), blockLengthOf(130, 3)], [64, 64, 2, 0]);
  const k = blockKeys(1, 130, 2);
  assert.deepEqual(k.map((x) => x.step), Array.from({ length: 16 }, (_, i) => 128 + 16 + i));
  assert.equal(k[0].inRange, false); // block 3 holds steps 129 and 130 only: page 2 of it is out of range
  assert.equal(blockKeys(0, 130, 2)[1].inRange, true); assert.equal(blockKeys(0, 130, 2)[2].inRange, false);
  assert.equal(blockKeys(0, 64, 1).some((x) => x.inRange), false);
  assert.equal(blockRangeText(1), '65-128');
  const p = { events: [{ trackIndex: 1, stepIndex: 3 }], extEvents: [{ trackIndex: 1, stepIndex: 70 }, { trackIndex: 2, stepIndex: 71 }] };
  assert.deepEqual([...trackEventSteps(p, 1)], [3, 70]);
});

test('view: PROB text is the stock table label; stepping walks 0..45 and wraps', () => {
  assert.deepEqual([undefined, 1, 4, 7, 8, 9, 10, 44, 45].map(probText), ['OFF', '10%', '50%', '90%', '1ST', 'NOT 1ST', '1:2', '8:8', 'ALWAYS']);
  assert.equal(stepProb(undefined, 1), 1); assert.equal(stepProb(45, 1), 0); assert.equal(stepProb(undefined, -1), 45); assert.equal(stepProb(8, -1), 7);
});

// ── private check (never in CI) ──
const PRIVATE = process.env.SP16_PRIVATE_FIXTURE;
test('private: edits on a real project leave the rest of the bytes alone', { skip: !PRIVATE }, async () => {
  const f = fs.readdirSync(PRIVATE).find((n) => /\.prj$/i.test(n));
  if (!f) return;
  const src = new Uint8Array(fs.readFileSync(`${PRIVATE}/${f}`));
  const out = await editProjectPayload(src, [], io);
  assert.deepEqual([...out.bytes], [...src]);
});
