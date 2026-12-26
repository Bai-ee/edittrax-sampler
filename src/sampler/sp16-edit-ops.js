// Loop Studio: the pattern edit-op list (layer 1): validate, clean and compact the ops the preview keeps and the server receives.

import { bad, isInt } from './sp16-edit-error.js';
import { MAX_SCENES, MAX_PATTERNS } from './ember/scene/banks.mjs';
import { VALUE_MAX } from './ember/pattern/step-word.mjs';
import { STOCK_STEPS, MAX_STEPS, MIN_LENGTH } from './ember/pattern/long-pattern.mjs';
import { PADS_PER_SCENE } from './sp16-format/constants.js';
import { isSceneOp, cleanSceneOp, pushSceneOp } from './sp16-scene-edit.js';
import { isArrangementOp, cleanArrangementOp, pushArrangementOp } from './sp16-arrangement-edit.js';
import { isFxOp, cleanFxOp, pushFxOp } from './sp16-fx-edit.js';
import { isTrackOp, cleanTrackOp, pushTrackOp } from './sp16-track-edit.js';
import { isSampleOp, cleanSampleOp, pushSampleOp } from './sp16-sample-edit.js';
import { isLockOp, cleanLockOp } from './sp16-step-lock-edit.js';

export const SP16_EDIT_MAX_OPS = 4096;
export const TRACKS = PADS_PER_SCENE;

// ── 1. the op list ──────────────────────────────────────────────────────────

/** Validates and normalises one op (drops unknown keys). Throws BAD_EDIT. */
export function cleanPatternOp(raw) {
  if (!raw || typeof raw !== 'object') throw bad('edit is not an object');
  const { op } = raw;
  if (isFxOp(raw)) return cleanFxOp(raw);
  if (isTrackOp(raw)) return cleanTrackOp(raw);
  if (isSampleOp(raw)) return cleanSampleOp(raw);
  if (isArrangementOp(raw)) return cleanArrangementOp(raw);
  if (isSceneOp(raw)) return cleanSceneOp(raw);
  if (isLockOp(raw)) return cleanLockOp(raw);
  const where = { scene: raw.scene, pattern: raw.pattern };
  if (!isInt(where.scene, 0, MAX_SCENES - 1)) throw bad(`scene must be 0-${MAX_SCENES - 1}`);
  if (!isInt(where.pattern, 0, MAX_PATTERNS - 1)) throw bad(`pattern must be 0-${MAX_PATTERNS - 1}`);
  if (op === 'clear') return { op, ...where };
  if (op === 'length') {
    if (!isInt(raw.length, MIN_LENGTH, MAX_STEPS)) throw bad(`length must be ${MIN_LENGTH}-${MAX_STEPS}`);
    return { op, ...where, length: raw.length };
  }
  if (op !== 'step' && op !== 'vel' && op !== 'prob') throw bad(`unknown edit "${String(op).slice(0, 12)}"`);
  if (!isInt(raw.track, 0, TRACKS - 1)) throw bad('track must be 0-15');
  if (!isInt(raw.step, 0, MAX_STEPS - 1)) throw bad(`step must be 0-${MAX_STEPS - 1}`);
  const base = { op, ...where, track: raw.track, step: raw.step };
  if (op === 'vel') {
    if (raw.velocity !== null && !isInt(raw.velocity, 1, 127)) throw bad('velocity must be 1-127 or null');
    return { ...base, velocity: raw.velocity };
  }
  if (op === 'prob') {
    if (raw.prob !== null && !isInt(raw.prob, 0, VALUE_MAX)) throw bad(`prob must be 0-${VALUE_MAX} or null`);
    return { ...base, prob: raw.prob === 0 ? null : raw.prob };
  }
  if (typeof raw.on !== 'boolean') throw bad('on must be true or false');
  if (raw.velocity !== undefined && raw.velocity !== null && !isInt(raw.velocity, 1, 127)) throw bad('velocity must be 1-127');
  return raw.on && isInt(raw.velocity, 1, 127) ? { ...base, on: true, velocity: raw.velocity } : { ...base, on: raw.on };
}

/** Validates a whole list (array, at most SP16_EDIT_MAX_OPS). Returns the cleaned copy. */
export function cleanPatternOps(ops) {
  if (!Array.isArray(ops)) throw bad('edits must be a list');
  if (ops.length > SP16_EDIT_MAX_OPS) throw bad('too many edits');
  return ops.map(cleanPatternOp);
}

const sameCell = (a, b) => a.scene === b.scene && a.pattern === b.pattern && a.track === b.track && a.step === b.step;
const samePattern = (a, b) => a.scene === b.scene && a.pattern === b.pattern;
const isCellOp = (o) => o.op === 'step' || o.op === 'vel' || o.op === 'prob' || o.op === 'lock';

/**
 * Adds one op to the list and keeps the list small (the server takes a compact list): a step op replaces every earlier op on that step, a
 * vel / prob op replaces the earlier one of its own kind, a clear drops the earlier step edits of its pattern, a later length replaces the
 * earlier one. Arrangement ops: see pushArrangementOp. Returns a new list.
 */
export function pushPatternOp(ops, next) {
  const op = cleanPatternOp(next);
  if (isFxOp(op)) return pushFxOp(ops, op);
  if (isTrackOp(op)) return pushTrackOp(ops, op);
  if (isSampleOp(op)) return pushSampleOp(ops, op);
  if (isArrangementOp(op)) return pushArrangementOp(ops, op);
  if (isSceneOp(op)) return pushSceneOp(ops, op);
  let list = ops;
  if (op.op === 'clear') list = ops.filter((o) => !(isCellOp(o) && samePattern(o, op)));
  else if (op.op === 'length') {
    // A new length replaces the old one and drops the extension-step edits (step 64 and up) the pattern no longer reaches: no dead end after grow /
    // edit / shrink.
    list = ops.filter((o) => !(o.op === 'length' && samePattern(o, op)) && !(isCellOp(o) && samePattern(o,
      op) && o.step >= STOCK_STEPS && o.step >= op.length));
  }
  else if (op.op === 'step') list = ops.filter((o) => !(isCellOp(o) && sameCell(o, op)));
  else {
    const prior = ops.findLast((o) => o.op === 'step' && sameCell(o, op));
    list = ops.filter((o) => !(o.op === op.op && sameCell(o, op) && (op.op !== 'lock' || o.kind === op.kind)));
    // A velocity edit on a step this list switched on folds into that step op, in place (the cell's later prob / lock ops must stay after it).
    if (op.op === 'vel' && prior?.on) {
      const bare = { ...prior };
      delete bare.velocity;
      const folded = op.velocity === null ? bare : { ...bare, velocity: op.velocity };
      return list.map((o) => (o === prior ? folded : o));
    }
  }
  return [...list, op];
}

/** True when the list changes the length of this pattern (the screen then shows the edited length at once, not the playing pattern's). */
export const hasLengthOp = (ops, scene, pattern) => ops.some((o) => o.op === 'length' && o.scene === scene && o.pattern === pattern);
