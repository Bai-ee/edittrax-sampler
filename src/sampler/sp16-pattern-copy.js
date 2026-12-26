// SP-16 pattern copy / paste and track clear, written as ordinary edit ops (sp16-pattern-edit.js), so the save path and the step format stay the ones
// already proven: a paste is `clear` + `length` + one `step` op per trigger (with its velocity) + its `prob` and `lock` ops (PITCH, SLICE, every raw lock
// the reader decodes: hold, offset, retrigger, volume, pan, send; HALF / PARAM trigger flags) + the pattern's per-track timing, reset and follow rule.
// Pure ESM.
import { RAW_LOCK_KINDS } from './sp16-step-lock-edit.js';
import { DEFAULT_RATE } from './ember/scene/track-timing.mjs';
import { ruleEqual } from './sp16-scene-edit.js';
import { PADS_PER_SCENE } from './sp16-format/constants.js';

const MIN_LENGTH = 4;
const TRACKS = PADS_PER_SCENE;
const timingOf = (p) => p?.timing || { lengths: Array(TRACKS).fill(0), starts: Array(TRACKS).fill(0), rates: Array(TRACKS).fill(DEFAULT_RATE), reset: 0 };

/**
 * `timing` / `reset` / `follow` ops that give the pattern at `where` the timing and follow rule of `src`; `dest` (the target's view pattern) skips
 * what already matches.
 */
function patternPropOps(src, where, dest) {
  const ops = [];
  const a = timingOf(src);
  const b = dest ? timingOf(dest) : null;
  for (let t = 0; t < TRACKS; t += 1) {
    const same = b && a.lengths[t] === b.lengths[t] && a.starts[t] === b.starts[t] && a.rates[t] === b.rates[t];
    if (!same && (b || src?.timing)) ops.push({ op: 'timing', ...where, track: t, length: a.lengths[t], start: a.starts[t], rate: a.rates[t] });
  }
  if ((b ? a.reset !== b.reset : !!src?.timing)) ops.push({ op: 'reset', ...where, mode: a.reset });
  if (dest ? !ruleEqual(src?.follow, dest.follow) : !!src?.follow) ops.push({ op: 'follow', ...where, rule: src?.follow || { act: 0 } });
  return ops;
}

/** Every event of a view pattern (stock + extension). */
const eventsOf = (pattern) => [...(pattern?.events || []), ...(pattern?.extEvents || [])];

/**
 * Ops that make pattern `to` ({ scene, pattern }) a copy of the view pattern `src`. `dest` = the target's view pattern (optional): with it, timing and
 * follow ops are sent only where they differ; without it, they are sent only when the source has any (a target's own timing / follow then stays).
 * @returns {object[]} empty when there is nothing to copy (no source, a legacy pattern)
 */
export function patternPasteOps(src, to, dest) {
  if (!src || src.legacy || !to) return [];
  const where = { scene: to.scene, pattern: to.pattern };
  const length = Math.max(MIN_LENGTH, src.realLength || src.length || 16);
  const ops = [{ op: 'clear', ...where }, { op: 'length', ...where, length }];
  for (const e of eventsOf(src)) {
    if (e.stepIndex >= length) continue;
    const at = { ...where, track: e.trackIndex, step: e.stepIndex };
    ops.push(Number.isInteger(e.velocity) && e.velocity >= 1 ? { op: 'step', ...at, on: true, velocity: e.velocity } : { op: 'step', ...at, on: true });
    if (Number.isInteger(e.prob) && e.prob > 0) ops.push({ op: 'prob', ...at, prob: e.prob });
    if (Number.isInteger(e.pitch)) ops.push({ op: 'lock', ...at, kind: 'pitch', value: Math.max(-2400, Math.min(2400, e.pitch)) });
    if (e.slice && Number.isInteger(e.slice.startFrame) && e.slice.lengthFrames > 0) ops.push({ op: 'lock', ...at, kind: 'slice',
      value: { start: e.slice.startFrame, length: e.slice.lengthFrames } });
    for (const kind of RAW_LOCK_KINDS) if (Number.isInteger(e[kind])) ops.push({ op: 'lock', ...at, kind, value: e[kind] });
    if (Number.isInteger(e.trigFlags)) ops.push({ op: 'lock', ...at, kind: 'trig', value: e.trigFlags }); // last: after the slice words
  }
  return [...ops, ...patternPropOps(src, where, dest)];
}

/** Ops that turn off every trigger of `track` in the view pattern (scene / pattern indices given). */
export function trackClearOps(pattern, scene, patternIndex, track) {
  return eventsOf(pattern).filter((e) => e.trackIndex === track).map((e) => ({
    op: 'step', scene, pattern: patternIndex, track, step: e.stepIndex, on: false,
  }));
}
