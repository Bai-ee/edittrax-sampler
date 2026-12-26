// Small numeric helpers shared by the SP-16 audio, FX and UI modules. Pure, no imports.

/** `v` limited to lo..hi. NaN stays NaN; callers that can see one pass it through `finiteOr` first. */
export const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

/** `v` limited to 0..1; a non-finite value reads as 0. */
export const clamp01 = (v) => clamp(Number.isFinite(v) ? v : 0, 0, 1);

/** `v` rounded to the nearest integer, then limited to min..max. No finite check: a NaN stays NaN. */
export const clampInt = (v, min, max) => Math.min(max, Math.max(min, Math.round(v)));

/** `v` when it is a finite number, else `def`. */
export const finiteOr = (v, def) => (Number.isFinite(v) ? v : def);

/** `v` when it is a finite number, else undefined. */
export const finiteOrUndef = (v) => finiteOr(v, undefined);

/** Decibels to a linear amplitude factor (0 dB = 1). */
export const dbToGain = (db) => 10 ** (db / 20);

/** Cents to a frequency or playback-rate ratio (1200 cents = 2). */
export const centsToRatio = (cents) => 2 ** (cents / 1200);
