// Loop Studio — SP-16 preview VOICE MODEL. Pure (no DOM, no WebAudio): how one sequenced step sounds and when, from the
// reader's pad + step data. The preview player (sp16-preview-player.js) calls these; unit-tested in __tests__/sp16-audio-gaps.test.js.
//
// Sources: the SP-16 manual (AMP ENVELOPE, SEQUENCE and TRACK SETTING pages), the step-word layout, and the
// distribution of values in real projects. Every number the unit does not document is a named constant below, marked ASSUMED,
// so a measurement on the unit is a one-line change.
//
//  levelOf(pad, ev)            AMP VELOCITY: note gain (velocity lock x the envelope's VELOCITY knob, or the knob alone)
//  lockedPad(pad, ev)          the pad as this step plays it: step PITCH / VOLUME / PAN locks replace the pad's own values
//  envelopePlan(pad, ...)      ATTACK / HOLD / RELEASE in clock seconds (null = plays the region flat)
//  triggerAction(ev)           FULL (new voice) / HALF (envelope + locks on the sounding voice) / PARAM (locks only)
//  eventTimeShift(ev, ...)     SWING + track OFFSET + step OFFSET, seconds added to the step's time

import { clamp, finiteOrUndef } from './sp16-math.js';
import { DEFAULT_BPM, STEPS_PER_BEAT } from './sp16-timing.js';

/** Manual: ATTACK runs 0..32 s. ASSUMED: HOLD and RELEASE share that range and all three use the same curve. */

export const ENV_TIME_MAX_S = 32;
const KNOB_MAX = 127; // the unit stores knobs and velocity as 0..127
/**
 * ASSUMED norm -> seconds curve: max x norm^2. The knobs store index/127; users mostly use indices 1..5 for attack on drums, which a
 * linear map would make 0.25..1.3 s, so the low end must be fine-grained. norm^2 gives 1 -> 2 ms, 3 -> 18 ms, 18 -> 0.64 s, 127 -> 32 s.
 */
const ENV_CURVE_POWER = 2;
/** ASSUMED: with SYNC on, the same times are read at 120 BPM and scale with the tempo (a beat-locked envelope). */
const ENV_SYNC_REF_BPM = 120;
/** The shortest release the preview plays: a release of 0 would click. Not the unit's (it cuts at 0). */
const ENV_MIN_RELEASE_S = 0.003;
/** "Curve" shape: an exponential segment; the time constant is the segment time / this (about 2 % left at the end). */
export const ENV_CURVE_TAU_DIVISOR = 4;

/** Ticks per 16th step at the engine's 96 PPQ. */
export const TICKS_PER_STEP = 24;
/**
 * ASSUMED: one OFFSET unit (step lock id 0xA and SequencerData.offset) = one 96 PPQ tick = 1/24 step. The manual allows +-1 step;
 * observed values are -11..+8 (tracks -5..+8), consistent with a 24-per-step scale and not with a coarser one.
 */
export const OFFSET_TICKS_PER_UNIT = 1;
/**
 * ASSUMED: `swingRate` is the SWING value above straight (0 = straight, every real project), 25 = 75 % swing. An odd 16th is delayed
 * by swingRate / 50 of a step. Clamped below one step.
 */
const SWING_FULL_SCALE = 50;
/** Step PITCH lock range (manual: OFF stretch +-24 semitones). */
const PITCH_LOCK_MAX_CENTS = 2400;

/**
 * AMP VELOCITY. With VELOCITY ON (bVelocityEffective) the step's velocity (lock 0..127; none = 127) scales the note and the envelope's
 * VELOCITY knob (volumeIndex, "the maximum value of the playback volume") is its ceiling; with VELOCITY OFF every note plays at
 * volumeIndex. ASSUMED curve: linear amplitude, value / 127 (the PAD CURVE setting is for pad pressure and defaults to Linear).
 * A pad without volumeIndex (older files) keeps 1, so nothing changes there.
 */
export function levelOf(pad, ev) {
  const vi = finiteOrUndef(pad?.ampEnv?.volumeIndex);
  const ceiling = vi === undefined ? 1 : clamp(vi, 0, KNOB_MAX) / KNOB_MAX;
  if (pad?.ampEnv?.bVelocityEffective === true && finiteOrUndef(ev?.velocity) !== undefined) return (clamp(ev.velocity, 0, KNOB_MAX) / KNOB_MAX) * ceiling;
  return ceiling;
}

/**
 * The pad as this step plays it. Step locks REPLACE the pad's value (a parameter lock, as the manual's step modulation): PITCH (cents,
 * id 0) replaces pitchCent, VOLUME (id 0xD, the track volume's scale) replaces volume, PAN (id 0xE) replaces pan. Returns the pad
 * itself when the step holds none of them.
 */
export function lockedPad(pad, ev) {
  if (!pad || !ev) return pad;
  const pitch = finiteOrUndef(ev.pitch);
  const volume = finiteOrUndef(ev.volume);
  const pan = finiteOrUndef(ev.pan);
  if (pitch === undefined && volume === undefined && pan === undefined) return pad;
  const out = { ...pad };
  if (pitch !== undefined) out.pitchCent = clamp(pitch, -PITCH_LOCK_MAX_CENTS, PITCH_LOCK_MAX_CENTS);
  if (volume !== undefined) out.volume = clamp(volume, 0, 127);
  if (pan !== undefined) out.pan = pan;
  return out;
}

/** One envelope knob (norm 0..1) -> seconds, free or tempo-synced. */
export function envSeconds(norm, { sync = false, bpm = 0 } = {}) {
  const n = clamp(finiteOrUndef(norm) ?? 0, 0, 1);
  const free = ENV_TIME_MAX_S * n ** ENV_CURVE_POWER;
  return sync && bpm > 0 ? free * (ENV_SYNC_REF_BPM / bpm) : free;
}

/**
 * ATTACK -> HOLD -> RELEASE as clock seconds from the trigger, or null when the envelope does nothing audible (bypassed, or attack 0
 * with HOLD at INFINITY: the region plays flat to its end). One Shot: A -> H -> R pass on the trigger whatever
 * happens (manual). HOLD norm 1 = INFINITY (the default): the release never starts and the sample plays out. A finite hold ends the
 * voice at attack + hold + release (or the region's end, whichever is first). `wallDuration` = the region's clock length.
 * -> { attack, hold, release, attackCurve, releaseCurve, releaseAt, end } (hold / releaseAt / end Infinity when HOLD is INFINITY).
 */
export function envelopePlan(pad, wallDuration, { bpm = 0 } = {}) {
  const e = pad?.ampEnv;
  if (!e || e.bBypass === true || !(wallDuration > 0)) return null;
  const sync = e.bSync === true;
  const attack = envSeconds(e.attackNorm, { sync, bpm });
  const infinite = !(finiteOrUndef(e.holdNorm) < 1);
  if (infinite && attack <= 0) return null;
  const hold = infinite ? Infinity : envSeconds(e.holdNorm, { sync, bpm });
  const release = infinite ? 0 : Math.max(ENV_MIN_RELEASE_S, envSeconds(e.releaseNorm, { sync, bpm }));
  const releaseAt = attack + hold;
  return {
    attack,
    hold,
    release,
    attackCurve: e.attackCurveType === 'Curve' ? 'curve' : 'linear',
    releaseCurve: e.releaseCurveType === 'Curve' ? 'curve' : 'linear',
    releaseAt,
    end: releaseAt + release,
  };
}

/**
 * What a step does (manual, SEQUENCE page): FULL triggers the sample, the envelope and every locked parameter; HALF re-triggers the
 * envelope and the locks on the voice that is sounding (the sample keeps its position); PARAM only applies the locks to it.
 */
export function triggerAction(ev) {
  return ev?.trig === 'half' || ev?.trig === 'param' ? ev.trig : 'full';
}

/**
 * Seconds to add to a step's scheduled time:
 *  - SWING: odd 16ths of the plain grid are delayed by swingRate / SWING_FULL_SCALE of a step (a timed EMBER track, whose hits carry
 *    their own `ev.offset`, gets none: swing applies to straight rates only and those hits are not on the 16th grid);
 *  - OFFSET: the track's SequencerData.offset plus the step's own OFFSET lock (id 0xA), in OFFSET_TICKS_PER_UNIT ticks of a 24-tick
 *    step. ASSUMED additive (the track value shifts the whole track, the lock fine-tunes one step). Clamped to +-1 step (manual).
 * `tick` = the sequencer tick ({ step, bpm }); `stepSec` = seconds per 16th at that tempo.
 */
export function eventTimeShift(ev, tick, pad, { swingRate = 0, stepSec } = {}) {
  const sec = stepSec > 0 ? stepSec : 60 / (tick?.bpm > 0 ? tick.bpm : DEFAULT_BPM) / STEPS_PER_BEAT;
  let shift = 0;
  const swing = finiteOrUndef(swingRate) ?? 0;
  if (swing > 0 && !(ev?.offset > 0) && Number.isInteger(tick?.step) && tick.step % 2 === 1) {
    shift += clamp(swing / SWING_FULL_SCALE, 0, 0.95) * sec;
  }
  const units = (finiteOrUndef(pad?.seq?.offset) ?? 0) + (finiteOrUndef(ev?.stepOffset) ?? 0);
  if (units) shift += clamp((units * OFFSET_TICKS_PER_UNIT) / TICKS_PER_STEP, -1, 1) * sec;
  return shift;
}
