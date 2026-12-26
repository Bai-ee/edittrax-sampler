// Loop Studio: the FX edit ops (layer 1) and the slot state machine they share with the view and tree layers.

import { MAX_SCENES } from './ember/scene/banks.mjs';
import { bad, isInt } from './sp16-edit-error.js';
import {
  fxSpec, paramList, defaultSlot, encodeValue, decodeValue, clampInt, BUS_CHILD_IDS, POS_MAX, FX_SLOT_COUNT, PROJECT_FX, ALL_OUTS, SEND_MAX,
} from './sp16-fx.js';

export const FX_OPS = Object.freeze(['fx-type', 'fx-param', 'fx-bypass', 'fx-send', 'fx-out', 'fx-bus-mode', 'fx-bus-both', 'fx-project']);
export const isSceneless = (o) => o.op === 'fx-bus-both' || o.op === 'fx-project';
export const isFxOp = (o) => !!o && FX_OPS.includes(o.op);

// ── 1. the ops ──────────────────────────────────────────────────────────────

/** `{ scene, track, slot }` | `{ scene, bus }` out of a raw op. */
function cleanWhere(raw) {
  if (!isInt(raw.scene, 0, MAX_SCENES - 1)) throw bad(`scene must be 0-${MAX_SCENES - 1}`);
  if (raw.bus !== undefined) {
    if (raw.bus !== 'send' && raw.bus !== 'master') throw bad('bus must be send or master');
    return { scene: raw.scene, bus: raw.bus };
  }
  if (!isInt(raw.track, 0, 15)) throw bad('track must be 0-15');
  if (!isInt(raw.slot, 0, FX_SLOT_COUNT - 1)) throw bad('slot must be 0-2');
  return { scene: raw.scene, track: raw.track, slot: raw.slot };
}

const kindOf = (where) => (where.bus ? 'bus' : 'insert');

/** Validates and normalises one FX op (drops unknown keys, clamps values). Throws BAD_EDIT. */
export function cleanFxOp(raw) {
  const { op } = raw;
  if (op === 'fx-bus-both') {
    if (typeof raw.on !== 'boolean') throw bad('on must be true or false');
    return { op, on: raw.on };
  }
  if (op === 'fx-project') {
    const def = PROJECT_FX.find((d) => d.leaf === raw.key);
    if (!def) throw bad(`unknown project setting "${String(raw.key).slice(0, 24)}"`);
    if (def.kind === 'bool') {
      if (typeof raw.value !== 'boolean') throw bad('value must be true or false');
      return { op, key: def.leaf, value: raw.value };
    }
    if (!Number.isFinite(raw.value)) throw bad('value must be a number');
    return { op, key: def.leaf, value: clampInt(raw.value, def.min, def.max) };
  }
  if (!isInt(raw.scene, 0, MAX_SCENES - 1)) throw bad(`scene must be 0-${MAX_SCENES - 1}`);
  if (op === 'fx-send') {
    if (!isInt(raw.track, 0, 15)) throw bad('track must be 0-15');
    if (!Number.isFinite(raw.amount)) throw bad('send amount must be a number');
    return { op, scene: raw.scene, track: raw.track, amount: clampInt(raw.amount, 0, SEND_MAX) };
  }
  if (op === 'fx-out') {
    if (!isInt(raw.track, 0, 15)) throw bad('track must be 0-15');
    if (!ALL_OUTS.includes(raw.out)) throw bad('unknown output assignment');
    return { op, scene: raw.scene, track: raw.track, out: raw.out };
  }
  if (op === 'fx-bus-mode') {
    if (raw.mode !== 'SEND' && raw.mode !== 'MASTER') throw bad('bus mode must be SEND or MASTER');
    return { op, scene: raw.scene, mode: raw.mode };
  }
  const where = cleanWhere(raw);
  if (op === 'fx-bypass') {
    if (typeof raw.on !== 'boolean') throw bad('on must be true or false');
    return { op, ...where, on: raw.on };
  }
  if (op === 'fx-type') {
    if (raw.type !== 'Off' && !fxSpec(raw.type, kindOf(where))) throw bad(`unknown effect type "${String(raw.type).slice(0, 24)}"`);
    return { op, ...where, type: raw.type };
  }
  if (op !== 'fx-param') throw bad(`unknown edit "${String(op).slice(0, 12)}"`);
  const spec = fxSpec(raw.type, kindOf(where));
  if (!spec) throw bad(`unknown effect type "${String(raw.type).slice(0, 24)}"`);
  const param = paramList(spec).find((p) => p.key === raw.param);
  if (!param) throw bad(`${spec.label} has no parameter "${String(raw.param).slice(0, 12)}"`);
  const base = { op, ...where, type: spec.id, param: param.key };
  if (param.kind === 'bool') {
    if (typeof raw.value !== 'boolean') throw bad('value must be true or false');
    return { ...base, value: raw.value };
  }
  if (param.kind === 'enum') {
    if (!param.values.includes(raw.value)) throw bad(`${param.label} has no value "${String(raw.value).slice(0, 24)}"`);
    return { ...base, value: raw.value };
  }
  if (!Number.isFinite(raw.value)) throw bad('value must be a number');
  return { ...base, value: clampInt(raw.value, param.min, param.max) };
}

const sameSlot = (a, b) => a.scene === b.scene && a.track === b.track && a.slot === b.slot && a.bus === b.bus;

/**
 * Adds one cleaned FX op to an op list and keeps it small: a type op replaces every earlier type / param op of its slot (the slot starts from the new
 * type's defaults), a param op replaces the earlier one of the same parameter, bypass / send / out / mode replace their own earlier op. Returns a new list.
 */
export function pushFxOp(ops, op) {
  if (op.op === 'fx-type') return [...ops.filter((o) => !((o.op === 'fx-type' || o.op === 'fx-param') && sameSlot(o, op))), op];
  if (op.op === 'fx-param') return [...ops.filter((o) => !(o.op === 'fx-param' && sameSlot(o, op) && o.type === op.type && o.param === op.param)), op];
  if (op.op === 'fx-bypass') return [...ops.filter((o) => !(o.op === 'fx-bypass' && sameSlot(o, op))), op];
  if (op.op === 'fx-send' || op.op === 'fx-out') return [...ops.filter((o) => !(o.op === op.op && o.scene === op.scene && o.track === op.track)), op];
  if (op.op === 'fx-bus-mode') return [...ops.filter((o) => !(o.op === 'fx-bus-mode' && o.scene === op.scene)), op];
  if (op.op === 'fx-project') return [...ops.filter((o) => !(o.op === 'fx-project' && o.key === op.key)), op];
  return [...ops.filter((o) => o.op !== 'fx-bus-both'), op];
}

// ── 2. the slot state machine (shared by the view and the tree layer) ───────

const spec1 = (type, kind) => (type === 'Off' ? null : fxSpec(type, kind));
const namesFor = (spec) => (spec?.names ? [...spec.names] : Array(6).fill('None'));

/**
 * One op on one slot state (the shape of `decodeSlot`). Returns the new state, the SAME object when nothing changes, or null when the op names a type
 * the slot does not hold (the view ignores that; the tree layer reports BAD_EDIT).
 */
export function applySlotOp(slot, op, kind, track = 0) {
  if (op.op === 'fx-bypass') return slot.bypass === op.on && slot.exists ? slot : { ...slot, exists: true, bypass: op.on };
  if (op.op === 'fx-type') {
    if (op.type === slot.type) return slot;
    if (op.type === 'Off') return { ...slot, exists: slot.exists, type: 'Off', child: false, values: Array(POS_MAX).fill(null), known: true };
    const spec = fxSpec(op.type, kind);
    const d = defaultSlot(spec, track);
    return {
      exists: true, type: op.type, bypass: slot.bypass, sync: d.sync, t1: d.t1, t2: d.t2, x: d.x, names: namesFor(spec), known: true,
      values: d.x.map((xv, i) => (spec.pos[i] ? decodeValue(spec.pos[i], xv) : null)), child: kind === 'bus' && BUS_CHILD_IDS.has(op.type),
    };
  }
  if (op.type !== slot.type) return null;
  const spec = spec1(slot.type, slot.child ? 'insert' : kind);
  if (!spec) return null;
  const param = paramList(spec).find((p) => p.key === op.param);
  if (!param) return null;
  if (param.kind === 'bool') return slot.sync === op.value ? slot : { ...slot, sync: op.value };
  if (param.kind === 'enum') {
    const key = op.param === 'bType1' ? 't1' : 't2';
    return slot[key] === op.value ? slot : { ...slot, [key]: op.value };
  }
  const x = encodeValue(param, op.value);
  if (Object.is(slot.x[param.index], x)) return slot;
  const nx = [...slot.x]; nx[param.index] = x;
  const values = [...slot.values]; values[param.index] = decodeValue(param, x);
  return { ...slot, x: nx, values };
}
