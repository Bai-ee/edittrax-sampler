// SP-16 preview: the pattern edit state (REC armed, the edit list, the selected step) and the actions that change it.
// The edit list (sp16-pattern-edit.js) is laid over the file's own scenes and pushed into the player, so an edit is heard on the next step.
// The file as opened is never modified: `projectRef.current.scenes` stays the base, `projectNowRef.current` is the project with tempo + step edits.
import { useCallback, useMemo, useRef, useState } from 'react';
import { pushPatternOp, scenesWithPatternOps, arrangementWithOps, SP16_EDIT_MAX_OPS } from './sp16-pattern-edit.js';
import { stepProb } from './sp16-prob-block-view.js';
import { isArrangementOp } from './sp16-arrangement-edit.js';
import { nextSceneIndex, MAX_SCENES } from './ember/scene/banks.mjs';

const VELOCITY_STEP = 8; // coarse nudge; SHIFT nudges by 1
const clampVel = (v) => Math.min(127, Math.max(1, Math.round(v)));

/**
 * @param {object} o
 * @param {{current:object|null}} o.projectRef the reader result as opened (its `scenes` are the base)
 * @param {{current:object|null}} o.projectNowRef the project the screen shows (tempo edits applied)
 * @param {(p:object)=>void} o.setProject
 * @param {{current:object|null}} o.playerRef
 * @param {()=>void} [o.onEdited] called after every edit (the caller forgets a "saved" mark)
 * @param {(arrangement:object|null)=>void} [o.onArrangement] called when an edit changed the arrangement rows (the caller stops the transport and
 * hands them to the player)
 */
export default function useSp16PatternEdit({
  projectRef, projectNowRef, setProject, playerRef, onEdited, onArrangement,
}) {
  const [ops, setOps] = useState([]);
  const opsRef = useRef([]);
  const [armed, setArmed] = useState(false); // REC: the step keys program the selected pad
  const [focus, setFocus] = useState(null); // { scene, pattern, track, step }: the step the velocity control edits

  const commit = useCallback((next, arrChanged = false) => {
    const p = projectNowRef.current;
    const base = projectRef.current;
    if (!p || !base) return;
    const scenes = scenesWithPatternOps(p.scenes, base.scenes, next);
    const { arrangement, playArrangement } = arrangementWithOps(base.arrangement, next);
    const nextProject = { ...p, scenes, arrangement, playArrangement: playArrangement === undefined ? base.playArrangement : playArrangement };
    opsRef.current = next; setOps(next);
    projectNowRef.current = nextProject; setProject(nextProject);
    if (arrChanged) onArrangement?.(arrangement); // only an arrangement op stops the transport and re-hands the rows to the player
    playerRef.current?.setScenes(scenes);
    onEdited?.();
  }, [projectRef, projectNowRef, setProject, playerRef, onEdited, onArrangement]);

  const push = useCallback((op) => commit(pushPatternOp(opsRef.current, op), isArrangementOp(op)), [commit]);

  /** A step key tap: toggles `at.step` of `at.track`. `isOn` is the step as the screen shows it now. */
  const toggleStep = useCallback((at, isOn) => {
    push({ op: 'step', ...at, on: !isOn });
    setFocus(isOn ? null : { ...at });
  }, [push]);

  const nudgeVelocity = useCallback((delta, current, fine) => {
    if (!focus) return;
    const from = Number.isFinite(current) ? current : (delta > 0 ? 127 - VELOCITY_STEP : 127);
    const next = clampVel(from + delta * (fine ? 1 : VELOCITY_STEP));
    push({ op: 'vel', ...focus, velocity: next });
  }, [focus, push]);

  /** Steps the selected step's probability / condition along the 0..45 table (wraps). `current` = the value as the screen shows it (undefined = none). */
  const nudgeProb = useCallback((delta, current) => { if (focus) push({ op: 'prob', ...focus, prob: stepProb(current, delta) || null }); }, [focus, push]);
  const defaultProb = useCallback(() => { if (focus) push({ op: 'prob', ...focus, prob: null }); }, [focus, push]);
  /** Arrangement edits: `op` is one of the arr-* ops of sp16-arrangement-edit.js. */
  const arrangementEdit = useCallback((op) => push(op), [push]);

  /**
   * A new scene in the next bank slot (banks B-D), a clone of scene `from` (its unsaved edits go with it: they are replayed on the copy) or `empty`.
   * Returns the new scene's index, or null when there is no room (all 64 scenes exist) or no project is open.
   */
  const addScene = useCallback((from, empty = false) => {
    const p = projectNowRef.current;
    if (!p) return null;
    const scene = nextSceneIndex(p.scenes.map((sc) => sc.slot));
    if (scene === null || scene >= MAX_SCENES) return null;
    let next = pushPatternOp(opsRef.current, { op: 'scene-add', scene, from, empty });
    if (!empty) {
      const replay = opsRef.current.filter((o) => !isArrangementOp(o) && o.op !== 'scene-add' && o.scene === from);
      for (const o of replay) next = pushPatternOp(next, { ...o, scene });
    }
    commit(next);
    setFocus(null);
    return scene;
  }, [projectNowRef, commit]);
  /** Follow rule of a scene (`pattern` null) or a pattern; act 0 = OFF. */
  const setFollow = useCallback((scene, pattern, rule) => push({ op: 'follow', scene, pattern, rule }), [push]);
  /** Per-track loop length / start / rate of a pattern: `fields` = { length?, start?, rate? }. */
  const setTrackTiming = useCallback((scene, pattern, track, fields) => push({ op: 'timing', scene, pattern, track, ...fields }), [push]);
  /** The pattern's grid reset mode 0..6. */
  const setReset = useCallback((scene, pattern, mode) => push({ op: 'reset', scene, pattern, mode }), [push]);

  /** One FX op (sp16-fx-edit.js: fx-type, fx-param, fx-bypass, fx-send, fx-out, fx-bus-mode, fx-bus-both). Throws BAD_EDIT for a bad op. */
  const fxEdit = useCallback((op) => push(op), [push]);

  /** Drops the op at `index` of the edit list (the server refused it); the rest of the list stands and the view is rebuilt without it. */
  const dropOp = useCallback((index) => {
    const cur = opsRef.current;
    if (!Number.isInteger(index) || index < 0 || index >= cur.length) return false;
    commit(cur.filter((_, i) => i !== index), isArrangementOp(cur[index]));
    return true;
  }, [commit]);

  /** Several ops in one commit (a pattern paste, a track clear). False when the list would pass the edit limit (nothing is changed then). */
  const pushMany = useCallback((list) => {
    let next = opsRef.current;
    for (const op of list) next = pushPatternOp(next, op);
    if (next.length > SP16_EDIT_MAX_OPS) return false;
    commit(next, list.some(isArrangementOp));
    setFocus(null);
    return true;
  }, [commit]);
  /** A PITCH / SLICE lock on the step `at` (sp16-step-lock-edit.js); value null removes it. */
  const setLock = useCallback((at, kind, value) => push({ op: 'lock', ...at, kind, value }), [push]);
  /** The probability / condition of the step `at` (null removes it). */
  const setProb = useCallback((at, prob) => push({ op: 'prob', ...at, prob }), [push]);
  /** Every lock the preview edits on the step `at` back to none, in one commit (velocity, probability, pitch, slice). */
  const clearLocks = useCallback((at) => {
    let next = opsRef.current;
    for (const op of [{ op: 'vel', velocity: null }, { op: 'prob', prob: null }, { op: 'lock', kind: 'pitch', value: null },
      { op: 'lock', kind: 'slice', value: null }]) next = pushPatternOp(next, { ...at, ...op });
    commit(next);
  }, [commit]);
  const defaultVelocity = useCallback(() => { if (focus) push({ op: 'vel', ...focus, velocity: null }); }, [focus, push]);
  const setLength = useCallback((scene, pattern, length) => push({ op: 'length', scene, pattern, length }), [push]);
  const clearPattern = useCallback((scene, pattern) => { push({ op: 'clear', scene, pattern }); setFocus(null); }, [push]);

  /** A new file opened: drop the edits (the base is the new file). REC stays as the user left it. */
  const reset = useCallback(() => { opsRef.current = []; setOps([]); setFocus(null); }, []);

  // one object per change of its parts, so callers' callbacks and memos that list it do not rebuild every render
  return useMemo(() => ({
    ops, opsRef, armed, setArmed, focus, setFocus, toggleStep, setLock, setProb, clearLocks, pushMany, nudgeVelocity, defaultVelocity,
      nudgeProb, defaultProb, arrangementEdit, setLength, clearPattern, addScene, setFollow, setTrackTiming, setReset, fxEdit, dropOp, reset,
  }), [ops, armed, focus, toggleStep, setLock, setProb, clearLocks, pushMany, nudgeVelocity, defaultVelocity, nudgeProb, defaultProb,
    arrangementEdit, setLength, clearPattern, addScene, setFollow, setTrackTiming, setReset, fxEdit, dropOp, reset]);
}
