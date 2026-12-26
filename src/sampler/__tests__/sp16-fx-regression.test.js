// SP-16 preview FX regression: the effects that already played before the FX-types work (filter, insert / bus delay free + synced, distortion,
// LoFi without REDUCE, bus reverb) must build exactly the same node graph and parameter values. The snapshot was taken from the code before the change
// (535d3b98); `UPDATE_FX_SNAPSHOT=1 node --test` rewrites it, which only a deliberate sound change should do.
import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildFxUnit, buildTrackStrip } from '../sp16-fx-play.js';
import { fxSpec, encodeValue, POS_MAX } from '../sp16-fx.js';
import { fxMockCtx, dumpGraph } from './fixtures/fx-graph-dump.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const SNAP = path.join(here, 'fixtures', 'fx-graph-regression.json');

// A slot as the reader decodes it, from integer values (unnamed slots null) and stored doubles derived from them.
function slot(type, kind, values, o = {}) {
  const spec = fxSpec(type, kind);
  const v = Array(POS_MAX).fill(null);
  const x = Array(POS_MAX).fill(0);
  spec.pos.forEach((p, i) => { if (p) { v[i] = values[i] ?? p.def; x[i] = encodeValue(p, v[i]); } });
  if (o.x0 !== undefined) x[0] = o.x0;
  return { exists: true, type, bypass: false, sync: !!o.sync, t1: o.t1 ?? 'FilterTypeOff', t2: o.t2 ?? 'FilterTypeOff', x, names: Array(6).fill('None'), values: v, known: true, child: false };
}

export const CASES = [
  ['filter lp', 'insert', slot('FxType_MultiModeFilter', 'insert', [400, 0, 30, 0, null, 100], { t1: 'FilterTypeLowPass' })],
  ['filter hp24 mix', 'insert', slot('FxType_MultiModeFilter', 'insert', [700, 0, 7, 0, null, 60], { t1: 'FilterTypeHighPass24' })],
  ['filter bp', 'insert', slot('FxType_MultiModeFilter', 'insert', [566, 0, 90, 0, null, 100], { t1: 'FilterTypeBandPass' })],
  ['delay free', 'insert', slot('FxType_InsertDelay', 'insert', [375, 55, 60, null, null, 30])],
  ['delay free full mix', 'insert', slot('FxType_InsertDelay', 'insert', [120, 100, 100, null, null, 100])],
  ['delay sync 0.2 @122', 'insert', slot('FxType_InsertDelay', 'insert', [208, 70, 100, null, null, 75], { sync: true, x0: 0.2 }), 122],
  ['delay sync 0.6 @90', 'insert', slot('FxType_InsertDelay', 'insert', [208, 40, 20, null, null, 50], { sync: true, x0: 0.6 }), 90],
  ['delay sync no bpm', 'insert', slot('FxType_InsertDelay', 'insert', [208, 40, 20, null, null, 50], { sync: true, x0: 1 })],
  ['distortion', 'insert', slot('FxType_Distortion', 'insert', [60, 500, 0, 1000, 0, 80])],
  ['distortion full', 'insert', slot('FxType_Distortion', 'insert', [100, 1000, 0, 1000, 0, 100])],
  ['lofi bits 4 no reduce', 'insert', slot('FxType_LoFi', 'insert', [12, 127, 4, 566, 7, 70])],
  ['lofi bits 17', 'insert', slot('FxType_LoFi', 'insert', [42, 127, 17, 566, 7, 100])],
  ['bus delay', 'bus', slot('Delay', 'bus', [900, 60, 50, 0, 0, 40])],
  ['bus delay sync @128', 'bus', slot('Delay', 'bus', [500, 60, 100, 0, 0, 50], { sync: true, x0: 0.4 }), 128],
  ['bus reverb', 'bus', slot('Reverb', 'bus', [0, 50, 70, 30, 0, 100])],
  ['bus reverb mix', 'bus', slot('Reverb', 'bus', [10, 20, 10, 90, 0, 35])],
];

function snapshot() {
  const out = {};
  for (const [name, kind, st, bpm] of CASES) {
    const ctx = fxMockCtx();
    const u = buildFxUnit(ctx, st, kind, { bpm });
    out[name] = u ? dumpGraph(ctx.made, 1) : null;
  }
  // A strip with two exact units in series and a send tap.
  const ctx = fxMockCtx();
  const bus = ctx.createGain();
  buildTrackStrip(ctx, { slots: [CASES[3][2], CASES[0][2], { exists: false, type: 'Off' }], sendAmount: 64, sendMode: undefined }, { sendBus: bus, bpm: 120 });
  out['strip delay+filter+send'] = dumpGraph(ctx.made, 1);
  return out;
}

test('the effects that already played build the same graph as before the FX-types work', () => {
  const now = snapshot();
  if (process.env.UPDATE_FX_SNAPSHOT === '1' || !fs.existsSync(SNAP)) { fs.writeFileSync(SNAP, `${JSON.stringify(now, null, 1)}\n`); return; }
  const before = JSON.parse(fs.readFileSync(SNAP, 'utf8'));
  for (const name of Object.keys(before)) assert.deepEqual(now[name], before[name], name);
});
