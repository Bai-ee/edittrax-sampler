import test from 'node:test';
import assert from 'node:assert/strict';
import {
  fxDockCells, nextParamValue, pickerPages, pickerPageOf, busSummary, busModeOps, nextBusMode, optionChips, specOfSlot, whereOf, paramOp, typeOp, fxNotes, isSoundPage, TILE_PAGES,
} from '../sp16-ember-fx.js';
import { cleanFxOp } from '../sp16-fx-edit.js';
import { fxSpec, defaultSlot, decodeValue } from '../sp16-fx.js';

// A slot as the reader model holds it, built from the spec defaults.
function slotOf(type, kind = 'insert') {
  const spec = fxSpec(type, kind);
  const d = defaultSlot(spec, 0);
  return {
    exists: true, type, bypass: false, sync: d.sync, t1: d.t1, t2: d.t2, x: d.x, known: true, child: false,
    values: d.x.map((xv, i) => (spec.pos[i] ? decodeValue(spec.pos[i], xv) : null)),
  };
}

test('FX dock: six knobs from the type parameters, unnamed positions dim', () => {
  const slot = slotOf('Chorus');
  const cells = fxDockCells({ slot, slotKey: 0, onParam: () => {} });
  assert.equal(cells.length, 6);
  assert.deepEqual(cells.map((c) => c.label), ['RATE', 'WIDTH', 'PHASE', 'DELAY', '--', 'MIX']);
  assert.equal(cells[4].turn, null);
  assert.ok(cells.filter((c) => c.label !== '--').every((c) => typeof c.turn === 'function'));
});

test('FX dock: an Off slot or a disabled page has no live knob', () => {
  assert.ok(fxDockCells({ slot: { type: 'Off', values: [] }, slotKey: 1, onParam: () => {} }).every((c) => c.turn === null));
  assert.ok(fxDockCells({ slot: slotOf('Chorus'), slotKey: 0, enabled: false, onParam: () => {} }).every((c) => c.turn === null));
});

test('FX dock: SHIFT shows parameters 7-12 of a twelve parameter type', () => {
  const slot = slotOf('Sp16ParamEq');
  const lo = fxDockCells({ slot, slotKey: 2, onParam: () => {} });
  const hi = fxDockCells({ slot, slotKey: 2, shift: true, onParam: () => {} });
  assert.deepEqual(lo.map((c) => c.label), ['B1 FREQ', 'B1 GAIN', 'B1 Q', 'B2 FREQ', 'B2 GAIN', 'B2 Q']);
  assert.deepEqual(hi.map((c) => c.label), ['B3 FREQ', 'B3 GAIN', 'B3 Q', 'B4 FREQ', 'B4 GAIN', 'B4 Q']);
  const chorus = fxDockCells({ slot: slotOf('Chorus'), slotKey: 0, shift: true, onParam: () => {} });
  assert.equal(chorus[0].label, 'RATE'); // a six parameter type ignores SHIFT
});

test('a knob turn ends in a valid fx-param op that the existing validator accepts', () => {
  const slot = slotOf('Chorus');
  let sent = null;
  const cells = fxDockCells({ slot, slotKey: 0, onParam: (param, delta) => { sent = paramOp(whereOf(0, 3, 5), slot, param, nextParamValue(param, slot, delta)); } });
  cells[1].turn(1);
  assert.equal(sent.op, 'fx-param');
  assert.deepEqual([sent.scene, sent.track, sent.slot, sent.type, sent.param], [3, 5, 0, 'Chorus', 'p1']);
  assert.doesNotThrow(() => cleanFxOp(sent));
});

test('nextParamValue clamps positional values, wraps enums, toggles sync', () => {
  const slot = slotOf('Chorus');
  const rate = { kind: 'pos', index: 0, min: 1, max: 100, def: 20 };
  assert.equal(nextParamValue(rate, { ...slot, values: [100] }, 1), 100);
  assert.equal(nextParamValue(rate, { ...slot, values: [1] }, -1), 1);
  assert.equal(nextParamValue(rate, { ...slot, values: [20] }, 1, true), 21);
  const eq = slotOf('FxType_2BandEQ');
  const t1 = { kind: 'enum', key: 'bType1', values: ['a', 'b', 'c'] };
  assert.equal(nextParamValue(t1, { ...eq, t1: 'c' }, 1), 'a');
  assert.equal(nextParamValue({ kind: 'bool', key: 'bSync' }, slot, 1), !slot.sync);
});

test('option chips list the enum and sync parameters', () => {
  const eq = slotOf('FxType_2BandEQ');
  assert.deepEqual(optionChips(specOfSlot(eq, 0), eq).map((c) => c.key), ['bType1', 'bType2']);
  const chorus = slotOf('Chorus');
  assert.deepEqual(optionChips(specOfSlot(chorus, 0), chorus).map((c) => c.key), ['bSync']);
});

test('picker: page 2 holds exactly the EMBER16 effects, every id is storable', () => {
  const [p1, p2] = pickerPages('insert');
  assert.equal(p1[0].id, 'Off');
  assert.ok(p2.length > 0 && p2.every((e) => e.plus));
  assert.ok(p1.every((e) => !e.plus));
  for (const e of [...p1, ...p2]) assert.doesNotThrow(() => cleanFxOp(typeOp(whereOf(0, 0, 0), e.id)), e.id);
  assert.equal(pickerPageOf('insert', 'Reverb'), 1);
  assert.equal(pickerPageOf('insert', 'Chorus'), 0);
  const [b1, b2] = pickerPages('bus');
  for (const e of [...b1, ...b2]) assert.doesNotThrow(() => cleanFxOp(typeOp(whereOf('send', 0, 0), e.id)), e.id);
});

test('bus mode ops: BOTH is one op, SEND or MASTER drops BOTH, modes wrap', () => {
  assert.deepEqual(busModeOps({ busBoth: false }, 4, 'BOTH'), [{ op: 'fx-bus-both', on: true }]);
  assert.deepEqual(busModeOps({ busBoth: true }, 4, 'MASTER'), [{ op: 'fx-bus-mode', scene: 4, mode: 'MASTER' }, { op: 'fx-bus-both', on: false }]);
  assert.deepEqual(busModeOps({ busBoth: false }, 4, 'SEND'), [{ op: 'fx-bus-mode', scene: 4, mode: 'SEND' }]);
  assert.deepEqual(busModeOps({}, 4, 'nope'), []);
  assert.equal(nextBusMode({ effectMode: 'EffectModeSend' }, 1), 'MASTER');
  assert.equal(nextBusMode({ busBoth: true }, 1), 'SEND');
  assert.equal(nextBusMode({ effectMode: 'EffectModeSend' }, -1), 'BOTH');
  for (const op of [...busModeOps({ busBoth: true }, 0, 'SEND'), ...busModeOps({}, 0, 'BOTH')]) assert.doesNotThrow(() => cleanFxOp(op));
});

test('bus summary reads S: and M: when BOTH', () => {
  const fx = { busBoth: true, send: slotOf('Delay', 'bus'), master: { type: 'Off' } };
  assert.deepEqual(busSummary(fx), { mode: 'BOTH', type: 'S: BUS DELAY M: OFF' });
  assert.deepEqual(busSummary(null), { mode: '--', type: '--' });
});

test('notes say what the preview does with a type', () => {
  assert.deepEqual(fxNotes(slotOf('Reverb'), 0), ['PREVIEW PLAYS AN APPROXIMATION', 'EMBER16 ONLY']);
  assert.deepEqual(fxNotes(slotOf('Chorus'), 0), ['PREVIEW PLAYS AN APPROXIMATION']);
  assert.deepEqual(fxNotes({ type: 'Off' }, 0), []);
});

test('sound pages and tile routing', () => {
  assert.deepEqual(Object.keys(TILE_PAGES), ['fx1', 'fx2', 'fx3', 'mixer', 'playback', 'amp-envelope', 'lfo']);
  assert.ok(['fx1', 'mixer', 'busfx', 'output', 'playback', 'amp', 'lfo'].every(isSoundPage));
  assert.ok(!isSoundPage('home'));
});

test('FX dock: a synced TIME / RATE shows its note value, free shows ms / Hz, and a turn steps one note value', () => {
  const slot = slotOf('FxType_InsertDelay');
  const timeCell = (s) => fxDockCells({ slot: s, slotKey: 0, onParam: () => {} })[0];
  assert.match(timeCell({ ...slot, sync: false }).text, /MS$/);
  const synced = { ...slot, sync: true, x: [0.2, ...slot.x.slice(1)] };
  assert.equal(timeCell(synced).text, '1/4BT');
  const param = fxSpec('FxType_InsertDelay', 'insert').pos[0];
  const named = { ...param, kind: 'pos', index: 0 };
  const up = nextParamValue(named, { ...synced, values: [Math.round(10 + 0.2 * 990), ...synced.values.slice(1)] }, 1);
  const upSlot = { ...synced, x: [(up - 10) / 990, ...synced.x.slice(1)] };
  assert.equal(timeCell(upSlot).text, '1/2BT');
  const chorus = { ...slotOf('Chorus'), sync: true };
  assert.match(fxDockCells({ slot: chorus, slotKey: 0, onParam: () => {} })[0].text, /BT$/);
  assert.equal(fxDockCells({ slot: { ...chorus, sync: false }, slotKey: 0, onParam: () => {} })[0].text.endsWith('HZ'), true);
});
