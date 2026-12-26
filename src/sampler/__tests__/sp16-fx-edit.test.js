// SP-16 FX: the type table, reader, ops (clean / push / view / tree), byte identity, range clamps. Synthetic projects only;
// the private-fixture check runs only with SP16_PRIVATE_FIXTURE=<dir>.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { readSp16File } from '../sp16-project-reader.js';
import { buildProject, fullProject, fxNode, nodeDeflate, nodeInflate } from './fixtures/ember-project-builder.js';
import { cleanPatternOps, pushPatternOp, scenesWithPatternOps, editProjectPayload } from '../sp16-pattern-edit.js';
import {
  INSERT_TYPES, BUS_TYPES, fxSpec, paramList, encodeValue, decodeValue, defaultSlot, outList, stepOut, outText, busModeOf, typeList,
} from '../sp16-fx.js';
import {
  parse, getNode, setVar, serialize, V,
} from '../ember/prj/valuetree.mjs';
import { wrapContainer } from '../ember/prj/container.mjs';
import { STEP_BYTES } from '../ember/pattern/step-word.mjs';
import { savePatternEditsToVirtual } from '../sp16-virtual-client.js';
import { unwrapContainer } from '../ember/prj/container.mjs';
import { savedEditText } from '../sp16-virtual-client.js';

const io = { inflate: nodeInflate, deflate: nodeDeflate };
const read = (bytes) => readSp16File(bytes, 'T.prj');
const treeOf = async (bytes) => parse((await unwrapContainer(bytes, { inflate: nodeInflate })).payload);
const leaf = (root, p, name) => getNode(root, p).props.find((x) => x.name === name)?.var;
const T0 = 'ProjectData/SceneData0/TrackData0';

const phaser = { type: 'FxType_Phaser', x: [0.2, 1, 0.5, 0.9, 0.1, 0], t1: 'FilterTypeOff' };
const project = (o = {}) => buildProject({
  scenes: [
    {
      slot: 0, name: 'A', assignMode: 'Master', effectMode: 'EffectModeSend', outs: ['AssignToNull', 'AssignTo34', ...Array(14).fill('AssignToNull')],
      pads: [{ url: '$Ext0/%Smp/a.wav', fxSlots: [phaser, { type: 'Off' }], send: 20 }, { url: '$Ext0/%Smp/b.wav', fxSlots: [{ type: 'Off' }, { type: 'Off' }] }, { trackMode: 'Midi' }],
      sendFx: { type: 'Delay', names: ['DelayTime', 'DelayFeedback', 'DelayHiCut', 'DelayLoCut', 'DelaySpread', 'DelayMixRatio'], x: [0.1, 0.7, 1, 0, 0, 0.5] },
      masterFx: { type: 'Off' },
    },
    { slot: 1, name: 'B', pads: [{ url: '$Ext0/%Smp/c.wav' }] },
  ],
  ...o,
});
const fx = (type, o = {}) => ({ op: 'fx-type', scene: 0, track: 0, slot: 0, type, ...o });

// ── the table ───────────────────────────────────────────────────────────────

test('table: the stock ten, the EMBER ten, the bus bank; every param has a spec range and a default inside it', () => {
  assert.equal(INSERT_TYPES.filter((t) => !t.ember).length, 10);
  assert.equal(INSERT_TYPES.filter((t) => t.ember).length, 10);
  assert.deepEqual(BUS_TYPES.slice(0, 2).map((t) => t.id), ['Delay', 'Reverb']);
  for (const t of [...INSERT_TYPES, ...BUS_TYPES]) {
    assert.ok(t.pos.length >= 6 && t.pos.length <= 12, t.id);
    for (const p of paramList(t).filter((x) => x.kind === 'pos')) {
      assert.ok(p.min < p.max && p.def >= p.min && p.def <= p.max, `${t.id} ${p.name}`);
      for (const v of [p.min, p.def, p.max]) assert.equal(decodeValue(p, encodeValue(p, v)), v, `${t.id} ${p.name} ${v}`); // stored double round-trips
    }
  }
  assert.equal(fxSpec('FxType_Phaser').pos[0].max, 1000);
  assert.equal(fxSpec('Reverb', 'bus').names[0], 'ReverbPreDelay'); // bus Reverb, not the insert plate
  assert.equal(fxSpec('Reverb', 'insert').ember, true);
  assert.equal(fxSpec('Sp16ParamEq').pos.filter(Boolean).length, 12);
  assert.ok(typeList('bus').includes('Sp16Limiter')); assert.equal(typeList('bus')[0], 'Off');
  assert.equal(fxSpec('Nope'), null);
});

test('table: defaults a fresh pick writes (Ducker listens to its own track, TapeEcho syncs, LoFi filter off)', () => {
  assert.equal(defaultSlot(fxSpec('FxType_Ducker'), 4).t1, 'SourceTrack5');
  assert.equal(defaultSlot(fxSpec('TapeEcho')).sync, true);
  assert.equal(defaultSlot(fxSpec('FxType_LoFi')).t1, 'FilterTypeOff');
  assert.equal(defaultSlot(fxSpec('FxType_Phaser')).x[3], 1); // FREQUENCY 256 of 0..256
});

test('routing lists: M+6ch has Null and no 1/2, 8ch has 1-2 and no Null; stepOut wraps', () => {
  assert.ok(outList('Master').includes('AssignToNull') && !outList('Master').includes('AssignTo12'));
  assert.ok(outList('4Assign').includes('AssignTo12') && !outList('4Assign').includes('AssignToNull'));
  assert.equal(stepOut('Master', 'AssignTo8', 1), 'AssignToNull');
  assert.equal(stepOut('Master', 'AssignTo12', 1), 'AssignToNull');
  assert.equal(outText('AssignTo34'), '3-4'); assert.equal(outText('AssignTo5'), '5'); assert.equal(outText('AssignToNull'), 'MAIN');
});

// ── reader ──────────────────────────────────────────────────────────────────

test('reader: scene.fx holds slots (type, values), sends, outs, bus slots, modes', async () => {
  const r = await read(await project());
  const f = r.scenes[0].fx;
  assert.equal(f.assignMode, 'Master'); assert.equal(f.effectMode, 'EffectModeSend'); assert.equal(busModeOf(f), 'SEND');
  const s = f.tracks[0].slots;
  assert.equal(s[0].type, 'FxType_Phaser');
  assert.deepEqual(s[0].values.slice(0, 6), [201, 100, 90, 230, 10, 0]);
  assert.equal(s[1].type, 'Off'); assert.equal(s[2].exists, false); assert.equal(s[2].type, 'Off');
  assert.equal(f.tracks[0].sendAmount, 20); assert.equal(f.tracks[1].out, 'AssignTo34');
  assert.equal(f.send.type, 'Delay'); assert.equal(f.send.values[0], 10 + Math.round(0.1 * 3990)); assert.equal(f.master.type, 'Off');
  assert.equal(f.tracks[2].trackMode, 'Midi');
  assert.equal((await read(await project({ busBoth: true }))).scenes[0].fx.busBoth, true);
});

// ── ops: validation ─────────────────────────────────────────────────────────

test('clean: unknown type / param, bad address, and values clamp to the spec range', () => {
  for (const bad of [fx('Nope'), fx('Off', { slot: 3 }), fx('Off', { track: 16 }), fx('Off', { scene: 64 }), { op: 'fx-type', scene: 0, bus: 'x', type: 'Off' },
    { op: 'fx-param', scene: 0, track: 0, slot: 0, type: 'FxType_Phaser', param: 'p9', value: 1 }, { op: 'fx-param', scene: 0, track: 0, slot: 0, type: 'FxType_Phaser', param: 'bType1', value: 'x' },
    { op: 'fx-param', scene: 0, track: 0, slot: 0, type: 'FxType_2BandEQ', param: 'bType1', value: 'FilterTypeNope' }, { op: 'fx-param', scene: 0, track: 0, slot: 0, type: 'FxType_Phaser', param: 'bSync', value: 1 },
    { op: 'fx-out', scene: 0, track: 0, out: 'AssignTo9' }, { op: 'fx-bus-mode', scene: 0, mode: 'BOTH' }, { op: 'fx-bus-both', on: 1 }, { op: 'fx-bypass', scene: 0, track: 0, slot: 0, on: 'y' }]) {
    assert.throws(() => cleanPatternOps([bad]), (e) => e.code === 'BAD_EDIT', JSON.stringify(bad));
  }
  const p = (value) => cleanPatternOps([{ op: 'fx-param', scene: 0, track: 0, slot: 0, type: 'FxType_Phaser', param: 'p0', value, junk: 1 }])[0];
  assert.equal(p(5000).value, 1000); assert.equal(p(-4).value, 1); assert.equal(p(12.6).value, 13); assert.equal('junk' in p(1), false);
  assert.throws(() => p(NaN), (e) => e.code === 'BAD_EDIT');
  assert.equal(cleanPatternOps([{ op: 'fx-send', scene: 0, track: 0, amount: 999 }])[0].amount, 127);
  assert.equal(cleanPatternOps([{ op: 'fx-param', scene: 0, bus: 'send', type: 'Delay', param: 'p0', value: 99999 }])[0].value, 4000);
});

test('push: type replaces the slot ops, params / bypass / send / out / mode replace their own', () => {
  const prm = (v, param = 'p0') => ({ op: 'fx-param', scene: 0, track: 0, slot: 0, type: 'FxType_Phaser', param, value: v });
  let ops = [];
  for (const o of [fx('FxType_Phaser'), prm(5), prm(6), prm(7, 'p1'), { op: 'fx-bypass', scene: 0, track: 0, slot: 0, on: true }, { op: 'fx-bypass', scene: 0, track: 0, slot: 0, on: false }]) ops = pushPatternOp(ops, o);
  assert.deepEqual(ops.map((o) => o.op + (o.param || '')), ['fx-type', 'fx-paramp0', 'fx-paramp1', 'fx-bypass']);
  ops = pushPatternOp(ops, fx('Chorus'));
  assert.deepEqual(ops.map((o) => o.op), ['fx-bypass', 'fx-type']);
  for (const a of [10, 20]) ops = pushPatternOp(ops, { op: 'fx-send', scene: 0, track: 1, amount: a });
  for (const m of ['MASTER', 'SEND']) ops = pushPatternOp(ops, { op: 'fx-bus-mode', scene: 0, mode: m });
  for (const on of [true, false]) ops = pushPatternOp(ops, { op: 'fx-bus-both', on });
  assert.equal(ops.filter((o) => o.op === 'fx-send').length, 1); assert.equal(ops.filter((o) => o.op === 'fx-bus-mode').length, 1); assert.equal(ops.filter((o) => o.op === 'fx-bus-both').length, 1);
});

// ── ops: view ───────────────────────────────────────────────────────────────

test('view: every op shows on scene.fx; an unedited scene keeps its object; params clamp', async () => {
  const r = await read(await project());
  const ops = [fx('FxType_2BandEQ'), { op: 'fx-param', scene: 0, track: 0, slot: 0, type: 'FxType_2BandEQ', param: 'p1', value: 99 }, { op: 'fx-param', scene: 0, track: 0, slot: 0, type: 'FxType_2BandEQ', param: 'bType1', value: 'FilterTypePeaking' },
    { op: 'fx-bypass', scene: 0, track: 0, slot: 1, on: true }, fx('Sp16ChannelEq', { slot: 2 }), { op: 'fx-send', scene: 0, track: 1, amount: 64 }, { op: 'fx-out', scene: 0, track: 1, out: 'AssignTo56' },
    { op: 'fx-bus-mode', scene: 0, mode: 'MASTER' }, { op: 'fx-bus-both', on: true }, fx('Reverb', { scene: 0, track: undefined, slot: undefined, bus: 'send' })].map((o) => cleanPatternOps([JSON.parse(JSON.stringify(o))])[0]);
  const scenes = scenesWithPatternOps(r.scenes, r.scenes, ops);
  const f = scenes[0].fx;
  assert.equal(f.tracks[0].slots[0].type, 'FxType_2BandEQ'); assert.equal(f.tracks[0].slots[0].values[1], 15); assert.equal(f.tracks[0].slots[0].t1, 'FilterTypePeaking');
  assert.equal(f.tracks[0].slots[1].bypass, true); assert.equal(f.tracks[0].slots[2].type, 'Sp16ChannelEq'); assert.equal(f.tracks[0].slots[2].values[6], 100);
  assert.equal(f.tracks[1].sendAmount, 64); assert.equal(f.tracks[1].out, 'AssignTo56'); assert.equal(busModeOf(f), 'BOTH'); assert.equal(f.effectMode, 'EffectModeMaster');
  assert.equal(f.send.type, 'Reverb'); assert.equal(f.send.values[1], 50);
  assert.equal(scenes[1].fx.tracks, scenes[1].fx.tracks); assert.equal(scenes[1].fx.busBoth, true, 'BOTH is project wide');
  assert.equal(scenes[1].fx.tracks[0], r.scenes[1].fx.tracks[0], 'scene 2: only the BOTH flag moved');
  assert.equal(r.scenes[0].fx.tracks[0].slots[0].type, 'FxType_Phaser', 'the file model is never mutated');
  assert.equal(scenesWithPatternOps(r.scenes, r.scenes, [])[0], r.scenes[0]);
});

// ── ops: tree ───────────────────────────────────────────────────────────────

test('tree: no ops / no-change ops return the ORIGINAL bytes (byte identity)', async () => {
  const src = await project();
  const noop = await editProjectPayload(src, [{ op: 'fx-bypass', scene: 0, track: 0, slot: 0, on: false }, { op: 'fx-send', scene: 0, track: 0, amount: 20 }, { op: 'fx-out', scene: 0, track: 1, out: 'AssignTo34' }, { op: 'fx-bus-mode', scene: 0, mode: 'SEND' }, fx('FxType_Phaser'), { op: 'fx-bus-both', on: false }], io);
  assert.equal(noop.changed, false);
  assert.deepEqual(Buffer.from(noop.bytes), Buffer.from(src));
});

test('tree: a param edit changes ONLY its leaf; every other leaf survives; reads back clamped', async () => {
  const src = await project();
  const out = await editProjectPayload(src, [{ op: 'fx-param', scene: 0, track: 0, slot: 0, type: 'FxType_Phaser', param: 'p0', value: 999999 }], io);
  assert.equal(out.changed, true); assert.equal(out.unverified, undefined);
  const a = await treeOf(src); const b = await treeOf(out.bytes);
  const pa = leaf(a, `${T0}/InsertFx0`, 'params').value; const pb = leaf(b, `${T0}/InsertFx0`, 'params').value;
  assert.equal(pb[0].value[1].value, 1); assert.equal(pb[0].value[0].value, 'None');
  for (let i = 1; i < 6; i += 1) assert.equal(pb[i].value[1].value, pa[i].value[1].value);
  assert.equal(leaf(b, `${T0}/InsertFx0`, 'effectType').value, 'FxType_Phaser');
  assert.equal((await read(out.bytes)).scenes[0].fx.tracks[0].slots[0].values[0], 1000);
  const same = await read(src);
  assert.deepEqual((await read(out.bytes)).scenes[1], same.scenes[1]);
});

test('tree: type change resets params to spec defaults, keeps bypass; Off keeps the other leaves; stock leaf edits are not flagged', async () => {
  const out = await editProjectPayload(await project(), [fx('FxType_MultiModeFilter'), { op: 'fx-bypass', scene: 0, track: 0, slot: 0, on: true }], io);
  assert.equal(out.unverified, undefined);
  const s = (await read(out.bytes)).scenes[0].fx.tracks[0].slots[0];
  assert.equal(s.type, 'FxType_MultiModeFilter'); assert.equal(s.bypass, true); assert.deepEqual(s.values.slice(0, 6), [566, 0, 7, 0, null, 100]); assert.equal(s.t1, 'FilterTypeLowPass'); assert.equal(s.t2, 'FilterOrder2');
  const off = await editProjectPayload(await project(), [fx('Off')], io);
  assert.equal((await read(off.bytes)).scenes[0].fx.tracks[0].slots[0].type, 'Off');
});

test('tree: a new FX3 slot (InsertFx2) is created after InsertFx1 and flagged fx3 (+ ember-fx for a page 2 type); every type round-trips', async () => {
  const out = await editProjectPayload(await project(), [fx('Sp16ParamEq', { slot: 2 }), { op: 'fx-param', scene: 0, track: 0, slot: 2, type: 'Sp16ParamEq', param: 'p11', value: 3 }, { op: 'fx-param', scene: 0, track: 0, slot: 2, type: 'Sp16ParamEq', param: 'p7', value: -150 }], io);
  assert.deepEqual([...out.unverified].sort(), ['ember-fx', 'fx3']);
  const root = await treeOf(out.bytes);
  const kids = getNode(root, T0).children.map((c) => c.type);
  assert.equal(kids.indexOf('InsertFx2'), kids.indexOf('InsertFx1') + 1);
  const n = getNode(root, `${T0}/InsertFx2`).props.map((p) => p.name);
  assert.deepEqual(n, ['effectType', 'bSync', 'bBypass', 'bType1', 'bType2', 'params', 'sp16Params']);
  assert.equal(leaf(root, `${T0}/InsertFx2`, 'params').value.length, 6);
  const s = (await read(out.bytes)).scenes[0].fx.tracks[0].slots[2];
  assert.equal(s.type, 'Sp16ParamEq'); assert.equal(s.values[11], 3); assert.equal(s.values[7], -150); assert.equal(s.values[6], 667);
  for (const t of INSERT_TYPES) { // every insert type, every param at min and max, writes and reads back
    const ops = [fx(t.id, { slot: 2 }), ...paramList(t).filter((p) => p.kind === 'pos').flatMap((p) => [{ op: 'fx-param', scene: 0, track: 0, slot: 2, type: t.id, param: p.key, value: p.max }])];
    const r = await editProjectPayload(await project(), ops, io);
    const slot = (await read(r.bytes)).scenes[0].fx.tracks[0].slots[2];
    assert.equal(slot.type, t.id);
    for (const p of paramList(t).filter((x) => x.kind === 'pos')) assert.equal(slot.values[p.index], p.max, `${t.id} ${p.name}`);
  }
});

test('tree: a Off FX3 stays absent; a param on a slot of another type is BAD_EDIT; FX on a MIDI track is refused', async () => {
  const none = await editProjectPayload(await project(), [fx('Off', { slot: 2 })], io);
  assert.equal(none.changed, false);
  await assert.rejects(editProjectPayload(await project(), [{ op: 'fx-param', scene: 0, track: 0, slot: 0, type: 'Chorus', param: 'p0', value: 3 }], io), (e) => e.code === 'FX_REFUSED' && e.opIndex === 0);
  await assert.rejects(editProjectPayload(await project(), [{ op: 'fx-bypass', scene: 0, track: 0, slot: 0, on: true }, fx('Chorus', { track: 2 })], io), (e) => e.code === 'FX_REFUSED' && e.opIndex === 1);
  await assert.rejects(editProjectPayload(await project(), [fx('Chorus', { scene: 5 })], io), (e) => e.code === 'SCENE_MISSING');
});

test('tree: send level, output (per assign mode), bus mode, BOTH', async () => {
  const out = await editProjectPayload(await project(), [
    { op: 'fx-send', scene: 0, track: 1, amount: 100 }, { op: 'fx-out', scene: 0, track: 0, out: 'AssignTo56' }, { op: 'fx-bus-mode', scene: 0, mode: 'MASTER' }, { op: 'fx-bus-both', on: true },
  ], io);
  assert.deepEqual(out.unverified, ['fx-both']);
  const root = await treeOf(out.bytes);
  assert.equal(leaf(root, `${'ProjectData/SceneData0/TrackData1'}/SendData`, 'sendAmount').value, 100);
  assert.equal(leaf(root, 'ProjectData/SceneData0/RoutingData/TrackRoutingData0', 'assignableOutCh').value, 'AssignTo56');
  assert.equal(leaf(root, 'ProjectData/SceneData0/RoutingData', 'effectMode').value, 'EffectModeMaster');
  assert.equal(leaf(root, 'ProjectData', 'sp16BusFx').value, 'BOTH');
  const off = await editProjectPayload(out.bytes, [{ op: 'fx-bus-both', on: false }], io);
  assert.equal((await treeOf(off.bytes)).props.some((p) => p.name === 'sp16BusFx'), false);
  // 12 (1-2) is an 8ch value: this scene is M+6ch
  await assert.rejects(editProjectPayload(await project(), [{ op: 'fx-out', scene: 0, track: 0, out: 'AssignTo12' }], io), (e) => e.code === 'FX_REFUSED');
  await assert.rejects(editProjectPayload(await project(), [{ op: 'fx-out', scene: 0, track: 2, out: 'AssignTo34' }], io), (e) => e.code === 'FX_REFUSED');
  await assert.rejects(editProjectPayload(await project(), [{ op: 'fx-send', scene: 0, track: 2, amount: 50 }], io), (e) => e.code === 'FX_REFUSED' && e.opIndex === 0); // MIDI track: no send either // MIDI track: no OUT ASSIGN
});

test('tree: bus FX: a bank type goes in the parent with real names; a page 2 type goes in Sp16BusFx (parent Off) and is flagged; a bank type removes the child', async () => {
  const bank = await editProjectPayload(await project(), [fx('Reverb', { track: undefined, slot: undefined, bus: 'send' })], io);
  assert.equal(bank.unverified, undefined);
  const rb = await treeOf(bank.bytes);
  assert.deepEqual(leaf(rb, 'ProjectData/SceneData0/SendFx', 'params').value.map((p) => p.value[0].value), ['ReverbPreDelay', 'ReverbRoomSize', 'ReverbRevTime', 'ReverbDamping', 'ReverbSpread', 'ReverbMixRatio']);
  const page2 = await editProjectPayload(await project(), [{ op: 'fx-type', scene: 0, bus: 'master', type: 'TapeEcho' }, { op: 'fx-param', scene: 0, bus: 'master', type: 'TapeEcho', param: 'p0', value: 80 }], io);
  assert.deepEqual([...page2.unverified].sort(), ['bus-fx', 'ember-fx']);
  const rp = await treeOf(page2.bytes);
  assert.equal(leaf(rp, 'ProjectData/SceneData0/MasterFx', 'effectType').value, 'Off');
  assert.equal(leaf(rp, 'ProjectData/SceneData0/MasterFx/Sp16BusFx', 'effectType').value, 'TapeEcho');
  const back = (await read(page2.bytes)).scenes[0].fx.master;
  assert.equal(back.type, 'TapeEcho'); assert.equal(back.child, true); assert.equal(back.values[0], 80);
  const removed = await editProjectPayload(page2.bytes, [{ op: 'fx-type', scene: 0, bus: 'master', type: 'FxType_Phaser' }], io);
  const rr = await treeOf(removed.bytes);
  assert.equal(getNode(rr, 'ProjectData/SceneData0/MasterFx').children.length, 0);
  assert.equal(leaf(rr, 'ProjectData/SceneData0/MasterFx', 'effectType').value, 'FxType_Phaser');
});

test('tree: flags for Distortion / LoFi (stock defaults UNVERIFIED in the spec)', async () => {
  const out = await editProjectPayload(await project(), [fx('FxType_Distortion', { slot: 1 })], io);
  assert.deepEqual(out.unverified, ['fx-defaults']);
});

test('tree: the ops of two scenes and a bank scene-add (replayed ops land on the clone)', async () => {
  const src = await fullProject([], { bankA: (slot) => ({ name: `A${slot}`, pads: [{ url: '$Ext0/%Smp/a.wav', fxSlots: [{ type: 'Off' }, { type: 'Off' }] }] }) });
  const out = await editProjectPayload(src, [{ op: 'scene-add', scene: 16, from: 0, empty: false }, fx('Chorus', { scene: 16 })], io);
  assert.deepEqual([...out.unverified].sort(), ['banks']);
  assert.equal((await read(out.bytes)).scenes.find((s) => s.slot === 16).fx.tracks[0].slots[0].type, 'Chorus');
});

test('unverified flags reach the saved line text (FX3, EMBER FX, BUS FX)', () => {
  assert.match(savedEditText('x.tpkg', { unverified: ['fx3', 'ember-fx', 'bus-fx', 'fx-both', 'fx-defaults'] }), /UNVERIFIED: FX3, EMBER FX, BUS FX, FX BOTH, FX DEFAULTS/);
});

test('type change on FX1 / FX2 is refused (FX_REFUSED + op index) when a step of that track holds a lock in words 26..37; other tracks, FX3 and param edits are fine', async () => {
  const src = await buildProject({ scenes: [{ slot: 0, name: 'L', pads: [{ url: '$Ext0/%Smp/a.wav', fxSlots: [phaser, { type: 'Off' }] }, { url: '$Ext0/%Smp/b.wav', fxSlots: [{ type: 'Off' }, { type: 'Off' }] }], patterns: [{ index: 0, length: 16, steps: [{ track: 0, step: 2 }] }] }] });
  const root = await treeOf(src);
  const pat = 'ProjectData/SceneData0/PatternData0';
  const raw = Uint8Array.from(nodeInflate(leaf(root, pat, 'Steps').value));
  new DataView(raw.buffer).setInt32((0 * 64 + 2) * STEP_BYTES + 30 * 4, 4242, true); // track 0, step 2, word 30
  setVar(root, pat, 'Steps', V.binary(Uint8Array.from(nodeDeflate(raw))));
  const locked = await wrapContainer(serialize(root), { deflate: nodeDeflate });
  await assert.rejects(editProjectPayload(locked, [{ op: 'fx-param', scene: 0, track: 0, slot: 0, type: 'FxType_Phaser', param: 'p0', value: 5 }, fx('Chorus')], io), (e) => e.code === 'FX_REFUSED' && e.opIndex === 1 && /STEP LOCKS/.test(e.message));
  assert.equal((await editProjectPayload(locked, [fx('Chorus', { track: 1 })], io)).changed, true, 'track 2 has no locks');
  assert.equal((await editProjectPayload(locked, [fx('Chorus', { slot: 2 })], io)).changed, true, 'FX3 is not lockable');
  assert.equal((await editProjectPayload(locked, [{ op: 'fx-param', scene: 0, track: 0, slot: 0, type: 'FxType_Phaser', param: 'p0', value: 5 }], io)).changed, true, 'a param edit keeps the locks');
});

test('Off on a child bus slot leaves the parent leaves alone; a bypass-only edit keeps params untouched', async () => {
  const src = await buildProject({ scenes: [{ slot: 0, name: 'C', pads: [{ url: '$Ext0/%Smp/a.wav', fxSlots: [phaser, { type: 'Off' }] }], sendFx: { type: 'Off', t1: 'FilterTypeLowPass', x: [0.3, 0.2, 0.1, 0, 0, 0], child: { type: 'TapeEcho', sync: true, x: [0.5, 0.4, 0.6, 0.3, 0.3, 0] } } }] });
  const before = leaf(await treeOf(src), 'ProjectData/SceneData0/SendFx', 'params');
  const off = await editProjectPayload(src, [{ op: 'fx-type', scene: 0, bus: 'send', type: 'Off' }], io);
  const root = await treeOf(off.bytes);
  assert.equal(getNode(root, 'ProjectData/SceneData0/SendFx').children.length, 0);
  assert.deepEqual(JSON.stringify(leaf(root, 'ProjectData/SceneData0/SendFx', 'params').value), JSON.stringify(before.value));
  assert.equal(leaf(root, 'ProjectData/SceneData0/SendFx', 'bType1').value, 'FilterTypeLowPass');
  const byp = await editProjectPayload(src, [{ op: 'fx-bypass', scene: 0, track: 0, slot: 0, on: true }], io);
  const a = leaf(await treeOf(src), `${T0}/InsertFx0`, 'params'); const b = leaf(await treeOf(byp.bytes), `${T0}/InsertFx0`, 'params');
  assert.equal(JSON.stringify(a.value), JSON.stringify(b.value));
});


// ── private fixtures (never in the public repo) ─────────────────────────────

const PRIVATE = process.env.SP16_PRIVATE_FIXTURE;
test('private fixtures: every real project reads, an FX edit changes only its leaf and the rest of the tree is identical', { skip: !PRIVATE }, async () => {
  for (const name of fs.readdirSync(PRIVATE).filter((f) => f.endsWith('.prj'))) {
    const bytes = new Uint8Array(fs.readFileSync(path.join(PRIVATE, name)));
    const r = await read(bytes);
    const scene = r.scenes.find((s) => s.fx.tracks.some((t) => t.slots[0].type !== 'Off'));
    if (!scene) continue;
    const t = scene.fx.tracks.findIndex((x) => x.slots[0].type !== 'Off');
    const slot = scene.fx.tracks[t].slots[0];
    const spec = fxSpec(slot.type);
    if (!spec) continue;
    const p = paramList(spec).find((q) => q.kind === 'pos');
    const value = slot.values[p.index] === p.max ? p.min : p.max;
    const out = await editProjectPayload(bytes, [{ op: 'fx-param', scene: scene.slot, track: t, slot: 0, type: slot.type, param: p.key, value }], io);
    assert.equal(out.changed, true, name);
    const back = await read(out.bytes);
    assert.equal(back.scenes.find((s) => s.slot === scene.slot).fx.tracks[t].slots[0].values[p.index], value, name);
    assert.deepEqual(back.scenes.filter((s) => s.slot !== scene.slot), r.scenes.filter((s) => s.slot !== scene.slot), `${name}: other scenes untouched`);
    const noop = await editProjectPayload(bytes, [{ op: 'fx-bypass', scene: scene.slot, track: t, slot: 0, on: slot.bypass }], io);
    assert.deepEqual(Buffer.from(noop.bytes), Buffer.from(bytes), `${name}: unedited byte identity`);
  }
});
