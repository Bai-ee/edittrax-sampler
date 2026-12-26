// From pair (commit 889c7bf). Copyright (C) 2026 Bai-ee. SPDX-License-Identifier: AGPL-3.0-only
// PAIR approximate step chance/condition playback. Pure ESM. Source: spec 3.8.
import { describeValue, VALUE_MAX } from './step-word.mjs';
import { makeRng } from '../util/rng.mjs';

/** Roll 0..255 from an rng. */
export function roll255(rng) { return Math.floor(rng() * 256); }

/** Roll threshold for a percent: roll < (pct*256+50)/100 fires (integer division per spec wording). */
export function percentThreshold(pct) { return Math.floor((pct * 256 + 50) / 100); }

/**
 * Effective value: the step's own value if it is not none, else the track default.
 * (45 ALWAYS counts as an own value and overrides the default.) Out of range = none.
 */
export function effectiveValue(own, trackDefault = 0) {
  const o = describeValue(own);
  if (o.kind !== 'none') return o.value;
  const d = trackDefault >= 0 && trackDefault <= VALUE_MAX - 1 ? describeValue(trackDefault) : describeValue(0);
  return d.value;
}

/**
 * Decide whether a step fires.
 * @param {number} value word-25 value (0..45; other = none)
 * @param {number} pass pattern pass count since PLAY or pattern change (0-based)
 * @param {{roll?: number, rng?: ()=>number, trackDefault?: number}} [ctx]
 *   `roll` 0..255 is used for percent values; else drawn from `rng`. A percent
 *   value with neither given throws. Pass the SAME roll to a step's retriggers.
 */
export function fires(value, pass, ctx = {}) {
  if (!Number.isInteger(pass) || pass < 0) throw new RangeError('pass must be an integer >= 0');
  const e = describeValue(effectiveValue(value, ctx.trackDefault ?? 0));
  switch (e.kind) {
    case 'none': case 'always': return true;
    case 'first': return pass === 0;
    case 'notFirst': return pass > 0;
    case 'cond': return pass % e.b === e.a - 1;
    case 'percent': {
      let r = ctx.roll;
      if (r === undefined) {
        if (!ctx.rng) throw new TypeError('percent value needs roll or rng');
        r = roll255(ctx.rng);
      }
      return r < percentThreshold(e.percent);
    }
    default: return true;
  }
}

/**
 * Fire sequence for one step over `passes` passes with a seeded RNG
 * (one roll per pass for percent values).
 */
export function simulate(value, passes, seed = 1, trackDefault = 0) {
  const rng = makeRng(seed);
  const out = [];
  for (let p = 0; p < passes; p += 1) out.push(fires(value, p, { rng, trackDefault }));
  return out;
}

export { makeRng };
