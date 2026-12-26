// SP-16 FX tempo sync: the note-value ladders a SYNC ON parameter steps through, the seconds / hertz they play at a tempo, and the text the FX page
// shows for them. Pure ESM, no Web Audio. The real unit's note-value tables are not in any doc we may read; the ladder SIZES come from real unit data
// (stored doubles always sit on k / (n - 1)), the VALUES are musical defaults (UNVERIFIED, see the table in sp16-fx-play.js).
//
// A ladder entry is a number of beats (a beat = a quarter note = 60 / BPM s). For a TIME it is the delay length; for a RATE it is one LFO cycle.

import { clamp } from './sp16-math.js';
import { DEFAULT_BPM } from './sp16-timing.js';

/** InsertDelay TIME (6 positions; 1/8 .. 2 beats documented, the steps between follow the common beat-FX ladder). */
export const DELAY_SYNC_BEATS = Object.freeze([1 / 8, 1 / 4, 1 / 2, 3 / 4, 1, 2]);
/** Bus (SEND / MASTER) Delay TIME: 8 positions (8 note values; every synced bus Delay in unit data sits on k / 7). Values UNVERIFIED. */
export const BUS_DELAY_SYNC_BEATS = Object.freeze([1 / 8, 1 / 4, 3 / 8, 1 / 2, 3 / 4, 1, 3 / 2, 2]);
/** TapeEcho TIME (doc: "note values"; 8 positions chosen, the default TIME 50 lands on 3/4 beat = a dotted 1/8). */
export const TAPE_SYNC_BEATS = Object.freeze([1 / 8, 1 / 4, 1 / 3, 1 / 2, 3 / 4, 1, 3 / 2, 2]);
/** Flanger RATE: beats per sweep (7 positions seen in unit data; higher stored value = faster, as in FREE). */
export const FLANGER_SYNC_CYCLE = Object.freeze([32, 16, 8, 4, 2, 1, 1 / 2]);
/** Chorus RATE: beats per cycle (10 positions seen in unit data). */
export const CHORUS_SYNC_CYCLE = Object.freeze([16, 8, 4, 3, 2, 3 / 2, 1, 3 / 4, 1 / 2, 1 / 4]);
/** Phaser RATE and the track LFO SPEED: beats per cycle (12 positions seen in unit data). */
export const SLOW_SYNC_CYCLE = Object.freeze([64, 48, 32, 24, 16, 12, 8, 6, 4, 3, 2, 1]);
/** Tremolo / AutoPan / RingMod RATE: beats per cycle (doc: Tremolo SYNC = 8 note values). */
export const TREM_SYNC_CYCLE = Object.freeze([4, 2, 1, 3 / 4, 1 / 2, 1 / 3, 1 / 4, 1 / 8]);

/** Ladder of a synced parameter, or null when the parameter is not tempo-synced. `index` = positional parameter index. */
export function syncLadder(typeId, index = 0) {
  if (index !== 0 && !(typeId === 'RingMod' && index === 2)) return null;
  switch (typeId) {
    case 'FxType_InsertDelay': return { list: DELAY_SYNC_BEATS, kind: 'time' };
    case 'Delay': return { list: BUS_DELAY_SYNC_BEATS, kind: 'time' };
    case 'TapeEcho': return { list: TAPE_SYNC_BEATS, kind: 'time' };
    case 'Flanger': return { list: FLANGER_SYNC_CYCLE, kind: 'rate' };
    case 'Chorus': return { list: CHORUS_SYNC_CYCLE, kind: 'rate' };
    case 'FxType_Phaser': return { list: SLOW_SYNC_CYCLE, kind: 'rate' };
    case 'Tremolo': case 'AutoPan': return { list: TREM_SYNC_CYCLE, kind: 'rate' };
    case 'RingMod': return index === 2 ? { list: TREM_SYNC_CYCLE, kind: 'rate' } : null;
    default: return null;
  }
}

/** The ladder entry stored double `x` (0..1) selects: position round(x * (n - 1)). */
export const ladderPick = (list, x) => list[clamp(Math.round((Number.isFinite(x) ? x : 0) * (list.length - 1)), 0, list.length - 1)];
export const syncDelayBeats = (x) => ladderPick(DELAY_SYNC_BEATS, x);

export const FALLBACK_BPM = DEFAULT_BPM;
export const bpmOr = (bpm) => (bpm > 0 ? bpm : FALLBACK_BPM);
/** Seconds of `beats` at `bpm`. */
export const beatsToS = (beats, bpm) => (beats * 60) / bpmOr(bpm);
/** Hertz of a cycle of `beats` at `bpm`. */
export const cycleHz = (beats, bpm) => bpmOr(bpm) / (60 * beats);

const FRACTIONS = [[1, 8], [1, 6], [1, 4], [1, 3], [3, 8], [1, 2], [2, 3], [3, 4], [3, 2]];
/** "1/8", "3/4", "1", "2", "3/2" ... */
function beatFraction(b) {
  if (Math.abs(b - Math.round(b)) < 1e-9) return String(Math.round(b));
  const f = FRACTIONS.find(([n, d]) => Math.abs(b - n / d) < 1e-9);
  return f ? `${f[0]}/${f[1]}` : b.toFixed(2);
}

/** Display text of `beats`: "1/8 BEAT", "1 BEAT", "2 BEATS"; `short` = "1/8BT", "2BT" for a narrow LCD cell. */
export function beatsText(beats, { short = false } = {}) {
  const n = beatFraction(beats);
  if (short) return `${n}BT`;
  return `${n} ${beats > 1 ? 'BEATS' : 'BEAT'}`;
}

/**
 * FX page display helper: the text of a SYNC ON parameter, or null when the parameter is not synced (show the normal value text then).
 * `slot` = the reader slot ({ type, sync, x }), `index` = positional parameter index (TIME / RATE = 0; RingMod RATE = 2), `kind` 'insert' | 'bus'.
 * A child bus slot (page-2 type on a bus) has its own type id, so the same call works. Example: synced InsertDelay TIME 0.2 -> "1/4 BEAT".
 */
export function fxSyncValueText(slot, index, { short = false } = {}) {
  if (!slot || !slot.sync) return null;
  const lad = syncLadder(slot.type, index);
  if (!lad) return null;
  return beatsText(ladderPick(lad.list, slot.x?.[index]), { short });
}

/**
 * Knob step of a SYNC ON parameter: the integer value of the ladder position `delta` places after the current one (clamped at the ends), or null when
 * the parameter is not synced (the caller steps the plain integer then). `param` = a positional param ({ index, min, max }), `slot` = { type, sync, x }.
 */
export function syncStepValue(param, slot, delta) {
  if (!slot?.sync || !param || param.kind !== 'pos') return null;
  const lad = syncLadder(slot.type, param.index);
  if (!lad) return null;
  const n = lad.list.length;
  const at = clamp(Math.round((Number.isFinite(slot.x?.[param.index]) ? slot.x[param.index] : 0) * (n - 1)), 0, n - 1);
  const k = clamp(at + Math.sign(delta || 0), 0, n - 1);
  return param.min + Math.round((k / (n - 1)) * (param.max - param.min));
}
