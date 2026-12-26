// SP-16 preview, EMBER view: SCENE MANAGER and pop-up models. Pure functions (no React, no project writes): they turn the preview's scene, pattern, follow
// and tempo state into what the page draws, and the SCENE MANAGER dock. Every edit goes back through functions handed in as `ops`.
import {
  BANK_NAMES, ruleOf, actText, targetText, ACT, sceneLabel,
} from './sp16-bank-follow-timing-view.js';
import { two } from './sp16-lcd-consts.js';

const DASH = '--';
const SCENE_CELLS = 16;
const PATTERN_CELLS = 16;
export { SP16_BPM_MIN as BPM_MIN, SP16_BPM_MAX as BPM_MAX } from './sp16-bpm-edit.js';

/** The 16 scene cells of a bank. `sel` is the selected scene slot, `playing` the slot that sounds, `focus` the selector position (0..15). */
export function sceneCells(bank, scenesBySlot, { sel = -1, playing = -1, focus = -1 } = {}) {
  return Array.from({ length: SCENE_CELLS }, (_, i) => {
    const slot = bank * SCENE_CELLS + i;
    const sc = scenesBySlot.get(slot);
    return {
      i, slot, label: two(i + 1), exists: !!sc, name: sc?.name || '', selected: slot === sel, playing: slot === playing, focus: i === focus,
        colour: sc?.colourIndex ?? 0,
    };
  });
}

/** Whole bars of a pattern (16 steps a bar), at least 1. */
export const barsOf = (pattern) => {
  const steps = Number.isInteger(pattern?.realLength) && pattern.realLength > 0 ? pattern.realLength : Number.isInteger(pattern?.length) && pattern.length > 0 ? pattern.length : 16;
  return Math.max(1, Math.ceil(steps / 16));
};

/** "8B" for a pattern longer than one bar, '' for a one bar pattern. */
export const barsTag = (pattern) => (barsOf(pattern) > 1 ? `${barsOf(pattern)}B` : '');

/** The 16 pattern cells of a scene. */
export function patternCells(scene, { sel = -1, playing = -1 } = {}) {
  const byIndex = new Map((scene?.patterns || []).map((p) => [p.index, p]));
  return Array.from({ length: PATTERN_CELLS }, (_, i) => {
    const p = byIndex.get(i);
    return {
      i, label: two(i + 1), exists: !!p, tag: p ? barsTag(p) : '', selected: i === sel, playing: i === playing, follow: !!p?.follow,
    };
  });
}

/** Top right readout: "PATTERN 01 1 BAR". */
export function patternReadout(pattern, index) {
  if (!pattern) return `PATTERN ${two(index + 1)}`;
  const bars = barsOf(pattern);
  return `PATTERN ${two(index + 1)} ${bars} ${bars === 1 ? 'BAR' : 'BARS'}`;
}

/** The first pattern index of a scene (the one a scene pick lands on). */
export const firstPattern = (scene) => (scene?.patterns?.length ? Math.min(...scene.patterns.map((p) => p.index)) : 0);

/** The bank after `bank` in `dir` (+1 or -1) that holds a scene; `bank` itself when it is the only one. */
export function stepBank(has, bank, dir) {
  const n = BANK_NAMES.length;
  for (let k = 1; k <= n; k += 1) { const b = (((bank + dir * k) % n) + n) % n; if (has[b]) return b; }
  return bank;
}

/** One line for the FOLLOW area: what the rule does, or why it cannot be edited. */
export function followLine(scope, rule, { arr = false, hasTarget = true } = {}) {
  if (!hasTarget) return scope === 'scene' ? 'NO SCENE' : 'NO PATTERN HERE';
  const r = ruleOf(rule);
  const head = scope === 'scene' ? 'SCENE FOLLOW' : 'PATTERN FOLLOW';
  if (r.act === ACT.OFF) return `${head} OFF`;
  const to = r.act === ACT.GOTO ? ` ${targetText(r, scope)}` : '';
  const per = r.act === ACT.STOP && r.count === 1 && !r.bars ? '' : ` AFTER ${r.count} ${r.bars ? 'BARS' : 'PLAYS'}`;
  return `${head} ${actText(r)}${to}${per}${r.chance < 100 ? ` ${r.chance}%` : ''}${arr ? ' (ARR ON: IGNORED)' : ''}`;
}

const cell = (id, label, short, text, turn = null) => ({
  id, label, short, text, ratio: null, lockable: false, turn,
});

/**
 * The SCENE MANAGER dock, six cells: SCENE BANK, PATTERN BANK, FOLLOW, AFTER (SCENE) or PLAYS (PATTERN), CHANCE, GOTO.
 * `sm`: { bank, has, scope, rule, ops: { bank(dir), follow(field, delta) } }. PATTERN BANK is read-only (a scene holds one bank of 16 patterns).
 */
export function sceneManagerDock(sm) {
  if (!sm) return [];
  const { bank = 0, has = [true], scope = 'scene', rule, ops = {} } = sm;
  const r = ruleOf(rule);
  const off = r.act === ACT.OFF;
  const f = (field) => (ops.follow ? (d) => ops.follow(field, d) : null);
  return [
    cell('scene-bank', 'SCENE BANK', 'BANK', BANK_NAMES[bank] || DASH, ops.bank && has.filter(Boolean).length > 1 ? (d) => ops.bank(d) : null),
    cell('pattern-bank', 'PATTERN BANK', 'PTN BANK', 'A'),
    cell('follow', scope === 'scene' ? 'SCENE FOLLOW' : 'FOLLOW', scope === 'scene' ? 'S.FOLLOW' : 'FOLLOW', actText(r), f('act')),
    cell('after', scope === 'scene' ? 'AFTER' : 'PLAYS', scope === 'scene' ? 'AFTER' : 'PLAYS',
      off ? DASH : `${r.count}${r.bars ? ' BARS' : ''}`, off ? null : f('count')),
    cell('chance', 'CHANCE', 'CHANCE', off ? DASH : `${r.chance}%`, off ? null : f('chance')),
    cell('goto', 'GOTO', 'GOTO', r.act === ACT.GOTO ? targetText(r, scope) : DASH, r.act === ACT.GOTO ? f('target') : null),
  ];
}

/** Two decimals, like the unit's BPM box. */
export const bpmText = (v) => (Number.isFinite(v) && v > 0 ? Number(v).toFixed(2) : DASH);

/** The BPM / QUANTIZE pop-up: the top row (TAP, BPM, SWING, KEY, QUANTIZE) with what is built. Only BPM is live. */
export const BPM_POPUP_TABS = [
  { id: 'tap', label: 'TAP', live: false },
  { id: 'bpm', label: 'BPM', live: true },
  { id: 'swing', label: 'SWING', live: false },
  { id: 'key', label: 'KEY', live: false },
  { id: 'quantize', label: 'QUANTIZE', live: false },
];

/** The BPM targets: the project tempo, or the shown scene's own tempo (0 follows the project). */
export const BPM_TARGETS = [
  { id: 'scene', label: 'SCENE' },
  { id: 'project', label: 'PROJECT' },
];

/** Steps of the BPM buttons: `coarse` 1 BPM, `fine` 0.1 BPM (the selector uses coarse, SHIFT fine). */
export const BPM_STEPS = { coarse: 1, fine: 0.1 };

/** Selector turn in the BPM pop-up: 1 BPM a click, 0.1 with SHIFT. */
export const bpmJogDelta = (steps, shift) => steps * (shift ? BPM_STEPS.fine : BPM_STEPS.coarse);

/** "03" or "B03" label of the scene on screen. */
export const sceneName = (slot, hasBanks) => sceneLabel(slot, hasBanks);

/** Name line under a scene cell grid: "SCENE B03 NAME". */
export const sceneTitle = (slot, name, hasBanks) => `SCENE ${sceneLabel(slot, hasBanks)}${name ? ` ${name}` : ''}`;

/** The SCENE MANAGER dock arguments from the preview's `sm` bundle (see Sp16Preview). */
export const smDockArgs = (sm) => (sm ? {
  bank: sm.bank, has: sm.bankInf.has, scope: sm.followScope, rule: sm.followRule, ops: { bank: sm.bankStep, follow: sm.stepFollow },
} : null);
