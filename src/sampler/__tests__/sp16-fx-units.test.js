// SP-16 FX parameter display: every positional parameter of every insert and bus type has a text law with units; synced TIME / RATE knobs step
// whole note values; the bus Delay sync switch has 8 positions (unit data). Pure, no Web Audio.
import test from 'node:test';
import assert from 'node:assert/strict';
import { INSERT_TYPES, BUS_TYPES, paramList, valueText, encodeValue, fxSpec } from '../sp16-fx.js';
import { paramFormatter, guessedLaws, hzText, msText, dbText } from '../sp16-fx-units.js';
import { syncStepValue, syncLadder, fxSyncValueText, BUS_DELAY_SYNC_BEATS, ladderPick } from '../sp16-fx-sync.js';
import { delayTimeS } from '../sp16-fx-play.js';
import { nextParamValue } from '../sp16-ember-fx.js';

const UNIT = /(HZ|KHZ|MS|S|DB|%|DEG|BIT|:1)$|^(OFF|ON|Q\d|[+-]?\d+(\.\d)?$)/;

test('units: every named positional parameter of every type has a formatter and a short, finite text at min, default and max', () => {
  for (const [list, kind] of [[INSERT_TYPES, 'insert'], [BUS_TYPES.slice(0, 2), 'bus']]) {
    for (const t of list) {
      for (const p of paramList(t).filter((x) => x.kind === 'pos')) {
        assert.ok(p.fmt, `${t.id} ${p.name} has a formatter`);
        assert.equal(p.fmt, paramFormatter(t.id, p.index, kind));
        for (const v of [p.min, p.def, p.max, Math.round((p.min + p.max) / 2)]) {
          const s = valueText(p, v);
          assert.ok(!/NaN|undefined|Infinity/.test(s), `${t.id} ${p.name} ${v}: ${s}`);
          assert.ok(s.length <= 8, `${t.id} ${p.name} ${v}: "${s}" fits a ring`);
          assert.match(s, UNIT, `${t.id} ${p.name} ${v}: "${s}"`);
        }
      }
    }
  }
});

test('units: number formats', () => {
  assert.equal(hzText(2.5), '2.50HZ'); assert.equal(hzText(566), '566HZ'); assert.equal(hzText(12400), '12.4KHZ'); assert.equal(hzText(1500), '1.50KHZ');
  assert.equal(msText(0.05), '0.05MS'); assert.equal(msText(45), '45.0MS'); assert.equal(msText(500), '500MS'); assert.equal(msText(1250), '1.25S');
  assert.equal(dbText(3.5), '+3.5DB'); assert.equal(dbText(-12), '-12.0DB'); assert.equal(dbText(0), '0.0DB');
});

test('units: documented laws read as the spec says', () => {
  const t = (id, i, v, kind = 'insert') => valueText(fxSpec(id, kind).pos[i], v);
  assert.equal(t('FxType_2BandEQ', 0, 1000), '20.0KHZ');
  assert.equal(t('FxType_Compressor', 2, 20), '1.00MS'); // index <= 20: x0.05 ms
  assert.equal(t('FxType_Compressor', 2, 119), '100MS'); // index - 19 ms
  assert.equal(t('FxType_Compressor', 1, 40), '4.0:1');
  assert.equal(t('TapeEcho', 0, 100), '2.95S'); // FREE 10..2950 ms
  assert.equal(t('RingMod', 0, 100), '5.00KHZ'); // 20 Hz x 250
  assert.equal(t('Tremolo', 0, 0), '0.05HZ');
  assert.equal(t('Sp16Limiter', 1, -30), '-3.0DB');
  assert.equal(t('FxType_LoFi', 2, 8), '8BIT'); assert.equal(t('FxType_LoFi', 2, 17), 'OFF'); assert.equal(t('FxType_LoFi', 1, 127), 'OFF');
  assert.equal(t('Sp16Transient', 5, 1), 'ON');
  assert.equal(t('Delay', 0, 4000, 'bus'), '4.00S');
});

test('units: the guessed laws are listed for the hardware check, documented ones are not', () => {
  const g = guessedLaws().map((x) => `${x.kind}:${x.id}:${x.index}`);
  assert.ok(g.includes('insert:FxType_Phaser:3'));
  assert.ok(g.includes('insert:Reverb:0'));
  assert.ok(!g.includes('insert:FxType_2BandEQ:0'));
  assert.ok(!g.includes('insert:TapeEcho:0'));
});

const slotOf = (type, x0, sync = true, kind = 'insert') => {
  const spec = fxSpec(type, kind);
  const x = Array(12).fill(0); x[0] = x0;
  return { type, sync, x, values: spec.pos.map((p, i) => (p ? p.min + Math.round(x[i] * (p.max - p.min)) : null)) };
};

test('sync: a synced TIME / RATE knob steps one note value per turn and clamps at the ends; a free one steps the integer', () => {
  const p = paramList(fxSpec('FxType_InsertDelay')).find((q) => q.key === 'p0');
  let s = slotOf('FxType_InsertDelay', 0.2);
  const v = syncStepValue(p, s, 1);
  assert.equal(Math.round(encodeValue(p, v) * 5), 2, 'position 1 -> 2');
  assert.equal(fxSyncValueText({ ...s, x: [encodeValue(p, v)] }, 0), '1/2 BEAT');
  s = slotOf('FxType_InsertDelay', 1);
  assert.equal(syncStepValue(p, s, 1), p.max, 'clamped at the last position');
  assert.equal(syncStepValue(p, { ...s, sync: false }, 1), null);
  assert.equal(nextParamValue(p, s, -1), p.min + Math.round(0.8 * (p.max - p.min)), 'EMBER knob uses the ladder');
  const rate = paramList(fxSpec('RingMod')).find((q) => q.key === 'p2');
  assert.notEqual(syncStepValue(rate, slotOf('RingMod', 0), 1), null, 'RingMod RATE (index 2) syncs');
});

test('sync: the bus Delay switch has 8 positions (k / 7 in unit data) and plays them', () => {
  assert.equal(syncLadder('Delay').list.length, 8);
  assert.equal(syncLadder('FxType_InsertDelay').list.length, 6);
  const spec = fxSpec('Delay', 'bus');
  const st = { ...slotOf('Delay', 3 / 7, true, 'bus') };
  assert.equal(delayTimeS(st, spec, 120), (ladderPick(BUS_DELAY_SYNC_BEATS, 3 / 7) * 60) / 120);
  assert.equal(fxSyncValueText(st, 0), '1/2 BEAT');
});

test('defaults: a fresh Insert Delay is synced (25,082 of 25,088 real ones are); the ring shows the note value and a turn steps the same ladder', async () => {
  const { defaultSlot } = await import('../sp16-fx.js');
  const { paramText } = await import('../sp16-ember-fx.js');
  const spec = fxSpec('FxType_InsertDelay');
  const d = defaultSlot(spec);
  assert.equal(d.sync, true);
  const p = paramList(spec).find((q) => q.key === 'p0');
  const slot = { type: spec.id, sync: true, x: d.x, values: spec.pos.map((q, i) => (q ? q.min + Math.round(d.x[i] * (q.max - q.min)) : null)) };
  const next = nextParamValue(p, slot, 1);
  const x = [...d.x]; x[0] = encodeValue(p, next);
  assert.equal(paramText(p, { ...slot, x, values: [next] }), fxSyncValueText({ type: spec.id, sync: true, x }, 0, { short: true }));
  const bus = paramList(fxSpec('Delay', 'bus')).find((q) => q.key === 'p0');
  const bslot = { type: 'Delay', sync: true, x: [3 / 7], values: [bus.min + Math.round((3 / 7) * (bus.max - bus.min))] };
  const bnext = nextParamValue(bus, bslot, 1);
  assert.equal(Math.round(encodeValue(bus, bnext) * 7), 4, 'bus Delay steps its 8-position ladder');
});
