// SP-16 per-track timing / polymeter: reader, timed grid maths, sequencer, timing + reset ops (view + tree).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readSp16File } from '../sp16-project-reader.js';
import { createSequencer, timedHits, resetSegmentTicks, trackIsTimed } from '../sp16-preview-player.js';
import { fullProject, nodeDeflate, nodeInflate } from './fixtures/ember-project-builder.js';
import { pushPatternOp, cleanPatternOps, scenesWithPatternOps, editProjectPayload } from '../sp16-pattern-edit.js';
import { parse, getNode } from '../ember/prj/valuetree.mjs';
import { unwrapContainer } from '../ember/prj/container.mjs';

const io = { inflate: nodeInflate, deflate: nodeDeflate };
const read = (b) => readSp16File(b, 'T.prj');
const treeOf = async (b) => parse((await unwrapContainer(b, { inflate: nodeInflate })).payload);
const def = () => ({ length: Array(16).fill(0), start: Array(16).fill(0), rate: Array(16).fill(2) });
const T = (o = {}) => ({ lengths: Array(16).fill(0), starts: Array(16).fill(0), rates: Array(16).fill(2), reset: 0, ...o });
const project = (pat0 = {}) => fullProject([], { bankA: (slot) => ({ name: `A${slot}`, pads: [{ url: '$Ext0/%Smp/Kit/a.wav' }], patterns: [{ index: 0, length: 16, steps: [{ track: 0, step: 0 }, { track: 0, step: 1 }, { track: 0, step: 2 }, { track: 1, step: 0 }], ...(slot === 0 ? pat0 : {}) }] }) });
const timing = (o) => ({ op: 'timing', scene: 0, pattern: 0, track: 0, ...o });
const reset = (mode) => ({ op: 'reset', scene: 0, pattern: 0, mode });

async function pass(bytes, passes = 1) {
  const r = await read(bytes);
  const seq = createSequencer({ scenes: r.scenes, projectBpm: r.bpm });
  seq.start({ sceneSlot: 0, patternIndex: 0 });
  const out = [];
  for (let i = 0; i < 16 * passes; i += 1) { const t = seq.next(); out.push(t.events.filter((e) => e.trackIndex === 0 || e.trackIndex === 1).map((e) => `${e.trackIndex}${e.offset ? '~' + e.offset.toFixed(2) : ''}`)); }
  return out;
}

test('grid maths: rate ticks, loop length wraps the steps, start offsets them, reset segments', () => {
  assert.equal(resetSegmentTicks(0, 16), Infinity); assert.equal(resetSegmentTicks(1, 16), 16 * 24); assert.equal(resetSegmentTicks(2, 16), 96 * 4); assert.equal(resetSegmentTicks(3, 16), 96 * 8);
  assert.equal(trackIsTimed(T(), 0), false); assert.equal(trackIsTimed(T({ rates: Array(16).fill(0) }), 5), true); assert.equal(trackIsTimed(T({ reset: 2 }), 0), true);
  const t = T({ lengths: [3, ...Array(15).fill(0)] });
  const hits = (local) => timedHits(t, 0, local, 16).map((h) => h.step);
  assert.deepEqual([0, 24, 48, 72, 96].map((l) => hits(l)[0]), [0, 1, 2, 0, 1]); // 3 step loop on the 16th grid
  const half = T({ rates: [0, ...Array(15).fill(2)] }); // 1/32: two hits per 16th, the second half a step later
  assert.deepEqual(timedHits(half, 0, 0, 16).map((h) => [h.step, h.offset]), [[0, 0], [1, 0.5]]);
  const st = T({ starts: [4, ...Array(15).fill(0)], lengths: [2, ...Array(15).fill(0)] });
  assert.deepEqual([0, 24, 48].map((l) => timedHits(st, 0, l, 16)[0].step), [4, 5, 4]);
});

test('reader: sp16appLength / Start / Rate / Reset become pattern.timing; all default = none', async () => {
  const r = await read(await project({ timing: { lengths: [3], starts: [1], rates: [0] }, reset: 4 }));
  assert.equal(r.scenes[0].patterns[0].timing.lengths[0], 3); assert.equal(r.scenes[0].patterns[0].timing.starts[0], 1); assert.equal(r.scenes[0].patterns[0].timing.rates[0], 0); assert.equal(r.scenes[0].patterns[0].timing.reset, 4);
  assert.equal(r.scenes[1].patterns[0].timing, undefined);
});

test('sequencer: untimed pattern plays the plain grid; a 2-step loop on track 0 repeats steps 0,1 while track 1 stays on the pattern', async () => {
  const plain = await pass(await project());
  assert.deepEqual(plain.slice(0, 4), [['0', '1'], ['0'], ['0'], []]);
  const poly = await pass(await project({ timing: { lengths: [2] } }));
  // steps 0 and 1 both hold a track-0 note, so the 2 step loop plays one track-0 hit on every 16th (the plain pattern stops after step 2)
  assert.equal(poly.filter((e) => e.includes('0')).length, 16);
  assert.deepEqual(poly.map((e) => e.includes('1')), plain.map((e) => e.includes('1')));
});

test('sequencer: rate 1/32 gives two hits per step with a half-step offset; track 1 stays on the plain grid', async () => {
  const out = await pass(await project({ timing: { rates: [0] } }));
  assert.ok(out[0].includes('0') && out[0].includes('1'));
  assert.ok(out[0].some((x) => x === '0~0.50') || out[1].some((x) => x === '0~0.50'));
});

test('sequencer: reset every bar restarts the timed grid each bar', async () => {
  const one = [{ track: 0, step: 0 }];
  const a = await pass(await project({ steps: one, timing: { lengths: [3] }, reset: 2 }), 2); // 16 steps per bar, 3 step loop: a 16 step bar ends mid loop
  const b = await pass(await project({ steps: one, timing: { lengths: [3] } }), 2);
  assert.deepEqual(a.slice(16).map(String), a.slice(0, 16).map(String)); // bar 2 equals bar 1 under reset
  assert.notDeepEqual(b.slice(16).map(String), b.slice(0, 16).map(String)); // free running: 16 mod 3 != 0 so bar 2 differs
});

test('timing / reset ops: validation and compact list', () => {
  for (const bad of [timing({ length: 257 }), timing({ start: 256 }), timing({ rate: 6 }), timing({ track: 16, length: 1 }), timing({}), reset(7), reset(-1)]) assert.throws(() => cleanPatternOps([bad]), (e) => e.code === 'BAD_EDIT', JSON.stringify(bad));
  let ops = pushPatternOp([], timing({ length: 3 }));
  ops = pushPatternOp(ops, timing({ rate: 0 }));
  ops = pushPatternOp(ops, timing({ length: 5, track: 1 }));
  assert.equal(ops.length, 2); assert.deepEqual(ops.find((o) => o.track === 0), { op: 'timing', scene: 0, pattern: 0, track: 0, length: 3, rate: 0 });
  ops = pushPatternOp(pushPatternOp(ops, reset(2)), reset(3));
  assert.equal(ops.filter((o) => o.op === 'reset').length, 1);
});

test('timing ops write sp16appLength / Start / Rate strings and sp16appReset, flagged track-timing; defaults remove them; same edit again is a no-op', async () => {
  const src = await project();
  const ops = [timing({ length: 3, start: 1, rate: 0 }), timing({ track: 4, length: 7 }), reset(4)];
  const out = await editProjectPayload(src, ops, io);
  assert.deepEqual(out.unverified, ['track-timing']);
  const node = getNode(await treeOf(out.bytes), 'ProjectData/SceneData0/PatternData0');
  const prop = (n) => node.props.find((p) => p.name === n)?.var;
  assert.equal(prop('sp16appLength').value, '3,0,0,0,7,0,0,0,0,0,0,0,0,0,0,0'); assert.equal(prop('sp16appStart').value.split(',')[0], '1'); assert.equal(prop('sp16appRate').value.split(',')[0], '0');
  assert.equal(prop('sp16appReset').type, 'int'); assert.equal(prop('sp16appReset').value, 4);
  const r = await read(out.bytes);
  assert.equal(r.scenes[0].patterns[0].timing.lengths[4], 7); assert.equal(r.scenes[0].patterns[0].timing.reset, 4);
  assert.equal((await editProjectPayload(out.bytes, ops, io)).changed, false);
  const back = await editProjectPayload(out.bytes, [timing({ length: 0, start: 0, rate: 2 }), timing({ track: 4, length: 0 }), reset(0)], io);
  const n2 = getNode(await treeOf(back.bytes), 'ProjectData/SceneData0/PatternData0');
  for (const k of ['sp16appLength', 'sp16appStart', 'sp16appRate', 'sp16appReset']) assert.equal(n2.props.find((p) => p.name === k), undefined, k);
  assert.equal((await read(back.bytes)).scenes[0].patterns[0].timing, undefined);
});

test('timing op: missing pattern is PATTERN_MISSING; the view layer matches the tree', async () => {
  const src = await project();
  await assert.rejects(editProjectPayload(src, [timing({ pattern: 9, length: 2 })], io), (e) => e.code === 'PATTERN_MISSING');
  const base = (await read(src)).scenes;
  const ops = [timing({ length: 3, rate: 1 }), timing({ track: 2, start: 5 }), reset(3)];
  const view = scenesWithPatternOps(base, base, ops)[0].patterns[0].timing;
  const tree = (await read((await editProjectPayload(src, ops, io)).bytes)).scenes[0].patterns[0].timing;
  assert.deepEqual(view, tree);
  assert.equal(scenesWithPatternOps(base, base, [timing({ length: 2 }), timing({ length: 0 })])[0].patterns[0].timing, undefined);
});

test('timedHits keeps every step inside the real length of a long pattern (up to 256)', () => {
  const t = T({ rates: [2, ...Array(15).fill(2)], lengths: [0, ...Array(15).fill(0)] });
  assert.deepEqual(timedHits(t, 0, 200 * 24, 256).map((h) => h.step), [200]);
  assert.deepEqual(timedHits(t, 0, 255 * 24, 256).map((h) => h.step), [255]);
  const loop = T({ lengths: [130, ...Array(15).fill(0)], starts: [100, ...Array(15).fill(0)] });
  assert.deepEqual(timedHits(loop, 0, 129 * 24, 256).map((h) => h.step), [229]);
});
