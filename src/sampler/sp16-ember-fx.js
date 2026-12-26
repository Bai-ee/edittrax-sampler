// SP-16 preview, EMBER view: the sound pages' FX logic (FX1-FX3 tiles, MASTER/SEND FX). Pure: it only builds ops and dock cells.
// Every op is one of the ops in sp16-fx-edit.js (fx-type, fx-param, fx-bypass, fx-bus-mode, fx-bus-both); nothing here writes project data.
import {
  fxSpec, paramList, typeList, typeLabel, valueText, enumText, clampInt, isEmberType, approxText, slotName, busModeOf, BUS_MODES,
} from './sp16-fx.js';
import { fxSyncValueText, syncStepValue } from './sp16-fx-sync.js';

/** The sound pages on the EMBER nav stack and the TRACK MENU tile that opens each. */
const SOUND_PAGES = ['fx1', 'fx2', 'fx3', 'mixer', 'busfx', 'output', 'playback', 'amp', 'lfo', 'tracksetting'];
export const TILE_PAGES = {
  fx1: 'fx1', fx2: 'fx2', fx3: 'fx3', mixer: 'mixer', playback: 'playback', 'amp-envelope': 'amp', lfo: 'lfo',
};
export const isSoundPage = (page) => SOUND_PAGES.includes(page);
/** The slot key (what useSp16FxPage calls slotKey) an FX page edits: 0..2 for an insert page, 'send' | 'master' for the bus page. */
export const INSERT_PAGE_SLOT = { fx1: 0, fx2: 1, fx3: 2 };
const FX_KNOBS = 6; // knobs per dock page; SHIFT shows the next six when a type has more
const COARSE_RATIO = 50; // a coarse turn is 1/50 of the range (same rule as the classic FX page)

/** Where an op lands: an insert slot of a track, or a bus. */
export const whereOf = (slotKey, scene, track) => (typeof slotKey === 'number' ? { scene, track, slot: slotKey } : { scene, bus: slotKey });
export const kindOfKey = (slotKey) => (typeof slotKey === 'number' ? 'insert' : 'bus');

/** The spec of the type a slot holds, or null (Off, unknown). A bus child (page 2 type on a bus) uses its insert layout. */
export const specOfSlot = (slot,
  slotKey) => (slot && slot.type !== 'Off' && slot.known !== false ? fxSpec(slot.type, slot.child ? 'insert' : kindOfKey(slotKey)) : null);

/** The next value of a parameter after `delta` coarse steps (`fine`: steps of 1). Enums wrap, booleans toggle, positional values clamp to the spec range. */
export function nextParamValue(param, slot, delta, fine = false) {
  if (param.kind === 'bool') return !slot.sync;
  if (param.kind === 'enum') {
    const cur = param.key === 'bType1' ? slot.t1 : slot.t2;
    const at = Math.max(0, param.values.indexOf(cur));
    return param.values[(at + delta + param.values.length) % param.values.length];
  }
  const synced = syncStepValue(param, slot, delta); // SYNC ON TIME / RATE: one note value per step
  if (synced !== null) return synced;
  const cur = Number.isFinite(slot.values[param.index]) ? slot.values[param.index] : param.def;
  const coarse = Math.max(1, Math.round((param.max - param.min) / COARSE_RATIO));
  return clampInt(cur + delta * (fine ? 1 : coarse), param.min, param.max);
}

export const paramOp = (where, slot, param, value) => ({ op: 'fx-param', ...where, type: slot.type, param: param.key, value });
export const typeOp = (where, type) => ({ op: 'fx-type', ...where, type });
export const bypassOp = (where, on) => ({ op: 'fx-bypass', ...where, on });

/** The text a dock cell shows for positional parameter `param` of `slot`. */
export const paramText = (param,
  slot) => (param.kind === 'pos' ? fxSyncValueText(slot, param.index, { short: true }) : null) ?? valueText(param, slot.values[param.index]);

/** Option chips of a slot (the bSync / bType1 / bType2 parameters): { key, label, text }. */
export function optionChips(spec, slot) {
  return paramList(spec).filter((p) => p.kind !== 'pos').map((p) => ({
    key: p.key,
    label: p.label,
    text: p.kind === 'bool' ? (slot.sync ? 'ON' : 'OFF') : enumText(p.key === 'bType1' ? slot.t1 : slot.t2),
  }));
}

/**
 * The six dock cells of an FX page. `turn(delta)` calls `onParam(param, delta)`; a cell with no named parameter, or any cell while the slot is
 * Off / unknown / on a MIDI track (`enabled` false), has no turn and is drawn dim. SHIFT shows parameters 7-12 of a type that has them.
 */
export function fxDockCells({
  slot, slotKey, shift = false, enabled = true, onParam,
}) {
  const spec = enabled ? specOfSlot(slot, slotKey) : null;
  const base = shift && spec && spec.pos.length > FX_KNOBS ? FX_KNOBS : 0;
  const named = spec ? paramList(spec) : [];
  return Array.from({ length: FX_KNOBS }, (_, k) => {
    const index = base + k;
    const param = named.find((p) => p.kind === 'pos' && p.index === index);
    if (!param) return { id: `fx-knob-${k + 1}`, label: '--', short: '--', text: '--', ratio: null, lockable: false, turn: null };
    return {
      id: `fx-knob-${k + 1}`,
      label: param.name,
      short: param.name.length > 7 ? param.name.slice(0, 7) : param.name,
      text: paramText(param, slot),
      ratio: (slot.values[param.index] - param.min) / (param.max - param.min),
      lockable: false,
      turn: onParam ? (delta) => onParam(param, delta) : null,
    };
  });
}

/** The dock tab text for an FX page, for example "TRACK 3 FX2 CHORUS". */
export function fxTabText(slotKey, slot, track) {
  const where = typeof slotKey === 'number' ? `TRACK ${track + 1} ${slotName(slotKey)}` : slotName(slotKey);
  return slot && slot.type !== 'Off' ? `${where} ${typeLabel(slot.type, slot.child ? 'insert' : kindOfKey(slotKey))}` : `${where} OFF`;
}

/** What the page tells the user about a type: whether the preview plays it and whether stock firmware shows it. */
export function fxNotes(slot, slotKey) {
  if (!slot || slot.type === 'Off') return [];
  const kind = slot.child ? 'insert' : kindOfKey(slotKey);
  const out = [];
  out.push(slot.known === false ? 'UNKNOWN TYPE: NOT EDITABLE' : (approxText(slot.type, kind) === 'APPROX' ? 'PREVIEW PLAYS AN APPROXIMATION' : 'PREVIEW PASSES THIS EFFECT THROUGH'));
  if (isEmberType(slot.type, kindOfKey(slotKey))) out.push('EMBER16 ONLY');
  return out;
}

/** The two picker pages for a slot kind: page 1 = Off plus stock effects, page 2 = EMBER16 effects (marked +). Every id is a type the writer can store. */
export function pickerPages(kind) {
  const ids = typeList(kind);
  const entry = (id) => ({ id, label: typeLabel(id, kind), plus: id !== 'Off' && isEmberType(id, kind) });
  const all = ids.map(entry);
  return [all.filter((e) => !e.plus), all.filter((e) => e.plus)];
}

/** Which picker page (0 or 1) holds `type`. */
export const pickerPageOf = (kind, type) => (pickerPages(kind)[1].some((e) => e.id === type) ? 1 : 0);

/** The text of the bus FX state on the MIXER's FX SETTING button: MODE, and TYPE ("S: x M: y" when BOTH). */
export function busSummary(fx) {
  if (!fx) return { mode: '--', type: '--' };
  const mode = busModeOf(fx);
  const t = (s) => (s && s.type !== 'Off' ? typeLabel(s.type, s.child ? 'insert' : 'bus') : 'OFF');
  if (mode === 'BOTH') return { mode, type: `S: ${t(fx.send)} M: ${t(fx.master)}` };
  return { mode, type: t(mode === 'MASTER' ? fx.master : fx.send) };
}

/** The ops that move the bus FX to `mode` (SEND, MASTER, BOTH), in the order the preview pushes them. */
export function busModeOps(fx, scene, mode) {
  if (!BUS_MODES.includes(mode)) return [];
  if (mode === 'BOTH') return [{ op: 'fx-bus-both', on: true }];
  const ops = [{ op: 'fx-bus-mode', scene, mode }];
  if (fx?.busBoth) ops.push({ op: 'fx-bus-both', on: false });
  return ops;
}

/** The next bus mode after `delta` (wraps SEND, MASTER, BOTH). */
export const nextBusMode = (fx, delta = 1) => BUS_MODES[(BUS_MODES.indexOf(busModeOf(fx)) + delta + BUS_MODES.length) % BUS_MODES.length];
