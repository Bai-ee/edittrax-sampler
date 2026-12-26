// SP-16 FX: every parameter of every insert and bus type changes what the preview builds (node graph or parameter values), so a knob turn is heard.
// The few stored-only parameters are listed here on purpose (STORED_ONLY) and in the hardware check list. Mock context only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { INSERT_TYPES, BUS_TYPES, paramList, defaultSlot, decodeValue, fxSpec } from '../sp16-fx.js';
import { buildFxUnit } from '../sp16-fx-play.js';
import { fxMockCtx, dumpGraph } from './fixtures/fx-graph-dump.mjs';
import { encodeValue } from '../sp16-fx.js';

/** Parameters the preview stores but cannot play (why: see the builder comments). Key `type:param`. */
const STORED_ONLY = new Set([
  'FxType_MultiModeFilter:p3', // GLIDE: an edit rebuilds the strip, there is no running cutoff to glide
  'FxType_Ducker:bSync', // what the unit syncs is unknown
]);

function slotFor(spec, kind, track = 0) {
  const d = defaultSlot(spec, track);
  return {
    exists: true, type: spec.id, bypass: false, sync: d.sync, t1: d.t1, t2: d.t2, x: d.x, known: true, child: kind === 'bus' && !spec.bus && !['Chorus', 'Flanger', 'FxType_2BandEQ', 'FxType_MultiModeFilter', 'FxType_LoFi', 'FxType_Compressor', 'FxType_Distortion', 'FxType_Phaser'].includes(spec.id),
    values: d.x.map((xv, i) => (spec.pos[i] ? decodeValue(spec.pos[i], xv) : null)),
  };
}
function withParam(slot, p, value) {
  if (p.kind === 'bool') return { ...slot, sync: value };
  if (p.kind === 'enum') return { ...slot, [p.key === 'bType1' ? 't1' : 't2']: value };
  const x = [...slot.x]; x[p.index] = encodeValue(p, value);
  const values = [...slot.values]; values[p.index] = value;
  return { ...slot, x, values };
}
const ctxRich = () => { const c = fxMockCtx(); c.createIIRFilter = (ff, fb) => { const n = c.createGain(); n.kind = 'iir'; n.type = `${ff.map((v) => v.toFixed(6))}|${fb.map((v) => v.toFixed(6))}`; return n; }; return c; };
const bufIds = new WeakMap(); let nextBuf = 0;
const bufId = (b) => { if (!bufIds.has(b)) bufIds.set(b, (nextBuf += 1)); return bufIds.get(b); };
/** The graph as text, plus which impulse buffer each convolver got (the reverb DAMP changes the buffer content, not its size). */
const graph = (st, kind) => {
  const ctx = ctxRich(); const key = ctx.createGain(); const from = ctx.made.length;
  buildFxUnit(ctx, st, kind, { bpm: 120, keyOf: () => key });
  return JSON.stringify(dumpGraph(ctx.made, from)) + ctx.made.slice(from).filter((n) => n.buffer).map((n) => `#${bufId(n.buffer)}`).join('');
};

/** Values to try per parameter (other than the default): both ends and the middle; enums every value; bools both. */
function tries(p, slot) {
  if (p.kind === 'bool') return [!slot.sync];
  if (p.kind === 'enum') return p.values.filter((v) => v !== (p.key === 'bType1' ? slot.t1 : slot.t2));
  return [p.min, Math.round((p.min + p.max) / 2), p.max].filter((v) => v !== slot.values[p.index]);
}

function check(spec, kind) {
  const base = slotFor(spec, kind);
  // a base where every parameter can act: mixes up, depths up, a sweeping filter type, a source for the Ducker
  let st = base;
  for (const p of paramList(spec)) {
    if (p.kind === 'pos' && /MIX|DEPTH|WIDTH|DRIVE|FDBK|SENS|RANGE/.test(p.name) && st.values[p.index] === p.min) st = withParam(st, p, Math.round((p.min + p.max) / 2));
  }
  if (spec.id === 'FxType_LoFi') st = withParam(st, paramList(spec).find((p) => p.key === 'bType1'), 'FilterTypeLowPass');
  if (spec.id === 'Sp16ChannelEq') for (const k of ['p1', 'p3', 'p4']) st = withParam(st, paramList(spec).find((p) => p.key === k), 60); // flat = bypass (doc)
  if (spec.id === 'FxType_Distortion') st = withParam(st, paramList(spec).find((p) => p.key === 'p0'), 50);
  const silent = [];
  const ref = graph(st, kind);
  for (const p of paramList(spec)) {
    if (STORED_ONLY.has(`${spec.id}:${p.key}`)) continue;
    const heard = tries(p, st).some((v) => graph(withParam(st, p, v), kind) !== ref);
    if (!heard) silent.push(`${spec.id}:${p.key} (${p.name ?? p.label})`);
  }
  return silent;
}

test('every insert type: every parameter changes the built graph (except the stored-only list)', () => {
  const silent = INSERT_TYPES.flatMap((t) => check(t, 'insert'));
  assert.deepEqual(silent, []);
});

test('every bus type: every parameter changes the built graph', () => {
  const silent = BUS_TYPES.flatMap((t) => check(t, 'bus'));
  assert.deepEqual(silent, []);
});

test('filter SLOPE: Order1 = one pole (IIR), Order2 = one biquad, Order4 / 24 = two biquads; GAIN adds an output level', () => {
  const spec = fxSpec('FxType_MultiModeFilter');
  const kinds = (st) => JSON.parse(graph(st, 'insert')).map((n) => n.kind);
  const st = slotFor(spec, 'insert');
  assert.deepEqual(kinds({ ...st, t2: 'FilterOrder1' }).filter((k) => k === 'iir' || k === 'biquad'), ['iir']);
  assert.deepEqual(kinds({ ...st, t2: 'FilterOrder2' }).filter((k) => k === 'biquad'), ['biquad']);
  assert.deepEqual(kinds({ ...st, t2: 'FilterOrder4' }).filter((k) => k === 'biquad'), ['biquad', 'biquad']);
  assert.deepEqual(kinds({ ...st, t1: 'FilterTypeLowPass24' }).filter((k) => k === 'biquad'), ['biquad', 'biquad']);
});
