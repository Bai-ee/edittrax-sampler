// SP-16 FX parameter display: the value text (with units) the FX page, the dock rings and the LCD readout show for every positional parameter.
// Pure ESM, no Web Audio. Laws are the ones the preview plays (sp16-fx-play.js table), so the text says what you hear. `LAW` marks each formatter:
//   'doc'   = the law is in the format spec or the stored unit is plain (dB, ms, %, x0.1);
//   'guess' = a musical default of the preview, UNVERIFIED on the unit (the hardware may show another number for the same stored value).
// Synced TIME / RATE values (note values) are shown by fxSyncValueText (sp16-fx-sync.js); these texts are the FREE-mode values.

import { compAttackS } from './sp16-fx-dyn.js';
import { emberRateHz } from './sp16-fx-mod.js';
import { lofiRateHz } from './sp16-fx-color.js';
import { clamp } from './sp16-math.js';

const logMap = (t, lo, hi) => lo * ((hi / lo) ** clamp(t, 0, 1));

/** "2.5HZ", "566HZ", "12.4KHZ". */
export function hzText(f) {
  if (!Number.isFinite(f)) return '--';
  if (f >= 1000) return `${(f / 1000).toFixed(f >= 10000 ? 1 : 2)}KHZ`;
  if (f >= 100) return `${Math.round(f)}HZ`;
  return `${f.toFixed(f >= 10 ? 1 : 2)}HZ`;
}
/** "0.05MS", "4.5MS", "500MS", "1.25S". */
export function msText(ms) {
  if (!Number.isFinite(ms)) return '--';
  if (ms >= 1000) return `${(ms / 1000).toFixed(2)}S`;
  if (ms >= 100) return `${Math.round(ms)}MS`;
  return `${ms.toFixed(ms >= 10 ? 1 : 2)}MS`;
}
/** "+3.5DB", "-12.0DB", "0.0DB". */
export const dbText = (db) => (Number.isFinite(db) ? `${db > 0 ? '+' : ''}${db.toFixed(1)}DB` : '--');
export const pctText = (v) => `${Math.round(v)}%`;
const signedPct = (v) => `${v > 0 ? '+' : ''}${Math.round(v)}%`;
const degText = (d) => `${Math.round(d)}DEG`;
const qText = (q) => `Q${q.toFixed(q >= 10 ? 0 : 1)}`;
const knobHz = (v) => 20 * (1000 ** (v / 1000)); // 0..1000 frequency knob (spec)

const F = (law, fn) => Object.assign((v) => fn(v), { law });
const PCT = F('doc', pctText);
const HZ1000 = F('doc', (v) => hzText(knobHz(v)));
const DB = F('doc', dbText);
const DB10 = F('doc', (v) => dbText(v / 10));
const MS = F('doc', msText);
const MS10 = F('doc', (v) => msText(v / 10));
const HZ_DIV = (div) => F('doc', (v) => hzText(v / div));
const X10 = F('doc', (v) => (v / 10).toFixed(1));
const DEG = F('doc', degText);
const HZ_GUESS_1000 = F('guess', (v) => hzText(knobHz(v))); // a 0..1000 frequency knob outside the EQ / filter (law assumed equal)
const EMBER_RATE = F('doc', (v) => hzText(emberRateHz(v)));
const LOG_HZ = (lo, hi) => F('guess', (v) => hzText(logMap(v / 100, lo, hi)));

/** Formatter per type id, one per positional index (undefined = the plain valueText rule: scaled by div, plus the unit). */
const TABLE = {
  Chorus: [HZ_DIV(10), PCT, DEG, MS10, undefined, PCT],
  Flanger: [HZ_DIV(100), PCT, DEG, MS10, PCT, PCT],
  FxType_2BandEQ: [HZ1000, DB, X10, HZ1000, DB, X10],
  FxType_MultiModeFilter: [HZ1000, DB, F('guess', (v) => qText(0.5 + v / 10)), F('guess', (v) => msText(v * 10)), undefined, PCT],
  FxType_InsertDelay: [MS, PCT, F('guess', (v) => (v >= 100 ? 'OFF' : hzText(1000 * (16 ** (v / 100))))), undefined, undefined, PCT],
  FxType_LoFi: [DB, F('guess', (v) => { const r = lofiRateHz(v); return r ? hzText(r) : 'OFF'; }), F('doc', (v) => (v >= 17 ? 'OFF' : `${v}BIT`)),
    HZ1000, F('guess', (v) => qText(0.5 + v / 10)), PCT],
  FxType_Compressor: [DB, F('doc', (v) => `${(v / 10).toFixed(1)}:1`), F('doc', (v) => msText(compAttackS(v) * 1000)), MS, DB, PCT],
  FxType_Distortion: [PCT, HZ_GUESS_1000, HZ_GUESS_1000, HZ_GUESS_1000, PCT, PCT],
  FxType_Phaser: [HZ_DIV(100), PCT, DEG, F('guess', (v) => hzText(logMap(v / 256, 150, 3000))), PCT, PCT],
  FxType_Ducker: [MS10, F('guess', (v) => String(v - 64)), MS10, F('guess', (v) => String(v - 64)), undefined, PCT],
  Reverb: [F('guess', (v) => msText(v * 2)), PCT, PCT, PCT, LOG_HZ(1500, 18000), PCT],
  TapeEcho: [F('doc', (v) => msText(10 + v * 29.4)), PCT, LOG_HZ(800, 12000), PCT, PCT, PCT],
  RingMod: [F('doc', (v) => hzText(20 * (250 ** (v / 100)))), PCT, EMBER_RATE, undefined, undefined, PCT],
  Tremolo: [EMBER_RATE, PCT, PCT, F('guess', (v) => degText(v * 3.6))],
  AutoPan: [EMBER_RATE, PCT, PCT],
  AutoWah: [PCT, LOG_HZ(200, 2000), PCT, PCT, undefined, PCT],
  Sp16Limiter: [DB, DB10, MS],
  Sp16ChannelEq: [F('guess', (v) => (v <= 0 ? 'OFF' : hzText(logMap(v / 100, 20, 500)))), DB10, LOG_HZ(200, 8000), DB10, DB10, DB10,
    F('guess', (v) => (v >= 100 ? 'OFF' : hzText(logMap(v / 100, 1000, 20000)))), LOG_HZ(50, 500), F('guess', (v) => qText(logMap(v / 100, 0.3, 8))),
    LOG_HZ(1500, 16000)],
  Sp16ParamEq: [HZ1000, DB10, X10, HZ1000, DB10, X10, HZ1000, DB10, X10, HZ1000, DB10, X10],
  Sp16Transient: [F('doc', signedPct), F('doc', signedPct), PCT, DB10, PCT, F('doc', (v) => (v >= 1 ? 'ON' : 'OFF'))],
};
const BUS_TABLE = {
  Delay: [MS, PCT, F('guess', (v) => (v >= 100 ? 'OFF' : hzText(1000 * (16 ** (v / 100))))),
    F('guess', (v) => (v <= 0 ? 'OFF' : hzText(logMap(v / 100, 20, 2000)))), PCT, PCT],
  Reverb: [F('guess', (v) => msText(v * 2)), PCT, F('guess', (v) => msText((0.3 + (v / 100) * 3.2) * 1000)), PCT, PCT, PCT],
};

/** The formatter of positional parameter `index` of type `typeId` on a slot kind ('insert' | 'bus'), or null (plain rule). */
export function paramFormatter(typeId, index, kind = 'insert') {
  const row = (kind === 'bus' && BUS_TABLE[typeId]) || TABLE[typeId];
  return row?.[index] || null;
}

/** Every (type, index) whose display law is a preview guess: the hardware check list. */
export function guessedLaws() {
  const out = [];
  for (const [kind, table] of [['insert', TABLE], ['bus', BUS_TABLE]]) {
    for (const [id, row] of Object.entries(table)) row.forEach((f, i) => { if (f?.law === 'guess') out.push({ kind, id, index: i }); });
  }
  return out;
}
