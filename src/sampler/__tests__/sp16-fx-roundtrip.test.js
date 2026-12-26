// SP-16 FX save round trip: every insert type (FX1 and FX3), every bus type (SEND and MASTER, bank and Sp16BusFx child), every parameter
// (positional, enum, bool) and the project master settings go through the edit op list and the save path (editProjectPayload), read back equal
// with the reader, equal the view layer the player hears, and leave every other scene byte-identical. Synthetic projects only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readSp16File } from '../sp16-project-reader.js';
import { buildProject, nodeDeflate, nodeInflate } from './fixtures/ember-project-builder.js';
import { editProjectPayload, cleanPatternOps } from '../sp16-pattern-edit.js';
import { fxWithOps, pushFxOp, cleanFxOp } from '../sp16-fx-edit.js';
import { INSERT_TYPES, BUS_TYPES, paramList, PROJECT_FX, sendReturnGain } from '../sp16-fx.js';
import { projectStepOp, projectText } from '../sp16-fx-project.js';
import { parse, getNode, serialize } from '../ember/prj/valuetree.mjs';
import { unwrapContainer } from '../ember/prj/container.mjs';

const io = { inflate: nodeInflate, deflate: nodeDeflate };
const read = (bytes) => readSp16File(bytes, 'T.prj');
const treeOf = async (bytes) => parse((await unwrapContainer(bytes, { inflate: nodeInflate })).payload);
const sceneBytes = (root, slot) => Buffer.from(serialize(getNode(root, `ProjectData/SceneData${slot}`)));
const project = () => buildProject({
  scenes: [
    { slot: 0, name: 'A', assignMode: 'Master', effectMode: 'EffectModeSend', pads: [{ url: '$Ext0/%Smp/a.wav', fxSlots: [{ type: 'Off' }, { type: 'Off' }] }, { url: '$Ext0/%Smp/b.wav' }] },
    { slot: 1, name: 'B', pads: [{ url: '$Ext0/%Smp/c.wav', fxSlots: [{ type: 'Chorus', x: [0.3, 1, 0, 0.5, 0, 0.4] }, { type: 'Off' }] }] },
  ],
});

/** A value per parameter that is not its default (a third of the range from min, or the next enum, or the flipped bool). */
function editsFor(spec, slotDefaults = {}) {
  return paramList(spec).map((p) => {
    if (p.kind === 'bool') return { p, value: !p.def };
    if (p.kind === 'enum') return { p, value: p.values[(Math.max(0, p.values.indexOf(slotDefaults[p.key] ?? p.def)) + 1) % p.values.length] };
    let v = p.min + Math.round((p.max - p.min) / 3);
    if (v === p.def) v = p.max;
    return { p, value: v };
  });
}
const valueOf = (slot, p) => (p.kind === 'bool' ? slot.sync : p.kind === 'enum' ? (p.key === 'bType1' ? slot.t1 : slot.t2) : slot.values[p.index]);

async function roundTrip(where, spec) {
  const src = await project();
  const before = await read(src);
  let ops = [];
  ops = pushFxOp(ops, cleanFxOp({ op: 'fx-type', ...where, type: spec.id }));
  const edits = editsFor(spec, { bType1: spec.id === 'FxType_Ducker' ? `SourceTrack${(where.track ?? 0) + 1}` : undefined });
  for (const { p, value } of edits) ops = pushFxOp(ops, cleanFxOp({ op: 'fx-param', ...where, type: spec.id, param: p.key, value }));
  cleanPatternOps(ops); // the client list is valid for the save route
  const out = await editProjectPayload(src, ops, io);
  assert.equal(out.changed, true, spec.id);
  const after = await read(out.bytes);
  const slotOf = (fx) => (where.bus ? fx[where.bus] : fx.tracks[where.track].slots[where.slot]);
  const saved = slotOf(after.scenes[0].fx);
  const heard = slotOf(fxWithOps(before.scenes[0].fx, ops, 0));
  assert.equal(saved.type, spec.id, `${spec.id} type`);
  for (const { p, value } of edits) {
    assert.deepEqual(valueOf(saved, p), value, `${spec.id} ${p.key} saved`);
    assert.deepEqual(valueOf(heard, p), value, `${spec.id} ${p.key} view`);
  }
  assert.deepEqual(saved.x, heard.x, `${spec.id} stored doubles: view == file`);
  const a = await treeOf(src); const b = await treeOf(out.bytes);
  assert.deepEqual(sceneBytes(b, 1), sceneBytes(a, 1), 'the other scene is byte-identical');
  return { saved, root: b };
}

test('round trip: every insert type on FX1 and FX3, every parameter, saved = read back = what the player hears', async () => {
  for (const spec of INSERT_TYPES) {
    await roundTrip({ scene: 0, track: 0, slot: 0 }, spec);
    await roundTrip({ scene: 0, track: 1, slot: 2 }, spec);
  }
});

test('round trip: every bus type on SEND and MASTER (bank types on the node, page 2 types in the Sp16BusFx child), every parameter', async () => {
  for (const spec of BUS_TYPES) {
    for (const bus of ['send', 'master']) {
      const { saved, root } = await roundTrip({ scene: 0, bus }, spec);
      const node = getNode(root, `ProjectData/SceneData0/${bus === 'send' ? 'SendFx' : 'MasterFx'}`);
      const child = node.children.find((c) => c.type === 'Sp16BusFx');
      assert.equal(!!child, saved.child, `${spec.id} ${bus}: child node iff page 2 type`);
      if (spec.names) assert.deepEqual(node.props.find((p) => p.name === 'params').var.value.map((pair) => pair.value[0].value), spec.names, 'bus pair names');
    }
  }
});

test('round trip: project master settings (send RETURN, MASTER volume, SOFT LIMIT) save into ProjectData, keep the leaf type, read back, play', async () => {
  const src = await project();
  const fx0 = (await read(src)).scenes[0].fx;
  assert.equal(projectText(fx0, 'sendTrackVolume'), '100', 'missing leaf shows the default');
  let ops = [];
  ops = pushFxOp(ops, cleanFxOp(projectStepOp(fx0, 'sendTrackVolume', -1)));
  ops = pushFxOp(ops, cleanFxOp({ op: 'fx-project', key: 'masterVolume', value: 90 }));
  ops = pushFxOp(ops, cleanFxOp(projectStepOp(fx0, 'bSoftLimitter', 1)));
  ops = pushFxOp(ops, cleanFxOp({ op: 'fx-project', key: 'masterVolume', value: 300 })); // clamped, replaces the earlier one
  assert.equal(ops.filter((o) => o.op === 'fx-project').length, 3);
  const view = fxWithOps(fx0, ops, 0);
  assert.deepEqual(view.project, { ...fx0.project, sendTrackVolume: 92, masterVolume: 127, bSoftLimitter: true });
  const out = await editProjectPayload(src, ops, io);
  const root = await treeOf(out.bytes);
  const leaf = (n) => getNode(root, 'ProjectData').props.find((p) => p.name === n).var;
  assert.deepEqual([leaf('sendTrackVolume'), leaf('masterVolume'), leaf('bSoftLimitter')].map((v) => [v.type, v.value]), [['int', 92], ['int', 127], ['bool', true]]);
  const back = (await read(out.bytes)).scenes[1].fx.project;
  assert.equal(back.sendTrackVolume, 92); assert.equal(back.bSoftLimitter, true);
  const a = await treeOf(src);
  for (const s of [0, 1]) assert.deepEqual(sceneBytes(root, s), sceneBytes(a, s), 'scenes untouched by a project setting');
  const same = await editProjectPayload(out.bytes, [{ op: 'fx-project', key: 'masterVolume', value: 127 }], io);
  assert.equal(same.changed, false, 'a no-change project op keeps the bytes');
  assert.throws(() => cleanFxOp({ op: 'fx-project', key: 'projectBpm', value: 1 }), /unknown project setting/);
  assert.equal(PROJECT_FX.length, 3);
  assert.equal(sendReturnGain(0), 1, 'return 0 = not set (unity): live sets hold 0 with sends in use');
  assert.equal(sendReturnGain(50), 0.5);
});

test('play: send RETURN stage only off unity, SOFT LIMIT unit only when on, both in the bus signature', async () => {
  const { fxMockCtx } = await import('./fixtures/fx-graph-dump.mjs');
  const { sendReturnStage, softLimitUnit, busSignature } = await import('../sp16-fx-play.js');
  const ctx = fxMockCtx();
  assert.equal(sendReturnStage(ctx, { sendTrackVolume: 100 }), null);
  assert.equal(sendReturnStage(ctx, { sendTrackVolume: 0 }), null);
  assert.equal(sendReturnStage(ctx, { sendTrackVolume: 53 }).gain.value, 0.53);
  assert.equal(softLimitUnit(ctx, { bSoftLimitter: false }), null);
  const u = softLimitUnit(ctx, { bSoftLimitter: true });
  assert.equal(u.input.kind, 'limiter'); assert.equal(u.output.kind, 'shaper');
  const base = { tracks: [], send: { type: 'Off', values: [] }, master: { type: 'Off', values: [] }, effectMode: 'EffectModeSend' };
  assert.notEqual(busSignature({ ...base, project: { bSoftLimitter: true } }), busSignature({ ...base, project: { bSoftLimitter: false } }));
  assert.notEqual(busSignature({ ...base, project: { sendTrackVolume: 50 } }), busSignature({ ...base, project: { sendTrackVolume: 100 } }));
});

test('locks: unit-style unlocked lane words (id bytes 5..10, value NO_LOCK) are not FX locks; a real value is', async () => {
  const { trackHasFxLocks } = await import('../sp16-fx-edit.js');
  const { STEP_BYTES, emptyStepWords, packParam, NO_LOCK } = await import('../ember/pattern/step-word.mjs');
  const { makeNode, V } = await import('../ember/prj/valuetree.mjs');
  const steps = (lane) => {
    const raw = new Uint8Array(16 * 64 * STEP_BYTES);
    const dv = new DataView(raw.buffer);
    for (let s = 0; s < 16 * 64; s += 1) {
      const w = emptyStepWords();
      for (let i = 26; i <= 37; i += 1) w[i] = packParam(5 + ((i - 26) % 6), NO_LOCK, 0); // what every unlocked step of real files holds
      if (s === 3 && lane !== null) w[lane] = packParam(5, 40, 0);
      w.forEach((x, k) => dv.setInt32(s * STEP_BYTES + k * 4, x, true));
    }
    return makeNode('PatternData0', { Steps: V.binary(nodeDeflate(raw)) });
  };
  const scene = (lane) => makeNode('SceneData0', {}, [steps(lane)]);
  assert.equal(await trackHasFxLocks(scene(null), 0, nodeInflate), false);
  assert.equal(await trackHasFxLocks(scene(28), 0, nodeInflate), true);
  assert.equal(await trackHasFxLocks(scene(28), 1, nodeInflate), false, 'the lock is on track 1 only');
});
