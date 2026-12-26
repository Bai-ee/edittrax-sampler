// Loop Studio: the pattern edit view layer (layer 2): ops applied to the reader's scene model, so the player plays an edit at once.

import { STOCK_STEPS } from './ember/pattern/long-pattern.mjs';
import { newSceneModel, timingWith, ruleEqual, viewRule } from './sp16-scene-edit.js';
import { isArrangementOp } from './sp16-arrangement-edit.js';
import { isFxOp, fxWithOps } from './sp16-fx-edit.js';
import { isTrackOp, tracksWithOps } from './sp16-track-edit.js';
import { isSampleOp, tracksWithSampleOps } from './sp16-sample-edit.js';
import { eventWithLock } from './sp16-step-lock-edit.js';

function viewCopy(pattern) {
  return { ...pattern, events: pattern.events.map((e) => ({ ...e })), extEvents: (pattern.extEvents || []).map((e) => ({ ...e })) };
}

const byStock = (a, b) => a.trackIndex - b.trackIndex || a.stepIndex - b.stepIndex;
const byExt = (a, b) => a.stepIndex - b.stepIndex || a.trackIndex - b.trackIndex;

function applyViewOp(pattern, op) {
  if (op.op === 'follow') { const rule = viewRule(op.rule); if (rule) pattern.follow = rule; else delete pattern.follow; return; }
  if (op.op === 'timing' || op.op === 'reset') {
    const timing = timingWith(pattern.timing, op);
    if (timing) pattern.timing = timing; else delete pattern.timing;
    return;
  }
  const list = op.step >= STOCK_STEPS ? pattern.extEvents : pattern.events;
  const at = op.op === 'clear' || op.op === 'length' ? -1 : list.findIndex((e) => e.trackIndex === op.track && e.stepIndex === op.step);
  if (op.op === 'clear') { pattern.events = []; pattern.extEvents = []; return; }
  if (op.op === 'length') {
    pattern.realLength = op.length;
    pattern.length = Math.min(op.length, STOCK_STEPS); // a long pattern stores Length 64
    return;
  }
  if (op.op === 'lock') { if (at >= 0) list[at] = eventWithLock(list[at], op); return; }
  if (op.op === 'vel' || op.op === 'prob') {
    if (at < 0) return;
    const key = op.op === 'vel' ? 'velocity' : 'prob';
    const value = op.op === 'vel' ? op.velocity : op.prob;
    const ev = { ...list[at] };
    if (value === null) delete ev[key]; else ev[key] = value;
    list[at] = ev;
    return;
  }
  if (!op.on) { if (at >= 0) list.splice(at, 1); return; }
  if (at >= 0) {
    if (op.velocity !== undefined) list[at] = { ...list[at], velocity: op.velocity };
    return;
  }
  const ev = { trackIndex: op.track, stepIndex: op.step };
  if (op.velocity !== undefined) ev.velocity = op.velocity;
  list.push(ev);
  list.sort(op.step >= STOCK_STEPS ? byExt : byStock);
}

/** The patterns of one scene with `ops` applied (new objects for the edited patterns, the rest shared). Legacy patterns are never edited. */
export function patternsWithOps(patterns, ops, slot) {
  const mine = ops.filter((o) => !isFxOp(o) && !isTrackOp(o) && !isSampleOp(o) && !isArrangementOp(o) && o.op !== 'scene-add' && o.pattern !== null && o.scene === slot);
  if (!mine.length) return patterns;
  const copies = new Map();
  for (const op of mine) {
    const base = patterns.find((p) => p.index === op.pattern);
    if (!base || base.legacy) continue;
    if (!copies.has(op.pattern)) copies.set(op.pattern, viewCopy(base));
    applyViewOp(copies.get(op.pattern), op);
  }
  // the reader's rule: extension steps exist only while the final length is long (the saved file keeps the block, the reader drops it)
  for (const copy of copies.values()) if (!(copy.realLength > STOCK_STEPS)) copy.extEvents = [];
  return patterns.map((p) => copies.get(p.index) || p);
}

/**
 * `current` scenes (tempo edits already applied) with the step edits `ops` laid over the file's own patterns (`baseScenes`).
 * A scene no op touches keeps its object; a scene that was edited before and no longer is gets its original patterns back.
 */
export function scenesWithPatternOps(current, baseScenes, ops) {
  let baseList = baseScenes;
  let currentList = current;
  // scene-add: the new scene is built from the file's scene (plus earlier adds); an edited source is copied through the ops the caller replays
  for (const add of ops) {
    if (add.op !== 'scene-add') continue;
    const model = newSceneModel(baseList, add);
    if (!model) continue;
    baseList = [...baseList.filter((s) => s.slot !== model.slot), model];
    if (!currentList.some((s) => s.slot === model.slot)) currentList = [...currentList, model];
  }
  const baseBySlot = new Map(baseList.map((s) => [s.slot, s]));
  return currentList.map((scene) => {
    const base = baseBySlot.get(scene.slot);
    if (!base) return scene;
    const patterns = patternsWithOps(base.patterns, ops, scene.slot);
    const sceneFollow = ops.findLast((o) => o.op === 'follow' && o.pattern === null && o.scene === scene.slot);
    const follow = sceneFollow ? viewRule(sceneFollow.rule) : base.follow;
    const followChanged = !ruleEqual(follow, scene.follow);
    const fx = fxWithOps(base.fx, ops, scene.slot); // the FX page's edits (slots, sends, outputs, bus mode)
    const fxChanged = fx !== scene.fx;
    // + BROWSE / SAMPLING/EDIT (sample, region, slices) // the EMBER track pages' edits (volume, pan, PLAYBACK, AMP ENVELOPE, LFO)
    let tracks = tracksWithSampleOps(tracksWithOps(base.tracks, ops, scene.slot), ops, scene.slot);
    const outs = ops.filter((o) => o.op === 'fx-out' && o.scene === scene.slot); // the pad's `assign` is read from the same leaf as fx out
    if (Array.isArray(tracks) && outs.some((o) => tracks[o.track] && tracks[o.track].assign !== o.out)) {
      tracks = [...tracks];
      for (const o of outs) if (tracks[o.track]) tracks[o.track] = { ...tracks[o.track], assign: o.out };
    }
    const tracksChanged = tracks !== scene.tracks;
    if (patterns === scene.patterns && !followChanged && !fxChanged && !tracksChanged) return scene;
    let next = scene;
    if (patterns !== scene.patterns) {
      const hasEvents = patterns.some((p) => p.events.length > 0 || (p.extEvents || []).length > 0);
      const hasSample = scene.tracks.some((t) => t.sample);
      next = { ...scene, patterns, empty: !hasSample && !hasEvents };
    }
    if (followChanged) { next = { ...next }; if (follow) next.follow = follow; else delete next.follow; }
    if (fxChanged) next = { ...next, fx };
    if (tracksChanged) next = { ...next, tracks };
    return next;
  });
}

/** Number of set steps `track` has in the pattern's first 64 steps, as a Set of step indices (for the step keys). */
export function stepSetOf(pattern, track) {
  const out = new Set();
  for (const e of pattern?.events || []) if (e.trackIndex === track) out.add(e.stepIndex);
  return out;
}

/** The probability / condition value (1..45) of a step in the view model, or undefined (none). */
export function stepProbOf(pattern, track, step) {
  const list = step >= STOCK_STEPS ? pattern?.extEvents : pattern?.events;
  return (list || []).find((e) => e.trackIndex === track && e.stepIndex === step)?.prob;
}

/** The velocity lock of a step in the view model, or undefined. */
export function stepVelocityOf(pattern, track, step) {
  const list = step >= STOCK_STEPS ? pattern?.extEvents : pattern?.events;
  return (list || []).find((e) => e.trackIndex === track && e.stepIndex === step)?.velocity;
}
