// SP-16 follow actions: reader, the follow op (view + tree), and the sequencer playing scene / pattern rules with the arrangement OFF.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readSp16File } from '../sp16-project-reader.js';
import { createSequencer, followTarget } from '../sp16-preview-player.js';
import { fullProject, buildProject, nodeDeflate, nodeInflate } from './fixtures/ember-project-builder.js';
import { cleanPatternOps, pushPatternOp, scenesWithPatternOps, editProjectPayload } from '../sp16-pattern-edit.js';
import { parse, getNode } from '../ember/prj/valuetree.mjs';
import { unwrapContainer } from '../ember/prj/container.mjs';
import { packFollow, ACT } from '../ember/scene/follow.mjs';

const io = { inflate: nodeInflate, deflate: nodeDeflate };
const read = (bytes) => readSp16File(bytes, 'T.prj');
const treeOf = async (bytes) => parse((await unwrapContainer(bytes, { inflate: nodeInflate })).payload);
const rule = (act, o = {}) => ({ act, count: 1, chance: 100, target: 0, bars: false, ...o });
const follow = (o) => ({ op: 'follow', scene: 0, pattern: null, rule: rule(ACT.NEXT), ...o });
/** bank A: every scene has one pattern (16 steps, one hit) + patterns 1; `a(slot)` extends a scene's definition. */
const project = (a = () => ({}), bank = [], o = {}) => fullProject(bank, {
  bankA: (slot) => ({
    name: `A${slot + 1}`, pads: [{ url: '$Ext0/%Smp/Kit/a.wav' }],
    patterns: [{ index: 0, length: 16, steps: [{ track: 0, step: 0 }] }, { index: 1, length: 16, steps: [{ track: 1, step: 0 }] }], ...a(slot),
  }),
  ...o,
});
const bankScene = (slot) => ({ slot, name: `B${slot}`, pads: [{ url: '$Ext0/%Smp/Kit/b.wav' }], patterns: [{ index: 0, length: 16, steps: [{ track: 2, step: 0 }] }] });
/** Plays `passes` passes of `len` steps; returns the [scene, pattern] of each pass and every tick's followed flag at its first step. */
async function run(bytes, { passes, start = [0, 0], len = 16, req } = {}) {
  const r = await read(bytes);
  const seq = createSequencer({ scenes: r.scenes, projectBpm: r.bpm });
  seq.start({ sceneSlot: start[0], patternIndex: start[1] });
  if (req) seq.requestScene(...req);
  const seen = [];
  let stopped = false;
  for (let p = 0; p < passes && !stopped; p += 1) {
    for (let i = 0; i < len; i += 1) {
      const t = seq.next();
      if (!t) { stopped = true; break; }
      if (i === 0) seen.push({ at: [t.sceneSlot, t.patternIndex], followed: !!t.followed });
      if (t.last) stopped = true;
    }
  }
  return { seen, stopped, state: seq.getState() };
}
const at = (res) => res.seen.map((s) => s.at.join(':'));

// ── reader ──────────────────────────────────────────────────────────────────

test('reader: sp16xFollow on a scene and on a pattern unpack to rules; no property = no rule; an act past 8 is OFF', async () => {
  const src = await project((slot) => (slot === 0 ? { follow: rule(ACT.GOTO, { count: 3, chance: 40, target: 17, bars: true }), patterns: [{ index: 0, length: 16, steps: [], follow: rule(ACT.PREV, { count: 2 }) }] } : {}));
  const r = await read(src);
  assert.deepEqual(r.scenes[0].follow, { act: 7, bars: true, count: 3, chance: 40, target: 17 });
  assert.deepEqual(r.scenes[0].patterns[0].follow, { act: 2, bars: false, count: 2, chance: 100, target: 0 });
  assert.equal(r.scenes[1].follow, undefined); assert.equal(r.scenes[1].patterns[0].follow, undefined);
});

// ── sequencer ───────────────────────────────────────────────────────────────

test('scene NEXT every 2 plays: two passes, then the next scene with the same pattern number; the first tick there is `followed`', async () => {
  const res = await run(await project((slot) => (slot === 0 ? { follow: rule(ACT.NEXT, { count: 2 }) } : {})), { passes: 4, start: [0, 1] });
  assert.deepEqual(at(res), ['0:1', '0:1', '1:1', '1:1']);
  assert.deepEqual(res.seen.map((s) => s.followed), [false, false, true, false]);
});

test('scene PREV wraps inside the bank, FIRST / LAST go to the ends of the bank (bank B stays in bank B)', async () => {
  const bank = [bankScene(16), bankScene(17), bankScene(18)];
  assert.deepEqual(at(await run(await project((s) => (s === 0 ? { follow: rule(ACT.PREV) } : {}), bank), { passes: 2 })), ['0:0', '15:0']);
  assert.deepEqual(at(await run(await project((s) => (s === 5 ? { follow: rule(ACT.LAST) } : {}), bank), { passes: 2, start: [5, 0] })), ['5:0', '15:0']);
  assert.deepEqual(at(await run(await project((s) => (s === 5 ? { follow: rule(ACT.FIRST) } : {}), bank), { passes: 2, start: [5, 0] })), ['5:0', '0:0']);
  const inB = await project(() => ({}), bank.map((b, i) => (i === 2 ? { ...b, follow: rule(ACT.NEXT) } : i === 1 ? { ...b, follow: rule(ACT.LAST) } : b)));
  assert.deepEqual(at(await run(inB, { passes: 3, start: [18, 0] })), ['18:0', '16:0', '16:0']); // NEXT from the last scene of bank B wraps to its first, never into bank A
  assert.deepEqual(at(await run(inB, { passes: 2, start: [17, 0] })), ['17:0', '18:0']);
});

test('scene GOTO reaches any bank; a target that does not exist keeps playing', async () => {
  const bank = [bankScene(16), bankScene(17)];
  assert.deepEqual(at(await run(await project((s) => (s === 0 ? { follow: rule(ACT.GOTO, { target: 17 }) } : {}), bank), { passes: 3 })), ['0:0', '17:0', '17:0']);
  assert.deepEqual(at(await run(await project((s) => (s === 0 ? { follow: rule(ACT.GOTO, { target: 40 }) } : {}), bank), { passes: 3 })), ['0:0', '0:0', '0:0']);
});

test('scene RANDOM / OTHER stay in the bank; OTHER never repeats the scene; same seed = same walk', async () => {
  const src = await project((s) => (s < 16 ? { follow: rule(ACT.OTHER) } : {}), [bankScene(16)]);
  const a = at(await run(src, { passes: 12 })); const b = at(await run(src, { passes: 12 }));
  assert.deepEqual(a, b);
  assert.ok(a.every((x, i) => i === 0 || x !== a[i - 1]), a.join(' '));
  assert.ok(a.every((x) => Number(x.split(':')[0]) < 16));
});

test('scene STOP ends the transport at the pass end (last tick, then null)', async () => {
  const res = await run(await project((s) => (s === 0 ? { follow: rule(ACT.STOP, { count: 2 }) } : {})), { passes: 5 });
  assert.equal(res.stopped, true); assert.equal(res.seen.length, 2); assert.equal(res.state.running, false);
});

test('chance: a failed roll plays COUNT more passes before it rolls again; chance 100 never fails', async () => {
  const half = await run(await project((s) => (s < 16 ? { follow: rule(ACT.NEXT, { count: 2, chance: 30 }) } : {})), { passes: 120 });
  const runs = []; // passes spent in each scene
  for (const s of half.seen) { if (runs.length && runs[runs.length - 1].k === s.at[0]) runs[runs.length - 1].n += 1; else runs.push({ k: s.at[0], n: 1 }); }
  assert.ok(runs.slice(0, -1).every((r) => r.n % 2 === 0), JSON.stringify(runs));
  assert.ok(runs.slice(0, -1).some((r) => r.n > 2), 'a failed roll must have kept some scene longer than COUNT');
  const sure = await run(await project((s) => (s < 16 ? { follow: rule(ACT.NEXT, { count: 1, chance: 100 }) } : {})), { passes: 6 });
  assert.deepEqual(at(sure), ['0:0', '1:0', '2:0', '3:0', '4:0', '5:0']);
});

test('BARS counting: a 2-bar pattern with a rule of 4 bars fires after 2 passes, a 1-bar pattern after 4', async () => {
  const two = await run(await project((s) => (s === 0 ? { follow: rule(ACT.NEXT, { count: 4, bars: true }), patterns: [{ index: 0, length: 32, steps: [{ track: 0, step: 0 }] }] } : {})), { passes: 3, len: 32 });
  assert.deepEqual(at(two), ['0:0', '0:0', '1:0']);
  const one = await run(await project((s) => (s === 0 ? { follow: rule(ACT.NEXT, { count: 4, bars: true }) } : {})), { passes: 5 });
  assert.deepEqual(at(one), ['0:0', '0:0', '0:0', '0:0', '1:0']);
});

test('pattern rules: NEXT walks the patterns that have steps and wraps; GOTO picks a pattern; the scene rule wins when it moves', async () => {
  const pats = (follow0) => [{ index: 0, length: 16, steps: [{ track: 0, step: 0 }], follow: follow0 }, { index: 1, length: 16, steps: [{ track: 1, step: 0 }], follow: rule(ACT.NEXT) }, { index: 2, length: 16, steps: [] }];
  const res = await run(await project((s) => (s === 0 ? { patterns: pats(rule(ACT.NEXT)) } : {})), { passes: 5 });
  assert.deepEqual(at(res), ['0:0', '0:1', '0:0', '0:1', '0:0']); // pattern 2 is empty: skipped
  assert.equal(res.seen[1].followed, true);
  const jump = await run(await project((s) => (s === 0 ? { patterns: pats(rule(ACT.GOTO, { target: 2 })) } : {})), { passes: 2 });
  assert.deepEqual(at(jump), ['0:0', '0:2']);
  const both = await run(await project((s) => (s === 0 ? { follow: rule(ACT.NEXT), patterns: pats(rule(ACT.NEXT)) } : {})), { passes: 2 });
  assert.deepEqual(at(both), ['0:0', '1:0']); // the scene moved: the pattern rule did not also fire
});

test('a scene rule that cannot move (one scene with steps) falls through to the pattern rule', async () => {
  const src = await buildProject({ scenes: [{ slot: 0, name: 'S', pads: [], follow: rule(ACT.NEXT), patterns: [{ index: 0, length: 16, steps: [{ track: 0, step: 0 }], follow: rule(ACT.GOTO, { target: 1 }) }, { index: 1, length: 16, steps: [{ track: 1, step: 0 }] }] }] });
  assert.deepEqual(at(await run(src, { passes: 2 })), ['0:0', '0:1']);
});

test('a queued scene / pattern wins over a follow action; an active arrangement ignores follow', async () => {
  const src = await project((s) => (s === 0 ? { follow: rule(ACT.NEXT) } : {}));
  assert.deepEqual(at(await run(src, { passes: 3, req: [4, 0] })), ['0:0', '4:0', '4:0']);
  const r = await read(src);
  const seq = createSequencer({ scenes: r.scenes, projectBpm: r.bpm, arrangement: { rows: [{ scene: 0, pattern: 0, repeats: 3, bpm: 0 }] } });
  seq.start({ arr: true });
  const slots = []; for (let i = 0; i < 48; i += 1) { const t = seq.next(); if (t) slots.push(t.sceneSlot); }
  assert.ok(slots.every((x) => x === 0)); assert.equal(slots.length, 48);
});

test('followTarget: bank-wrapped walk over present items with steps, GOTO any, nothing to go to = null', () => {
  const present = (i) => [0, 1, 3, 20, 21].includes(i); const steps = (i) => i !== 3;
  const rng = () => 0;
  assert.equal(followTarget({ act: ACT.NEXT }, 1, present, steps, rng), 0); // 3 has no steps: skipped, wraps
  assert.equal(followTarget({ act: ACT.PREV }, 0, present, steps, rng), 1);
  assert.equal(followTarget({ act: ACT.NEXT }, 20, present, steps, rng), 21);
  assert.equal(followTarget({ act: ACT.GOTO, target: 21 }, 0, present, steps, rng), 21);
  assert.equal(followTarget({ act: ACT.GOTO, target: 9 }, 0, present, steps, rng), null);
  assert.equal(followTarget({ act: ACT.NEXT }, 5, (i) => i === 5, () => true, rng), null);
});

// ── ops ─────────────────────────────────────────────────────────────────────

test('follow op: validation and a compact list (a later rule for the same target replaces the earlier one)', () => {
  for (const bad of [follow({ rule: rule(9) }), follow({ rule: { act: 1, count: 0 } }), follow({ rule: { act: 1, chance: 101 } }), follow({ rule: { act: 7, target: 64 } }), follow({ rule: null }), follow({ scene: 64 }), follow({ pattern: 64 })]) {
    assert.throws(() => cleanPatternOps([bad]), (e) => e.code === 'BAD_EDIT', JSON.stringify(bad));
  }
  assert.equal(cleanPatternOps([follow({ pattern: 1, rule: { act: 1, bars: true } })])[0].rule.bars, false); // pattern rules have no BARS
  let ops = pushPatternOp([], follow());
  ops = pushPatternOp(ops, follow({ rule: rule(ACT.PREV) }));
  ops = pushPatternOp(ops, follow({ pattern: 2 }));
  assert.equal(ops.length, 2); assert.equal(ops[0].rule.act, ACT.PREV);
});

test('follow op writes sp16xFollow (int) on the scene / pattern node, reads back, flagged follow; OFF removes it; the same rule again changes nothing', async () => {
  const src = await project();
  const ops = [follow({ rule: rule(ACT.GOTO, { count: 3, chance: 70, target: 5 }) }), follow({ pattern: 1, rule: rule(ACT.RANDOM, { count: 2 }) })];
  const out = await editProjectPayload(src, ops, io);
  assert.deepEqual(out.unverified, ['follow']);
  const tree = await treeOf(out.bytes);
  const sceneProp = getNode(tree, 'ProjectData/SceneData0').props.find((p) => p.name === 'sp16xFollow').var;
  assert.equal(sceneProp.type, 'int'); assert.equal(sceneProp.value, packFollow(rule(ACT.GOTO, { count: 3, chance: 70, target: 5 })));
  const r = await read(out.bytes);
  assert.deepEqual(r.scenes[0].follow, { act: 7, bars: false, count: 3, chance: 70, target: 5 });
  assert.equal(r.scenes[0].patterns[1].follow.act, 5);
  const again = await editProjectPayload(out.bytes, ops, io);
  assert.equal(again.changed, false); assert.deepEqual([...again.bytes], [...out.bytes]);
  const off = await editProjectPayload(out.bytes, [follow({ rule: rule(ACT.OFF) }), follow({ pattern: 1, rule: rule(ACT.OFF) })], io);
  const r2 = await read(off.bytes);
  assert.equal(r2.scenes[0].follow, undefined); assert.equal(r2.scenes[0].patterns[1].follow, undefined);
  assert.equal(getNode(await treeOf(off.bytes), 'ProjectData/SceneData0').props.find((p) => p.name === 'sp16xFollow'), undefined);
  assert.equal((await editProjectPayload(src, [follow({ rule: rule(ACT.OFF) })], io)).changed, false); // nothing to remove
});

test('follow op: a missing scene / pattern is SCENE_MISSING / PATTERN_MISSING; other scenes and patterns stay byte-equal in meaning', async () => {
  const src = await buildProject({ scenes: [{ slot: 0, name: 'S', pads: [], patterns: [{ index: 0, length: 16, steps: [] }] }] });
  await assert.rejects(editProjectPayload(src, [follow({ scene: 3 })], io), (e) => e.code === 'SCENE_MISSING');
  await assert.rejects(editProjectPayload(src, [follow({ pattern: 5 })], io), (e) => e.code === 'PATTERN_MISSING');
});

test('follow op in a bank scene / a new scene: flagged banks + follow; a copy keeps the source rule, an empty scene starts without one', async () => {
  const src = await project((s) => (s === 2 ? { follow: rule(ACT.NEXT, { count: 2 }) } : {}), [bankScene(16)]);
  const inBank = await editProjectPayload(src, [follow({ scene: 16, rule: rule(ACT.FIRST) })], io);
  assert.deepEqual(inBank.unverified, ['banks', 'follow']);
  const out = await editProjectPayload(src, [{ op: 'scene-add', scene: 17, from: 2, empty: false }, { op: 'scene-add', scene: 18, from: 2, empty: true }], io);
  const r = await read(out.bytes);
  assert.equal(r.scenes[17].follow.count, 2); assert.equal(r.scenes[18].follow, undefined);
  assert.deepEqual(out.unverified, ['banks']); // a clone is a bank write; the rule rode along unedited
});

test('follow op: the view layer matches the tree', async () => {
  const src = await project((s) => (s === 4 ? { follow: rule(ACT.NEXT) } : {}));
  const base = (await read(src)).scenes;
  const ops = [follow({ rule: rule(ACT.LAST, { count: 5 }) }), follow({ scene: 4, rule: rule(ACT.OFF) }), follow({ scene: 2, pattern: 1, rule: rule(ACT.PREV) })];
  const view = scenesWithPatternOps(base, base, ops);
  const tree = (await read((await editProjectPayload(src, ops, io)).bytes)).scenes;
  for (const i of [0, 2, 4]) { assert.deepEqual(view[i].follow, tree[i].follow); assert.deepEqual(view[i].patterns.map((p) => p.follow), tree[i].patterns.map((p) => p.follow)); }
  assert.equal(view[4].follow, undefined); assert.equal(base[4].follow.act, 1);
  assert.equal(scenesWithPatternOps(view, base, [])[0].follow, undefined); // dropping the ops restores the file's own rule
});
