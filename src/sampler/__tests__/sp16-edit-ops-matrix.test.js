// SP-16 edit ops matrix (T8): every op kind of the shared edit list, table driven, on one synthetic project (fake names only).
// Per row: the VIEW layer (scenesWithPatternOps / arrangementWithOps over the reader's model) equals the reader on the re-read saved bytes (TREE layer);
// every leaf outside the row's allowed paths keeps its exact bytes. Rows marked `pinned` record today's behaviour where the layers differ (BUG PINNED).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readSp16File } from '../sp16-project-reader.js';
import { buildProject, nodeDeflate, nodeInflate } from './fixtures/ember-project-builder.js';
import {
  cleanPatternOps, pushPatternOp, scenesWithPatternOps, arrangementWithOps, editProjectPayload,
} from '../sp16-pattern-edit.js';
import { TRACK_FIELDS } from '../sp16-track-edit.js';
import { LOCK_KINDS, RAW_LOCK_KINDS } from '../sp16-step-lock-edit.js';
import { SAMPLE_OPS } from '../sp16-sample-edit.js';
import { ARRANGEMENT_OPS } from '../sp16-arrangement-edit.js';
import { SCENE_OPS } from '../sp16-scene-edit.js';
import { FX_OPS } from '../sp16-fx-edit.js';
import { INSERT_TYPES, BUS_TYPES, paramList } from '../sp16-fx.js';
import { parse, serialize } from '../ember/prj/valuetree.mjs';
import { unwrapContainer, wrapContainer } from '../ember/prj/container.mjs';
import { ACT } from '../ember/scene/follow.mjs';

const io = { inflate: nodeInflate, deflate: nodeDeflate };
const read = (bytes) => readSp16File(bytes, 'T.prj');
const treeOf = async (bytes) => parse((await unwrapContainer(bytes, { inflate: nodeInflate })).payload);

// ── the project ─────────────────────────────────────────────────────────────

const ENV = { attackNorm: 0, holdNorm: 1, releaseNorm: 0, volumeIndex: 127, bSync: false, bVelocityEffective: true, bBypass: false };
const LFO = { speed: 21 / 127, depth: 10, phaseOffset: 0, destination: 0, type: 'Sine', triggerMode: 'Trigger', triggerOn: 'Full', sync: false, randStartNum: 0, bypass: false };
const off3 = () => [{ type: 'Off' }, { type: 'Off' }, { type: 'Off' }];
const richPads = () => [
  {
    url: '$Ext0/%Smp/Fake/a.wav', frames: 88200, volume: 90, pan: -4, pitch: 200, env: ENV, lfo: LFO, grids: [0, 22050, 44100, 88200], nGrids: 3, fxSlots: off3(), send: 20,
  },
  { url: '$Ext0/%Smp/Fake/b.wav', frames: 44100, env: ENV, lfo: LFO, fxSlots: off3() },
  { trackMode: 'Midi' },
];
const scene0 = () => ({
  slot: 0,
  name: 'Fake A',
  assignMode: 'Master',
  effectMode: 'EffectModeSend',
  outs: ['AssignTo1', 'AssignTo34', ...Array(14).fill('AssignToNull')],
  pads: richPads(),
  sendFx: { type: 'Delay', names: ['DelayTime', 'DelayFeedback', 'DelayHiCut', 'DelayLoCut', 'DelaySpread', 'DelayMixRatio'], x: [0.1, 0.7, 1, 0, 0, 0.5] },
  masterFx: { type: 'Off' },
  patterns: [
    { index: 0, length: 16, steps: [{ track: 0, step: 0 }, { track: 0, step: 4, velocity: 100 }, { track: 5, step: 8 }, { track: 1, step: 2, prob: 4 }] },
    { index: 1, length: 32, steps: [{ track: 1, step: 1 }] },
    { index: 2, length: 64, patternLength: 130, steps: [{ track: 0, step: 0 }, { track: 4, step: 100 }] },
  ],
});
const scene1 = () => ({ slot: 1, name: 'Fake B', pads: richPads().slice(0, 2), patterns: [{ index: 0, length: 16, steps: [{ track: 3, step: 3 }] }] });
const plainScene = (slot) => ({ slot, name: `Plain ${slot}`, pads: [{ url: '$Ext0/%Smp/Fake/c.wav', fxSlots: off3() }], patterns: [{ index: 0, length: 16, steps: [{ track: 0, step: slot % 16 }] }] });
const ARR = [{ sceneIndex: 0, patternIndex: 0, repeats: 1, bpm: 0 }, { sceneIndex: 0, patternIndex: 1, repeats: 2, bpm: 0 }, { sceneIndex: 1, patternIndex: 0, repeats: 1, bpm: 124 }];

/** Bank A (16 scenes, 0 and 1 rich) + a 3-row arrangement; ProjectData carries the three master FX leaves the fx-project op edits. */
async function project() {
  const bare = await buildProject({ scenes: [scene0(), scene1(), ...Array.from({ length: 14 }, (_, i) => plainScene(i + 2))], arrangement: ARR, wrap: false });
  const root = parse(bare);
  root.props.push({ name: 'sendTrackVolume', var: { type: 'int', value: 100 } }, { name: 'bSoftLimitter', var: { type: 'bool', value: false } });
  return wrapContainer(serialize(root), { deflate: nodeDeflate });
}

// ── leaf-level diff ─────────────────────────────────────────────────────────

const canon = (v) => JSON.stringify(v, (_k, x) => (x instanceof Uint8Array ? `hex:${Buffer.from(x).toString('hex')}` : x));
/** path -> canonical value for every node and leaf: nodes are `a/b/c`, leaves `a/b/c#name`. */
function flatten(node, path, out = new Map()) {
  out.set(path, 'node');
  for (const p of node.props) out.set(`${path}#${p.name}`, canon(p.var));
  for (const c of node.children) flatten(c, `${path}/${c.type}`, out);
  return out;
}
const flat = async (bytes) => { const root = await treeOf(bytes); return flatten(root, root.type); };
const diffPaths = (a, b) => [...new Set([...a.keys(), ...b.keys()])].filter((k) => a.get(k) !== b.get(k));
/** A changed path is allowed when it equals or sits under an allowed prefix (`/` and `#` are the boundaries). */
const allowed = (path, prefixes) => prefixes.some((p) => path === p || path.startsWith(`${p}/`) || path.startsWith(`${p}#`));

const S0 = 'ProjectData/SceneData0';
const T = (n, s = S0) => `${s}/TrackData${n}`;
const P = (n, s = S0) => `${s}/PatternData${n}`;
const step = (o) => ({ op: 'step', scene: 0, pattern: 0, ...o });
const lock = (kind, value, o = {}) => ({ op: 'lock', scene: 0, pattern: 0, track: 0, step: 0, kind, value, ...o });
const fx = (type, o = {}) => ({ op: 'fx-type', scene: 0, track: 0, slot: 0, type, ...o });

/** A raw lock value per kind that no source step carries. */
const RAW_VALUE = { hold: 7, stepOffset: 5, retrigCount: 3, retrigSpeed: 4, volume: 33, pan: -9, send: 12 };

/** A value different from the pad's for every track field. */
const trackValueFor = (key, f) => {
  if (f.kind === 'bool') return key !== 'amp.bVelocityEffective'; // the pad's own value is true there
  if (f.kind === 'enum' || f.kind === 'code') return f.values[f.values.length - 1];
  if (f.kind === 'norm') return 64 / 127;
  return Math.min(f.max, Math.max(f.min, 5));
};

// ── the table ───────────────────────────────────────────────────────────────

const ROWS = [];
/** `pin` = the exact view-vs-reader differences recorded today (a BUG PINNED row); `noop` = the list changes no leaf. */
const row = (name, ops, allow, o = {}) => ROWS.push({ name, ops, allow, ...o });

// step ops (pattern 0: steps (0,0) (0,4 v100) (5,8) (1,2 prob4))
row('step on', [step({ track: 2, step: 6, on: true })], [`${P(0)}#Steps`]);
row('step on with velocity', [step({ track: 2, step: 6, on: true, velocity: 77 })], [`${P(0)}#Steps`]);
row('step off', [step({ track: 5, step: 8, on: false })], [`${P(0)}#Steps`]);
row('step on over a set step keeps it', [step({ track: 0, step: 0, on: true })], [], { noop: true });
row('step on of a set step sets its velocity', [step({ track: 0, step: 0, on: true, velocity: 50 })], [`${P(0)}#Steps`]);
row('step in the extension block', [step({ pattern: 2, track: 2, step: 100, on: true })], [`${P(2)}#sp16appSteps`]);
row('vel set', [{ op: 'vel', scene: 0, pattern: 0, track: 0, step: 0, velocity: 33 }], [`${P(0)}#Steps`]);
row('vel clear', [{ op: 'vel', scene: 0, pattern: 0, track: 0, step: 4, velocity: null }], [`${P(0)}#Steps`]);
row('vel on an empty step', [{ op: 'vel', scene: 0, pattern: 0, track: 9, step: 9, velocity: 50 }], [], { noop: true });
row('prob set', [{ op: 'prob', scene: 0, pattern: 0, track: 0, step: 0, prob: 12 }], [`${P(0)}#Steps`]);
row('prob clear', [{ op: 'prob', scene: 0, pattern: 0, track: 1, step: 2, prob: null }], [`${P(0)}#Steps`]);
row('prob 0 is clear', [{ op: 'prob', scene: 0, pattern: 0, track: 1, step: 2, prob: 0 }], [`${P(0)}#Steps`]);
row('length shorter', [{ op: 'length', scene: 0, pattern: 0, length: 8 }], [`${P(0)}#Length`]);
row('length 64', [{ op: 'length', scene: 0, pattern: 0, length: 64 }], [`${P(0)}#Length`]);
row('length long', [{ op: 'length', scene: 0, pattern: 0, length: 130 }], [`${P(0)}#Length`, `${P(0)}#sp16appPatternLength`, `${P(0)}#sp16appSteps`]);
// shrinking a long pattern to 64 steps or less: the saved file keeps the extension block, the reader drops its events, so the view drops them too
row('length shrink a long pattern', [{ op: 'length', scene: 0, pattern: 2, length: 32 }], [`${P(2)}#Length`, `${P(2)}#sp16appPatternLength`]);
row('length shrink a long pattern to a shorter long length', [{ op: 'length', scene: 0, pattern: 2, length: 80 }], [`${P(2)}#sp16appPatternLength`]);
row('clear', [{ op: 'clear', scene: 0, pattern: 0 }], [`${P(0)}#Steps`]);
row('clear a long pattern', [{ op: 'clear', scene: 0, pattern: 2 }], [`${P(2)}#Steps`, `${P(2)}#sp16appSteps`]);
row('edit in a second scene', [step({ scene: 1, track: 5, step: 5, on: true })], [`${P(0, 'ProjectData/SceneData1')}#Steps`]);

// lock ops: every kind of LOCK_KINDS, set and (where it exists) clear
for (const kind of RAW_LOCK_KINDS) {
  row(`lock ${kind} set`, [lock(kind, RAW_VALUE[kind])], [`${P(0)}#Steps`]);
  row(`lock ${kind} clear (no lock stored)`, [lock(kind, null)], [], { noop: true });
}
row('lock pitch set', [lock('pitch', -300)], [`${P(0)}#Steps`]);
row('lock pitch clear', [lock('pitch', null, { track: 0, step: 4 })], [], { noop: true });
row('lock slice set', [lock('slice', { start: 1000, length: 5000 })], [`${P(0)}#Steps`]);
row('lock slice clear', [lock('slice', null)], [], { noop: true });
row('lock trig half', [lock('trig', 5)], [`${P(0)}#Steps`]);
row('lock trig clear', [lock('trig', null)], [], { noop: true });
row('lock on an empty step', [lock('pitch', 100, { track: 9, step: 9 })], [], { noop: true });
row('lock pitch in the extension block', [lock('pitch', 100, { pattern: 2, track: 4, step: 100 })], [`${P(2)}#sp16appSteps`]);
row('two lock kinds on one step', [lock('hold', 7), lock('volume', 50)], [`${P(0)}#Steps`]);

// track ops: every field of TRACK_FIELDS on pad 0 (scene 0)
for (const [key, f] of Object.entries(TRACK_FIELDS)) {
  const leaf = `${T(0, S0)}${f.node ? `/${f.node}` : ''}#${f.leaf}`;
  row(`trk ${key}`, [{ op: 'trk', scene: 0, track: 0, field: key, value: trackValueFor(key, f) }], [leaf]);
}
row('trk on a second track and scene', [{ op: 'trk', scene: 1, track: 1, field: 'volume', value: 3 }], [`${T(1, 'ProjectData/SceneData1')}#volume`]);

// sample ops
row('smp assign', [{ op: 'smp', scene: 0, track: 1, ref: '$Ext0/%Smp/Fake/new.wav', frames: 5000 }], [`${T(1)}/PlaybackData`, `${T(1)}/SliceData`]);
row('smp assign clears the grid', [{ op: 'smp', scene: 0, track: 0, ref: '$Ext0/%Smp/Fake/new.wav', frames: 5000 }], [`${T(0)}/PlaybackData`, `${T(0)}/SliceData`]);
row('rgn region', [{ op: 'rgn', scene: 0, track: 1, start: 100, loopStart: 200, length: 5000 }], [`${T(1)}/PlaybackData`]);
row('slc grid', [{ op: 'slc', scene: 0, track: 0, grids: [0, 1000, 2000, 88200] }], [`${T(0)}/SliceData`]);
row('slc clear', [{ op: 'slc', scene: 0, track: 0, grids: [] }], [`${T(0)}/SliceData`]);

// arrangement ops
row('arr-set', [{ op: 'arr-set', row: 1, repeats: 3, bpm: 130 }], ['ProjectData/ArrangementData0']);
row('arr-set scene and pattern', [{ op: 'arr-set', row: 0, scene: 1, pattern: 0 }], ['ProjectData/ArrangementData0']);
row('arr-insert', [{ op: 'arr-insert', at: 1, scene: 1, pattern: 0, repeats: 2, bpm: 0 }], ['ProjectData/ArrangementData0']);
row('arr-insert append', [{ op: 'arr-insert', at: 3, scene: 0, pattern: 2 }], ['ProjectData/ArrangementData0']);
row('arr-delete', [{ op: 'arr-delete', row: 0 }], ['ProjectData/ArrangementData0']);
row('arr-move', [{ op: 'arr-move', from: 0, to: 2 }], ['ProjectData/ArrangementData0']);
row('arr-on off', [{ op: 'arr-on', on: false }], ['ProjectData#bPlayArrangement']);
row('arr-on already on', [{ op: 'arr-on', on: true }], [], { noop: true });

// FX ops
const insert0 = INSERT_TYPES.find((t) => !t.ember) || INSERT_TYPES[0];
const insertParams = paramList(insert0);
row('fx-type insert slot 0', [fx(insert0.id)], [`${T(0)}/InsertFx0`]);
row('fx-type insert slot 1', [fx(insert0.id, { track: 1, slot: 1 })], [`${T(1)}/InsertFx1`]);
row('fx-type insert slot 2 (FX3)', [fx(INSERT_TYPES[0].id, { slot: 2 })], [`${T(0)}/InsertFx2`]);
row('fx-type Off on Off', [fx('Off')], [], { noop: true });
row('fx-param', [fx(insert0.id), { op: 'fx-param', scene: 0, track: 0, slot: 0, type: insert0.id, param: insertParams[0].key, value: insertParams[0].kind === 'bool' ? true : insertParams[0].max }], [`${T(0)}/InsertFx0`]);
row('fx-bypass', [fx(insert0.id), { op: 'fx-bypass', scene: 0, track: 0, slot: 0, on: true }], [`${T(0)}/InsertFx0`]);
row('fx-send', [{ op: 'fx-send', scene: 0, track: 1, amount: 100 }], [`${T(1)}/SendData`]);
// fx-out moves fx.tracks[t].out and the pad's own `assign`: the reader derives both from the same leaf
row('fx-out', [{ op: 'fx-out', scene: 0, track: 0, out: 'AssignTo56' }], [`${S0}/RoutingData/TrackRoutingData0`]);
row('fx-bus-mode MASTER', [{ op: 'fx-bus-mode', scene: 0, mode: 'MASTER' }], [`${S0}/RoutingData`]);
row('fx-bus-both', [{ op: 'fx-bus-both', on: true }], ['ProjectData#sp16BusFx']);
row('fx-bus-type send bus', [fx(BUS_TYPES[1].id, { track: undefined, slot: undefined, bus: 'send' })], [`${S0}/SendFx`]);
row('fx-bus-type master bus', [fx(BUS_TYPES[0].id, { track: undefined, slot: undefined, bus: 'master' })], [`${S0}/MasterFx`]);
row('fx-project sendTrackVolume', [{ op: 'fx-project', key: 'sendTrackVolume', value: 60 }], ['ProjectData#sendTrackVolume']);
row('fx-project masterVolume', [{ op: 'fx-project', key: 'masterVolume', value: 80 }], ['ProjectData#masterVolume']);
row('fx-project bSoftLimitter', [{ op: 'fx-project', key: 'bSoftLimitter', value: true }], ['ProjectData#bSoftLimitter']);

// scene ops
const rule = (act, o = {}) => ({ act, count: 1, chance: 100, target: 0, bars: false, ...o });
row('follow scene', [{ op: 'follow', scene: 0, pattern: null, rule: rule(ACT.NEXT) }], [S0]);
row('follow pattern', [{ op: 'follow', scene: 0, pattern: 0, rule: rule(ACT.NEXT, { count: 2 }) }], [P(0)]);
row('timing length', [{ op: 'timing', scene: 0, pattern: 0, track: 2, length: 8 }], [P(0)]);
row('timing start and rate', [{ op: 'timing', scene: 0, pattern: 0, track: 3, start: 2, rate: 4 }], [P(0)]);
row('reset', [{ op: 'reset', scene: 0, pattern: 0, mode: 3 }], [P(0)]);
row('scene-add clone', [{ op: 'scene-add', scene: 16, from: 0, empty: false }], ['ProjectData/Sp16xSceneData16']);
row('scene-add empty', [{ op: 'scene-add', scene: 16, from: 0, empty: true }], ['ProjectData/Sp16xSceneData16']);

// a mixed list: several families in one save
row('mixed list', [
  step({ track: 2, step: 6, on: true }), lock('pitch', 100, { track: 2, step: 6 }), { op: 'trk', scene: 0, track: 0, field: 'volume', value: 12 },
  { op: 'rgn', scene: 0, track: 1, start: 0, loopStart: 0, length: 1000 }, { op: 'arr-on', on: false }, { op: 'fx-send', scene: 0, track: 1, amount: 9 },
  { op: 'fx-project', key: 'masterVolume', value: 90 },
], [`${P(0)}#Steps`, `${T(0)}#volume`, `${T(1)}/PlaybackData`, 'ProjectData#bPlayArrangement', `${T(1)}/SendData`, 'ProjectData#masterVolume']);

// ── the run ─────────────────────────────────────────────────────────────────

const strip = (v) => JSON.parse(canon(v));
/** Reader fields the view layer does not recompute after an edit (pinned in the last test): left out of the view-vs-reader comparison. */
const VIEW_STALE = new Set(['notEmulated', 'arrangement']);
const clip = (s) => String(s).slice(0, 90);
/** Paths where two plain values differ ([] = equal), so a failure names the field instead of dumping both scenes. */
function deepDiff(a, b, path = '', out = []) {
  if (a && b && typeof a === 'object' && typeof b === 'object') {
    for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) if (!VIEW_STALE.has(k)) deepDiff(a[k], b[k], `${path}/${k}`, out);
  } else if (a !== b) out.push(`${path}: view ${clip(JSON.stringify(a))} vs re-read ${clip(JSON.stringify(b))}`);
  return out;
}

for (const r of ROWS) {
  test(`T8 ${r.name}`, async () => {
    const src = await project();
    const before = await read(src);
    assert.deepEqual(before.warnings, [], 'the source project reads clean');
    const ops = cleanPatternOps(r.ops.map((o) => JSON.parse(JSON.stringify(o))));
    const out = await editProjectPayload(src, ops, io);
    if (r.noop) {
      assert.equal(out.changed, false, 'no leaf changes');
      assert.deepEqual([...out.bytes], [...src], 'the original bytes come back');
      return;
    }
    assert.equal(out.changed, true);
    const after = await read(out.bytes);
    assert.deepEqual(after.warnings, [], 'the saved project reads clean');
    // view layer == reader(re-read(tree layer))
    const view = scenesWithPatternOps(before.scenes, before.scenes, ops);
    const bySlot = (list) => Object.fromEntries(list.map((s) => [s.slot, strip(s)]));
    assert.deepEqual(deepDiff(bySlot(view), bySlot(after.scenes.filter((s) => view.some((v) => v.slot === s.slot)))), r.pin || [], r.pin ? 'pinned view divergence' : 'view layer equals the re-read scenes');
    const arr = arrangementWithOps(before.arrangement, ops);
    if (ops.some((o) => ARRANGEMENT_OPS.includes(o.op))) {
      assert.deepEqual(deepDiff(strip(arr.arrangement.rows), strip(after.arrangement.rows)), [], 'arrangement rows');
      if (arr.playArrangement !== undefined) assert.equal(arr.playArrangement, after.playArrangement);
    }
    // unrelated leaves keep their bytes
    const a = await flat(src);
    const b = await flat(out.bytes);
    const changed = diffPaths(a, b);
    assert.ok(changed.length > 0, 'something changed');
    const stray = changed.filter((p) => !allowed(p, r.allow));
    assert.deepEqual(stray, [], 'only the allowed leaves changed');
  });
}

// ── coverage: every op kind of the edit list has a row ─────────────────────

test('T8 coverage: every op kind, lock kind and track field of the edit list has a row', () => {
  const used = new Set(ROWS.flatMap((r) => r.ops.map((o) => o.op)));
  const kinds = ['step', 'vel', 'prob', 'length', 'clear', 'lock', 'trk', ...SAMPLE_OPS, ...ARRANGEMENT_OPS, ...FX_OPS, ...SCENE_OPS];
  assert.deepEqual(kinds.filter((k) => !used.has(k)), [], 'an op kind has no row');
  const lockKinds = new Set(ROWS.flatMap((r) => r.ops.filter((o) => o.op === 'lock').map((o) => o.kind)));
  assert.deepEqual(LOCK_KINDS.filter((k) => !lockKinds.has(k)), []);
  const fields = new Set(ROWS.flatMap((r) => r.ops.filter((o) => o.op === 'trk').map((o) => o.field)));
  assert.deepEqual(Object.keys(TRACK_FIELDS).filter((k) => !fields.has(k)), []);
});

test('T8 the compact list keeps one op per cell and the view of the compact list equals the view of the raw list', async () => {
  const src = await project();
  const before = await read(src);
  const raw = [step({ track: 2, step: 6, on: true }), { op: 'vel', scene: 0, pattern: 0, track: 2, step: 6, velocity: 40 }, { op: 'trk', scene: 0, track: 0, field: 'volume', value: 10 }, { op: 'trk', scene: 0, track: 0, field: 'volume', value: 20 }];
  let compact = [];
  for (const o of raw) compact = pushPatternOp(compact, o);
  assert.equal(compact.length, 2);
  assert.deepEqual(strip(scenesWithPatternOps(before.scenes, before.scenes, compact)), strip(scenesWithPatternOps(before.scenes, before.scenes, cleanPatternOps(raw))));
  const a = await editProjectPayload(src, compact, io);
  const b = await editProjectPayload(src, raw, io);
  assert.deepEqual([...a.bytes], [...b.bytes], 'compact and raw lists save the same bytes');
});

test('T8 shrink then regrow a long pattern in one list: the file keeps its extension steps and so does the view', async () => {
  const src = await project();
  const before = await read(src);
  const ops = cleanPatternOps([{ op: 'length', scene: 0, pattern: 2, length: 32 }, { op: 'length', scene: 0, pattern: 2, length: 130 }]);
  const out = await editProjectPayload(src, ops, io);
  assert.equal(out.changed, false, 'the final length equals the stored one');
  const view = scenesWithPatternOps(before.scenes, before.scenes, ops);
  assert.deepEqual(strip(view[0].patterns.find((p) => p.index === 2).extEvents), strip(before.scenes[0].patterns.find((p) => p.index === 2).extEvents));
});

// ── pinned: reader fields the view layer does not recompute (BUG PINNED, cosmetic) ──

test('T8 BUG PINNED: scenesWithPatternOps leaves the per-scene `arrangement` projection and the pad `notEmulated` list as read', async () => {
  const src = await project();
  const before = await read(src);
  const arrOps = cleanPatternOps([{ op: 'arr-delete', row: 0 }]);
  const view = scenesWithPatternOps(before.scenes, before.scenes, arrOps);
  assert.deepEqual(strip(view[0].arrangement), strip(before.scenes[0].arrangement), 'the view keeps the old scene arrangement (arrangementWithOps is the live one)');
  const after = await read((await editProjectPayload(src, arrOps, io)).bytes);
  assert.notDeepEqual(strip(after.scenes[0].arrangement), strip(before.scenes[0].arrangement));
  const insert = INSERT_TYPES[0].id;
  const fxOps = cleanPatternOps([fx(insert, { track: 1 })]);
  assert.deepEqual(strip(scenesWithPatternOps(before.scenes, before.scenes, fxOps)[0].tracks[1].notEmulated), strip(before.scenes[0].tracks[1].notEmulated));
  const saved = await read((await editProjectPayload(src, fxOps, io)).bytes);
  assert.notDeepEqual(strip(saved.scenes[0].tracks[1].notEmulated), strip(before.scenes[0].tracks[1].notEmulated), 'the reader lists the new effect');
});
