// SP-16 preview bank, follow and timing view helpers: bank labels, follow action rule stepping and texts, per-track timing stepping and texts.
// Pure functions; the screen state lives in Sp16Preview.
import { clamp } from './sp16-preview-ui.js';
import { two } from './sp16-lcd-consts.js';
import { BANK_NAMES, SLOTS_PER_BANK, nextSceneIndex } from './ember/scene/banks.mjs';
import { ACT, ACT_NAMES, normalizeRule } from './ember/scene/follow.mjs';
import { RATE_LABELS, DEFAULT_RATE } from './ember/scene/track-timing.mjs';


export { BANK_NAMES, ACT };

/** "B03" for scene index 18 once the project has banks (or the shown bank is not A), else the plain "03". */
export const sceneLabel = (slot, showBank) => `${showBank ? BANK_NAMES[slot >> 4] : ''}${two((slot & 15) + 1)}`;

/** { has: boolean[4] (a scene exists in the bank), next: index of the next free scene or null, bankAFull: bool } of a project's scenes. */
export function bankInfo(scenes) {
  const slots = (scenes || []).map((s) => s.slot);
  const has = BANK_NAMES.map((_, b) => slots.some((s) => s >> 4 === b));
  const present = new Set(slots);
  const bankAFull = Array.from({ length: SLOTS_PER_BANK }, (_, i) => present.has(i)).every(Boolean);
  return { has, next: nextSceneIndex(slots), bankAFull };
}

/** The next bank (after `bank`, wrapping) that holds a scene, or `bank` when it is the only one. */
export function nextBankWithScenes(has, bank) {
  for (let i = 1; i <= BANK_NAMES.length; i += 1) { const b = (bank + i) % BANK_NAMES.length; if (has[b]) return b; }
  return bank;
}

/** Why NEW SCENE is unavailable, or '' when it is. */
export function newSceneBlocker(info) {
  if (info.next === null) return 'ALL 64 SCENES IN USE';
  if (!info.bankAFull) return 'BANK A NEEDS ALL 16 SCENES FIRST';
  return '';
}

export const ACT_TEXT = ACT_NAMES;

/** The rule a follow control edits: the stored one, or OFF. */
export const ruleOf = (rule) => normalizeRule(rule || { act: ACT.OFF });

/** The rule with `field` stepped by `delta` (act wraps over the nine actions; count 1..64; chance 1..100 in steps of 5; target 0..63). Chance steps from 100 as 95, 90 ... 5, 1. */
export function stepRule(rule, field, delta, { shift = false } = {}) {
  const r = ruleOf(rule);
  if (field === 'act') return { ...r, act: (((r.act + delta) % 9) + 9) % 9 };
  if (field === 'count') return { ...r, count: clamp(r.count + delta * (shift ? 8 : 1), 1, 64) };
  if (field === 'chance') {
    const next = r.chance + delta * 5;
    return { ...r, chance: clamp(delta < 0 && next < 5 ? 1 : delta > 0 && r.chance === 1 ? 5 : next, 1, 100) };
  }
  if (field === 'target') return { ...r, target: clamp(r.target + delta * (shift ? 4 : 1), 0, 63) };
  if (field === 'bars') return { ...r, bars: !r.bars };
  return r;
}

/** "NEXT", "GOTO" ... for the act, "OFF" for none. */
export const actText = (rule) => ACT_TEXT[ruleOf(rule).act];

/** Target text of a GOTO: a scene as "B03" (scene scope) or the pattern number (pattern scope). */
export const targetText = (rule, scope) => (scope === 'scene' ? sceneLabel(ruleOf(rule).target, true) : two(ruleOf(rule).target + 1));

/** One-line summary of a rule for the LCD OSD, e.g. "NEXT EVERY 2 PLAYS 50%". */
export function ruleSummary(rule, scope) {
  const r = ruleOf(rule);
  if (r.act === ACT.OFF) return 'FOLLOW OFF';
  const to = r.act === ACT.GOTO ? ` ${targetText(r, scope)}` : '';
  const every = r.act === ACT.STOP && r.count === 1 && !r.bars ? '' : ` EVERY ${r.count} ${r.bars ? 'BARS' : 'PLAYS'}`;
  return `${ACT_TEXT[r.act]}${to}${every}${r.chance < 100 ? ` ${r.chance}%` : ''}`;
}

// ── per-track timing ────────────────────────────────────────────────────────

export const RESET_TEXT = ['FREE', 'PTN', '1B', '2B', '4B', '8B', '16B'];
export const rateText = (rate) => RATE_LABELS[clamp(Number.isInteger(rate) ? rate : DEFAULT_RATE, 0, 5)];

/** A track's timing as the screen shows it: { length, start, rate } (defaults when the pattern has no timing). */
export const trackTimingOf = (timing, track) => ({
  length: timing?.lengths?.[track] ?? 0, start: timing?.starts?.[track] ?? 0, rate: timing?.rates?.[track] ?? DEFAULT_RATE,
});

/** The value of `field` stepped by `delta` (length 0..256, start 0..255, +-16 with `shift`; rate 0..5 clamped; reset 0..6 wraps). */
export function stepTiming(field, value, delta, { shift = false } = {}) {
  if (field === 'length') return clamp(value + delta * (shift ? 16 : 1), 0, 256);
  if (field === 'start') return clamp(value + delta * (shift ? 16 : 1), 0, 255);
  if (field === 'rate') return clamp(value + delta, 0, 5);
  return (((value + delta) % 7) + 7) % 7;
}

/** "ST 13": the loop start shown one-based like a step number; length 0 reads "PTN" (the pattern length). */
export const lengthText = (length) => (length > 0 ? String(length) : 'PTN');
export const startText = (start) => String(start + 1);

/** True when the pattern carries any bank, follow or timing data the preview marks with the EMBER tag. */
export const emberInUse = ({ scene, pattern }) => !!scene && (scene.slot >= 16 || !!scene.follow || !!pattern?.follow || !!pattern?.timing);
