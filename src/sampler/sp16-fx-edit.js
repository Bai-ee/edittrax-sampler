// SP-16 FX edit ops: insert FX slots, bus FX, sends, track output routing, bus FX mode.
//
// Same three layers as sp16-pattern-edit.js, whose op list these ops join:
//   1. the ops (`cleanFxOp`, `pushFxOp`): validated against the spec's type table, values clamped to the spec ranges;
//   2. the VIEW layer (`fxWithOps`): the reader's `scene.fx` with the ops laid over it, so the player and the FX page show an edit at once;
//   3. the TREE layer (`applyFxOpsToTree`): the same ops on the lossless ValueTree; only the edited leaves change, every other byte survives.
//
// Slot address: `{ scene, track, slot }` (track 0..15, slot 0..2 = FX1 FX2 FX3) or `{ scene, bus: 'send' | 'master' }`.
// Ops (applied in order, scene = stored zero-based index 0..63):
// { op: 'fx-type', <slot>, type } a type of the spec table or 'Off'; resets the slot's parameters to the spec defaults (a type picked again keeps its
// values)
// { op: 'fx-param', <slot>, type, param, value } `type` = the type the parameter belongs to; param 'p0'..'p11' (integer, clamped to the spec range),
// 'bSync' (bool), 'bType1' / 'bType2' (enum string)
//   { op: 'fx-bypass',   <slot>, on }
//   { op: 'fx-send',     scene, track, amount }           SendData.sendAmount 0..127
//   { op: 'fx-out',      scene, track, out }              TrackRoutingData assignableOutCh, one of the scene's assignMode list
//   { op: 'fx-bus-mode', scene, mode }                    'SEND' | 'MASTER': RoutingData.effectMode
//   { op: 'fx-bus-both', on }                             ProjectData.sp16BusFx = "BOTH" (EMBER16; stock plays one bus effect)
// { op: 'fx-project', key, value } ProjectData master leaves (stock): sendTrackVolume (send return) / masterVolume 0..127, bSoftLimitter bool
// UNVERIFIED (reported in `unverified`, none of it proven on hardware): 'fx3' (the EMBER FX3 slot InsertFx2 written), 'ember-fx' (a page 2 effect
// type, stock 1.60 shows NONE),
// 'bus-fx' (the Sp16BusFx child node), 'fx-both' (sp16BusFx BOTH), 'fx-defaults' (a type whose stock defaults the spec marks UNVERIFIED: Distortion, LoFi).
// NOT done: the stock rule that a type change clears the slot's step locks (the vendored step codec has no FX lock lanes yet).
import {
  getNode, setVar, removeVar, insertChild, removeChild, makeNode, V,
} from './ember/prj/valuetree.mjs';
import { sceneNodeName, parseNodeName } from './ember/scene/banks.mjs';
import { STEP_BYTES, stepFromBytes, unpackParam, NO_LOCK } from './ember/pattern/step-word.mjs';
import { STOCK_STEPS, unpackExtension } from './ember/pattern/long-pattern.mjs';
import { Sp16PatternEditError } from './sp16-edit-error.js';
import {
  fxSpec, decodeSlot, outList, busModeLeaf, PROJECT_FX,
} from './sp16-fx.js';
import { isFxOp, applySlotOp } from './sp16-fx-ops.js';

export { FX_OPS, isFxOp, cleanFxOp, pushFxOp, applySlotOp } from './sp16-fx-ops.js';
export { fxWithOps } from './sp16-fx-view.js';

// ── 4. the tree layer ───────────────────────────────────────────────────────

const varReader = (node) => (name) => node.props.find((p) => p.name === name)?.var;
const sameVar = (v, type, value) => !!v && v.type === type && v.value === value;
const scenePath = (scene) => `ProjectData/${sceneNodeName(scene)}`;

function pairsVar(old, names, x) {
  const items = [];
  for (let i = 0; i < 6; i += 1) {
    const prev = old?.type === 'array' ? old.value[i] : undefined;
    const pn = prev?.type === 'array' ? prev.value[0] : undefined;
    const px = prev?.type === 'array' ? prev.value[1] : undefined;
    const sameName = pn?.type === 'string' && pn.value === names[i];
    const sameX = px?.type === 'double' && Object.is(px.value, x[i]);
    items.push(sameName && sameX ? prev : V.array([V.string(names[i]), V.double(x[i])]));
  }
  return V.array(items);
}

/** Writes state `st` over node `node` (at `path`) leaf by leaf; only a leaf that differs is touched. Returns true when anything changed. */
function writeSlotLeaves(root, path, node, st, orig) {
  let touched = false;
  const g = varReader(node);
  const put = (name, v) => { setVar(root, path, name, v); touched = true; };
  if (!sameVar(g('effectType'), 'string', st.type)) put('effectType', V.string(st.type));
  if ((g('bBypass') || st.bypass) && !sameVar(g('bBypass'), 'bool', st.bypass)) put('bBypass', V.bool(st.bypass));
  if ((g('bSync') || st.sync) && !sameVar(g('bSync'), 'bool', st.sync)) put('bSync', V.bool(st.sync));
  if ((g('bType1') || st.t1 !== 'FilterTypeOff') && !sameVar(g('bType1'), 'string', st.t1)) put('bType1', V.string(st.t1));
  if ((g('bType2') || st.t2 !== 'FilterTypeOff') && !sameVar(g('bType2'), 'string', st.t2)) put('bType2', V.string(st.t2));
  const oldParams = g('params');
  const pv = pairsVar(oldParams, st.names, st.x);
  if (!oldParams || oldParams.type !== 'array' || oldParams.value.length !== 6 || pv.value.some((it, i) => it !== oldParams.value[i])) put('params', pv);
  const changed = st.x.slice(6).map((v, i) => !Object.is(v, orig.x[6 + i]));
  if (changed.some(Boolean)) { // sp16Params[i] = positional parameter 6 + i: extended with 0.0 as needed, an existing longer list keeps its tail
    const cur = g('sp16Params');
    const curLen = cur?.type === 'array' ? cur.value.length : 0;
    const top = Math.max(curLen, 1 + st.x.slice(6).findLastIndex((v, i) => v !== 0 || changed[i]));
    const items = Array.from({ length: top }, (_, i) => {
      const prev = cur?.type === 'array' ? cur.value[i] : undefined;
      return prev?.type === 'double' && Object.is(prev.value, st.x[6 + i]) ? prev : V.double(st.x[6 + i]);
    });
    put('sp16Params', V.array(items));
  }
  return touched;
}

function newSlotNode(type, st) {
  const props = {
    effectType: V.string(st.type), bSync: V.bool(st.sync), bBypass: V.bool(st.bypass), bType1: V.string(st.t1), bType2: V.string(st.t2),
      params: pairsVar(null, st.names, st.x),
  };
  if (st.x.slice(6).some((v) => v !== 0)) {
    const top = 1 + st.x.slice(6).findLastIndex((v) => v !== 0);
    props.sp16Params = V.array(st.x.slice(6, 6 + top).map((v) => V.double(v)));
  }
  return makeNode(type, props);
}

const modeOf = (track) => {
  const g = varReader(track);
  return { mode: g('trackMode')?.value, instrument: g('instrument')?.value };
};

function assertSampleTrack(track, label, fail) {
  const { mode, instrument } = modeOf(track);
  if (/midi|plugin/i.test(String(mode ?? '')) || /midi/i.test(String(instrument ?? ''))) throw fail(
    `${label} is a MIDI or PLUGIN track: it has no FX, SEND or OUT ASSIGN here`);
}

const LOCK_WORDS = [26, 37]; // step words 26..37: the parameter lock lanes of the step record (a type change clears them on stock; we refuse instead)

/**
 * True when any step of `track` in any pattern of the scene node holds an FX lock in words 26..37 (Steps and sp16appSteps): a word whose 22-bit value
 * is not NO_LOCK. The id byte is not compared: real unit files keep other id bytes in these lanes (0x3F800005..0A on every unlocked step of 270 files),
 * so comparing whole words to our blank template refused every type change on a real project.
 */
export async function trackHasFxLocks(sceneNode, track, inflate) {
  const locked = (words) => { for (let w = LOCK_WORDS[0]; w <= LOCK_WORDS[1]; w += 1) if (unpackParam(words[w]).value !== NO_LOCK) return true; return false; };
  for (const pat of sceneNode.children.filter((c) => parseNodeName(c.type)?.kind === 'pattern')) {
    const steps = pat.props.find((p) => p.name === 'Steps')?.var;
    if (steps?.type === 'binary') {
      const raw = Uint8Array.from(await inflate(steps.value));
      if (raw.byteLength >= (track + 1) * STOCK_STEPS * STEP_BYTES) for (let k = 0; k < STOCK_STEPS; k += 1) if (locked(stepFromBytes(raw,
        (track * STOCK_STEPS + k) * STEP_BYTES))) return true;
    }
    const extVar = pat.props.find((p) => p.name === 'sp16appSteps')?.var;
    if (extVar?.type === 'binary') {
      const ext = unpackExtension(Uint8Array.from(await inflate(extVar.value)));
      if (ext) for (let k = 0; k < ext.n; k += 1) if (locked(ext.tracks[track][k])) return true;
    }
  }
  return false;
}

/**
 * Applies the FX ops to a parsed ValueTree (setVar only on the edited leaves; an op that changes nothing leaves the tree untouched).
 * Returns { fx: n slots / leaves edited, unverified: ['fx3' | 'ember-fx' | 'bus-fx' | 'fx-both' | 'fx-defaults'] }.
 */
export async function applyFxOpsToTree(root, rawOps, { inflate } = {}) {
  const ops = rawOps.filter(isFxOp);
  const indexOf = new Map(rawOps.map((o, i) => [o, i]));
  // one refused op: the client drops it, the rest of the list stands
  const fail = (message, op) => Object.assign(new Sp16PatternEditError('FX_REFUSED', message), { opIndex: indexOf.get(op ?? cur) });
  let cur = null;
  const flags = new Set();
  let edited = 0;
  // 1. slot ops: one state per slot, ops folded in order, flushed once.
  const slots = new Map();
  const slotFor = (op) => {
    const key = op.bus ? `${op.scene}:b:${op.bus}` : `${op.scene}:${op.track}:${op.slot}`;
    if (slots.has(key)) return slots.get(key);
    const sp = scenePath(op.scene);
    if (!getNode(root, sp)) throw new Sp16PatternEditError('SCENE_MISSING', `scene ${op.scene + 1} is not in this project`);
    let entry;
    if (op.bus) {
      const path = `${sp}/${op.bus === 'send' ? 'SendFx' : 'MasterFx'}`;
      const node = getNode(root, path);
      if (!node) throw new Sp16PatternEditError('UNSUPPORTED', `scene ${op.scene + 1} has no ${op.bus === 'send' ? 'SendFx' : 'MasterFx'}`);
      const child = node.children.find((c) => c.type === 'Sp16BusFx') || null;
      const orig = decodeSlot(varReader(node), 'bus', child ? varReader(child) : null);
      entry = { kind: 'bus', path, node, child, track: 0, orig, st: orig, label: `scene ${op.scene + 1} ${op.bus.toUpperCase()}`, op };
    } else {
      const tp = `${sp}/TrackData${op.track}`;
      const track = getNode(root, tp);
      if (!track) throw new Sp16PatternEditError('UNSUPPORTED', `scene ${op.scene + 1} has no TrackData${op.track}`);
      assertSampleTrack(track, `track ${op.track + 1}`, (m) => fail(m, op));
      const path = `${tp}/InsertFx${op.slot}`;
      const node = getNode(root, path);
      if (!node && op.slot < 2) throw new Sp16PatternEditError('UNSUPPORTED', `scene ${op.scene + 1} track ${op.track + 1} has no InsertFx${op.slot}`);
      const orig = decodeSlot(node ? varReader(node) : null, 'insert', null);
      entry = { kind: 'insert', path, node, trackPath: tp, trackNode: track, track: op.track, orig, st: orig,
        label: `scene ${op.scene + 1} track ${op.track + 1} FX${op.slot + 1}`, op };
    }
    slots.set(key, entry);
    return entry;
  };
  for (const op of ops) {
    cur = op;
    if (op.op === 'fx-type' || op.op === 'fx-param' || op.op === 'fx-bypass') {
      const e = slotFor(op);
      if (op.op === 'fx-type' && op.type !== e.st.type && e.kind === 'insert' && op.slot < 2 && inflate && await trackHasFxLocks(getNode(root, scenePath(op.scene)), op.track, inflate)) {
        throw fail(`TRACK ${op.track + 1} HAS FX STEP LOCKS: CLEAR THEM BEFORE CHANGING THE EFFECT TYPE`, op);
      }
      const next = applySlotOp(e.st, op, e.kind, e.track);
      if (!next) throw fail(`${e.label} does not hold ${op.type} now: change its type first`, op);
      e.st = next;
    }
  }
  for (const e of slots.values()) {
    const { st, orig } = e;
    if (st === orig) continue;
    const spec = st.type === 'Off' ? null : fxSpec(st.type, e.kind === 'bus' && st.child ? 'insert' : e.kind);
    let touched = false;
    if (e.kind === 'insert') {
      if (e.node) touched = writeSlotLeaves(root, e.path, e.node, st, orig);
      else if (st.type !== 'Off' || st.bypass) { // FX3 (InsertFx2) is created on its first edit, right after InsertFx1
        const at = e.trackNode.children.findIndex((c) => c.type === 'InsertFx1');
        insertChild(root, e.trackPath, newSlotNode('InsertFx2', st), at < 0 ? undefined : at + 1);
        touched = true;
      }
      if (touched && e.op.slot === 2) flags.add('fx3');
    } else if (st.child) {
      // Page 2 type on a bus: the parent stays "Off", the child Sp16BusFx (insert shape) holds the type.
      if (varReader(e.node)('effectType')?.value !== 'Off') { setVar(root, e.path, 'effectType', V.string('Off')); touched = true; }
      if (e.child) touched = writeSlotLeaves(root, `${e.path}/Sp16BusFx`, e.child, st,
        orig.child ? orig : decodeSlot(varReader(e.child), 'insert', null)) || touched;
      else { insertChild(root, e.path, newSlotNode('Sp16BusFx', st)); touched = true; }
      flags.add('bus-fx');
    } else {
      // Off from a child slot: the parent is Off already, leave its leaves alone
      if (!(orig.child && st.type === 'Off')) touched = writeSlotLeaves(root, e.path, e.node, st, orig.child ? decodeSlot(varReader(e.node), 'bus', null) : orig);
      if (e.child) { removeChild(root, `${e.path}/Sp16BusFx`); touched = true; } // picking a bank type (or Off) removes the child
    }
    if (touched) {
      edited += 1;
      if (spec?.ember || (e.kind === 'bus' && st.child)) flags.add('ember-fx');
      if (spec?.defaultsUnverified || (spec?.id === 'FxType_LoFi' && st.t1 !== orig.t1)) flags.add('fx-defaults');
    }
  }
  // 2. sends, outputs, bus mode, BOTH.
  for (const op of ops) {
    cur = op;
    if (op.op === 'fx-send') {
      const sp = scenePath(op.scene);
      const trackNode = getNode(root, `${sp}/TrackData${op.track}`);
      if (trackNode) assertSampleTrack(trackNode, `track ${op.track + 1}`, (m) => fail(m, op));
      const path = `${sp}/TrackData${op.track}/SendData`;
      const node = getNode(root, path);
      if (!node) throw new Sp16PatternEditError(getNode(root, sp) ? 'UNSUPPORTED' : 'SCENE_MISSING',
        `scene ${op.scene + 1} track ${op.track + 1} has no SendData`);
      const cur = varReader(node)('sendAmount');
      if (cur && cur.type !== 'int') throw new Sp16PatternEditError('UNSUPPORTED', 'sendAmount is not an integer');
      if (!sameVar(cur, 'int', op.amount)) { setVar(root, path, 'sendAmount', V.int(op.amount)); edited += 1; }
    } else if (op.op === 'fx-out') {
      const sp = scenePath(op.scene);
      const routing = getNode(root, `${sp}/RoutingData`);
      if (!routing) throw new Sp16PatternEditError(getNode(root, sp) ? 'UNSUPPORTED' : 'SCENE_MISSING', `scene ${op.scene + 1} has no RoutingData`);
      assertSampleTrack(getNode(root, `${sp}/TrackData${op.track}`) || makeNode('x'), `track ${op.track + 1}`, (m) => fail(m, op));
      const list = outList(varReader(routing)('assignMode')?.value);
      if (!list) throw new Sp16PatternEditError('UNSUPPORTED', `scene ${op.scene + 1} has an unknown assign mode`);
      if (!list.includes(op.out)) throw fail(`${op.out.replace('AssignTo', 'OUT ')} is not available in the scene's assign mode`);
      const path = `${sp}/RoutingData/TrackRoutingData${op.track}`;
      const node = getNode(root, path);
      if (!node) throw new Sp16PatternEditError('UNSUPPORTED', `scene ${op.scene + 1} has no TrackRoutingData${op.track}`);
      if (!sameVar(varReader(node)('assignableOutCh'), 'string', op.out)) { setVar(root, path, 'assignableOutCh', V.string(op.out)); edited += 1; }
    } else if (op.op === 'fx-bus-mode') {
      const sp = scenePath(op.scene);
      const routing = getNode(root, `${sp}/RoutingData`);
      if (!routing) throw new Sp16PatternEditError(getNode(root, sp) ? 'UNSUPPORTED' : 'SCENE_MISSING', `scene ${op.scene + 1} has no RoutingData`);
      const leaf = busModeLeaf(op.mode);
      if (!sameVar(varReader(routing)('effectMode'), 'string', leaf)) { setVar(root, `${sp}/RoutingData`, 'effectMode', V.string(leaf)); edited += 1; }
    }
  }
  const both = ops.findLast((o) => o.op === 'fx-bus-both');
  if (both) {
    const cur = varReader(getNode(root, 'ProjectData'))('sp16BusFx');
    if (both.on) {
      if (!sameVar(cur, 'string', 'BOTH')) { setVar(root, 'ProjectData', 'sp16BusFx', V.string('BOTH')); edited += 1; }
      flags.add('fx-both');
    } else if (cur && removeVar(root, 'ProjectData', 'sp16BusFx')) edited += 1;
  }
  // 3. project master leaves (last op per key wins; the leaf keeps its stored type; an int leaf stays int).
  const projDone = new Set();
  for (const op of [...ops].reverse()) {
    if (op.op !== 'fx-project' || projDone.has(op.key)) continue;
    projDone.add(op.key);
    const def = PROJECT_FX.find((d) => d.leaf === op.key);
    const cur = varReader(getNode(root, 'ProjectData'))(op.key);
    if (def.kind === 'bool') {
      if (!sameVar(cur, 'bool', op.value)) { setVar(root, 'ProjectData', op.key, V.bool(op.value)); edited += 1; }
    } else {
      const type = cur?.type === 'double' ? 'double' : 'int';
      if (!sameVar(cur, type, op.value)) { setVar(root, 'ProjectData', op.key, type === 'double' ? V.double(op.value) : V.int(op.value)); edited += 1; }
    }
  }
  return { fx: edited, unverified: [...flags] };
}
