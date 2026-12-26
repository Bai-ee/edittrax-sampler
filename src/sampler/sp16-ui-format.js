// Loop Studio SP-16 PREVIEW unit: number and text formats (clamp, bar.beat.step, pages, knob maths, parameter labels).
import { two } from './sp16-lcd-consts.js';

export const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
export const clamp01 = (v) => clamp(Number.isFinite(v) ? v : 0, 0, 1);

/** Long names keep their head and tail: "WHU_122_x_h_Lp_16" -> "WHU_122...h_Lp_16" (three periods, `max` chars total). */
export function middleEllipsis(text, max = 17) {
  const s = String(text ?? '');
  if (max < 5 || s.length <= max) return s;
  const keep = max - 3;
  const head = Math.ceil(keep / 2);
  const tail = keep - head;
  return `${s.slice(0, head)}...${s.slice(s.length - tail)}`;
}

const pad3 = (n) => String(n).padStart(3, '0');

/** BAR.BEAT.STEP of a zero-based 16th step: step 0 -> "001:01:01", step 18 -> "002:01:03". */
export function barBeatStep(step) {
  const s = Math.max(0, Math.floor(Number(step) || 0));
  return `${pad3(Math.floor(s / 16) + 1)}:${two(Math.floor((s % 16) / 4) + 1)}:${two((s % 4) + 1)}`;
}

/** Phone: the same position as barBeatStep, short enough for a narrow header cell: 1.1.1 .. 4.4.4 (bar, beat, step). */
export function barBeatStepShort(step) {
  const s = Math.max(0, Math.floor(Number(step) || 0));
  return `${Math.floor(s / 16) + 1}.${Math.floor((s % 16) / 4) + 1}.${(s % 4) + 1}`;
}

/** Pages of 16 steps for a pattern length (1..64): 1..4. */
export function pageCount(length) {
  const n = Number.isFinite(length) && length > 0 ? Math.floor(length) : 16;
  return clamp(Math.ceil(n / 16), 1, 4);
}
export const pageOfStep = (step) => clamp(Math.floor(Math.max(0, Number(step) || 0) / 16), 0, 3);
/** Bar LED of a step in a long pattern (up to 256 steps): the bar inside its 64-step block, 0..3. Equals pageOfStep below step 64. */
export const barLedOfStep = (step) => Math.floor(Math.max(0, Number(step) || 0) / 16) % 4;

/** The 16 keys of a page: [{ key: 0..15, step, inRange }] (inRange false past the pattern length). */
export function pageKeys(page, length) {
  const p = clamp(Math.floor(page) || 0, 0, 3);
  const len = Number.isFinite(length) && length > 0 ? length : 16;
  return Array.from({ length: 16 }, (_, key) => ({ key, step: p * 16 + key, inRange: p * 16 + key < len }));
}

/** Zero-based steps (within the whole pattern, extension steps 64+ of a long pattern included) where `track` has an event. */
export function trackEventSteps(pattern, track) {
  const out = new Set();
  if (!pattern || pattern.legacy) return out;
  for (const e of [...(pattern.events || []), ...(pattern.extEvents || [])]) if (e.trackIndex === track && Number.isInteger(e.stepIndex)) out.add(e.stepIndex);
  return out;
}

// ── knobs: value 0..1 ──
/** Drag up (dyPx > 0) raises the value; a full sweep takes `travel` px. */
export const knobDrag = (v0, dyPx, travel = 180) => clamp01(v0 + dyPx / travel);
/** Wheel down (deltaY > 0) lowers the value; ~5 % per notch. */
export const knobWheel = (v, deltaY) => clamp01(v - Math.sign(deltaY || 0) * 0.05);
/** Dial pointer angle in degrees: -135 at 0 to +135 at 1. */
export const knobAngle = (v) => -135 + 270 * clamp01(v);

export const fmtPercent = (v) => `${Math.round(clamp01(v) * 100)}`;
export const fmtHz = (hz) => (hz >= 1000 ? `${(hz / 1000).toFixed(hz >= 10000 ? 1 : 2)} kHz` : `${Math.round(hz)} Hz`);

// ── screen parameter formats ──
export function stretchLabel(mode) {
  if (mode === 'MT') return 'M.TMP';
  if (!mode || mode === 'Off') return 'OFF';
  if (/^r/i.test(String(mode))) return 'RSMPL';
  return String(mode).toUpperCase().slice(0, 5);
}
export function panLabel(pan) {
  const p = Math.round(Number(pan) || 0);
  if (p === 0) return 'C';
  return p < 0 ? `L ${-p}` : `R ${p}`;
}
/** pitchCent / 100 as semitones with a sign: 0 -> "0.00", 250 -> "+2.50". */
export function pitchLabel(cent) {
  const s = (Number(cent) || 0) / 100;
  return `${s > 0 ? '+' : ''}${s.toFixed(2)}`;
}
export const triggerLabel = (mode) => (mode === 'Gate' ? 'Gate' : 'OneShot');
