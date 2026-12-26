// Loop Studio: the pattern edit tree layer (layer 3): the step, length, follow and timing ops applied to the real project's ValueTree.

import { getNode, setVar, V } from './ember/prj/valuetree.mjs';
import { Sp16PatternEditError, bad } from './sp16-edit-error.js';
import { sameBytes } from './sp16-bytes.js';
import { applySceneAddsToTree, applyFollowToNode, applyTimingToNode, isSceneOp } from './sp16-scene-edit.js';
import { sceneNodeName, patternNodeName } from './ember/scene/banks.mjs';
import { isArrangementOp } from './sp16-arrangement-edit.js';
import { isFxOp, applyFxOpsToTree } from './sp16-fx-edit.js';
import { isTrackOp, applyTrackOpsToTree } from './sp16-track-edit.js';
import { isSampleOp, applySampleOpsToTree } from './sp16-sample-edit.js';
import { wordsWithLock } from './sp16-step-lock-edit.js';
import {
  STEP_BYTES, PARAM_ID_VELOCITY, PARAM_WORD_BASE, emptyStepWords, setStep, stepFromBytes, stepToBytes, unpackParam, packParam,
  defaultParamWord, isSet, writeProbability, clearProbability,
} from './ember/pattern/step-word.mjs';
import { STOCK_STEPS, lengthFields, unpackExtension, packExtension, effectiveLength, extensionSize } from './ember/pattern/long-pattern.mjs';
import { SCENES_PER_BANK } from './sp16-format/constants.js';
import { TRACKS, cleanPatternOps } from './sp16-edit-ops.js';
import { applyArrangementToTree } from './sp16-edit-tree-arrangement.js';

const STEPS_BYTES = TRACKS * STOCK_STEPS * STEP_BYTES;
const VELOCITY_WORD = PARAM_ID_VELOCITY + PARAM_WORD_BASE;

export const treePath = (scene) => `ProjectData/${sceneNodeName(scene)}`;
const stockAt = (raw, track, step) => stepFromBytes(raw, (track * STOCK_STEPS + step) * STEP_BYTES);
const stockPut = (raw, track, step, words) => stepToBytes(words, raw, (track * STOCK_STEPS + step) * STEP_BYTES);

function velocityWords(words, velocity) {
  const w = Int32Array.from(words);
  if (velocity === null || velocity === undefined) { w[VELOCITY_WORD] = defaultParamWord(PARAM_ID_VELOCITY); return w; }
  const cur = unpackParam(w[VELOCITY_WORD]);
  w[VELOCITY_WORD] = packParam(PARAM_ID_VELOCITY, velocity, cur.id === PARAM_ID_VELOCITY ? cur.flags : 0); // keep bits 30..31 and the id byte
  return w;
}

function probWords(words, prob) {
  const w = Int32Array.from(words);
  if (prob === null || prob === undefined) return clearProbability(w);
  return writeProbability(w, prob); // keeps bits 30..31 and the id byte
}

/** An extension of `n` steps per track with every step empty. */
function blankExtension(n) {
  const blank = emptyStepWords();
  return { n, tracks: Array.from({ length: TRACKS }, () => Array.from({ length: n }, () => Int32Array.from(blank))) };
}

/** `ext` grown to hold `n` steps per track (the steps it holds are kept), or a new blank one. */
function grownExtension(ext, n) {
  const out = blankExtension(n);
  if (ext) for (let t = 0; t < TRACKS; t += 1) for (let k = 0; k < ext.n; k += 1) out.tracks[t][k] = ext.tracks[t][k];
  return out;
}

async function loadPattern(node, label, { inflate }) {
  const stepsProp = node.props.find((p) => p.name === 'Steps');
  if (!stepsProp || stepsProp.var.type !== 'binary') throw new Sp16PatternEditError('UNSUPPORTED', `${label}: Steps missing`);
  const raw = Uint8Array.from(await inflate(stepsProp.var.value));
  if (raw.byteLength !== STEPS_BYTES) throw new Sp16PatternEditError('UNSUPPORTED', `${label}: legacy or unknown step records`);
  const extProp = node.props.find((p) => p.name === 'sp16appSteps');
  let ext = null;
  let extRaw = null;
  if (extProp && extProp.var.type === 'binary') {
    extRaw = Uint8Array.from(await inflate(extProp.var.value));
    ext = unpackExtension(extRaw);
    if (!ext) throw new Sp16PatternEditError('UNSUPPORTED', `${label}: sp16appSteps is not a valid extension block`); // never replaced blind
  }
  const length = effectiveLength(node.props.find((p) => p.name === 'Length')?.var.value, node.props.find((p) => p.name === 'sp16appPatternLength')?.var.value);
  return { raw, orig: Uint8Array.from(raw), ext, extRaw, length, origLength: length };
}

/** Reads / writes the step record at (track, step), stock block or extension. An extension step the pattern cannot hold is BAD_EDIT. */
function cell(st, track, step, label) {
  if (step < STOCK_STEPS) return { get: () => stockAt(st.raw, track, step), put: (w) => stockPut(st.raw, track, step, w) };
  const reach = STOCK_STEPS + Math.max(st.ext ? st.ext.n : 0, extensionSize(st.length));
  if (step >= reach) throw bad(`${label}: step ${step + 1} is past the end of the pattern`);
  const k = step - STOCK_STEPS;
  return {
    get: () => (st.ext && k < st.ext.n ? st.ext.tracks[track][k] : emptyStepWords()),
    put: (w) => {
      const need = extensionSize(st.length, step);
      if (!st.ext || st.ext.n < need) st.ext = grownExtension(st.ext, need);
      st.ext.tracks[track][k] = w;
    },
  };
}

function applyTreeOp(st, op, label) {
  if (op.op === 'clear') {
    const blank = emptyStepWords();
    for (let i = 0; i < TRACKS * STOCK_STEPS; i += 1) stepToBytes(blank, st.raw, i * STEP_BYTES);
    if (st.ext) st.ext = blankExtension(st.ext.n);
    return;
  }
  if (op.op === 'length') return; // applied first (the final length decides which extension steps exist)
  const at = cell(st, op.track, op.step, label);
  const cur = at.get();
  if (op.op === 'vel') {
    if (!isSet(cur)) return; // a velocity lock on an empty step is meaningless; the view layer ignores it too
    at.put(velocityWords(cur, op.velocity));
    return;
  }
  if (op.op === 'prob') {
    if (!isSet(cur)) return;
    at.put(probWords(cur, op.prob));
    return;
  }
  if (op.op === 'lock') {
    if (!isSet(cur)) return;
    at.put(wordsWithLock(cur, op));
    return;
  }
  if (!op.on) { if (isSet(cur)) at.put(emptyStepWords()); return; }
  if (isSet(cur)) { if (op.velocity !== undefined) at.put(velocityWords(cur, op.velocity)); return; }
  const fresh = setStep(op.track, op.step);
  at.put(op.velocity !== undefined ? velocityWords(fresh, op.velocity) : fresh);
}

/**
 * Applies the ops to a parsed ValueTree (mutates it through setVar: only the edited patterns' leaves and their node chain turn dirty).
 * An op that changes nothing leaves the tree untouched.
 * Returns { patterns: n edited, arrangement: bool, unverified?: ['long-pattern', 'probability', 'banks', 'follow', 'track-timing'] } (`unverified` =
 * an edit touched a long pattern,
 * wrote step probability, a bank B-D scene, a follow rule or per-track timing: none of it is proven on hardware).
 */
export async function applyPatternOpsToTree(root, rawOps, { inflate, deflate }) {
  const ops = cleanPatternOps(rawOps);
  const groups = new Map();
  for (const op of ops) {
    if (isFxOp(op) || isTrackOp(op) || isSampleOp(op) || isArrangementOp(op) || op.op === 'scene-add' || (op.op === 'follow' && op.pattern === null)) continue;
    const key = `${op.scene}:${op.pattern}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(op);
  }
  const sceneAdds = await applySceneAddsToTree(root, ops, { deflate }); // first: every other op may target a scene created in this list
  let edited = 0;
  let longTouched = false;
  let probTouched = false;
  let lockTouched = false;
  let banksTouched = sceneAdds > 0;
  let followTouched = false;
  let timingTouched = false;
  for (const op of ops) { // scene follow rules
    if (op.op !== 'follow' || op.pattern !== null) continue;
    const path = treePath(op.scene);
    if (!getNode(root, path)) throw new Sp16PatternEditError('SCENE_MISSING', `scene ${op.scene + 1} is not in this project`);
    if (applyFollowToNode(root, path, op.rule)) { followTouched = true; edited += 1; if (op.scene >= SCENES_PER_BANK) banksTouched = true; }
  }
  for (const [key, allOps] of groups) {
    const [scene, pattern] = key.split(':').map(Number);
    const path = `${treePath(scene)}/${patternNodeName(pattern)}`;
    const label = `scene ${scene + 1} pattern ${pattern + 1}`;
    const node = getNode(root, path);
    if (!node) throw new Sp16PatternEditError('PATTERN_MISSING', `${label} is not in this project`);
    const list = allOps.filter((o) => !isSceneOp(o));
    let propsTouched = false;
    for (const o of allOps.filter((x) => x.op === 'follow')) if (applyFollowToNode(root, path, o.rule)) { propsTouched = true; followTouched = true; }
    const timingOps = allOps.filter((x) => x.op === 'timing' || x.op === 'reset');
    if (timingOps.length && applyTimingToNode(root, path, timingOps)) { propsTouched = true; timingTouched = true; }
    if (propsTouched) { edited += 1; if (scene >= SCENES_PER_BANK) banksTouched = true; }
    if (!list.length) continue;
    const st = await loadPattern(node, label, { inflate });
    const lastLength = list.findLast((o) => o.op === 'length');
    if (lastLength) st.length = lastLength.length;
    for (const op of list) applyTreeOp(st, op, label);
    if (st.length !== st.origLength && st.length > STOCK_STEPS) { // a long length always carries an extension block that covers it
      const need = extensionSize(st.length);
      if (!st.ext || st.ext.n < need) st.ext = grownExtension(st.ext, need);
    }
    let touched = false;
    let extWritten = false;
    if (!sameBytes(st.raw, st.orig)) { setVar(root, path, 'Steps', V.binary(Uint8Array.from(await deflate(st.raw)))); touched = true; }
    if (st.ext) {
      const packed = packExtension(st.ext.tracks, st.ext.n);
      if (!st.extRaw || !sameBytes(packed, st.extRaw)) {
        setVar(root, path, 'sp16appSteps', V.binary(Uint8Array.from(await deflate(packed))));
        touched = true; extWritten = true;
      }
    }
    if (st.length !== st.origLength) {
      const { Length, sp16appPatternLength } = lengthFields(st.length);
      const curLength = node.props.find((p) => p.name === 'Length')?.var.value;
      const curApp = node.props.find((p) => p.name === 'sp16appPatternLength')?.var.value;
      if (curLength !== Length) { setVar(root, path, 'Length', V.int(Length)); touched = true; }
      // Long: the real length goes in sp16appPatternLength. Short: an existing leaf is KEPT (never dropped) and set to 64, which a reader ignores.
      const wantApp = sp16appPatternLength ?? (curApp === undefined ? undefined : STOCK_STEPS);
      if (wantApp !== undefined && curApp !== wantApp) { setVar(root, path, 'sp16appPatternLength', V.int(wantApp)); touched = true; }
    }
    if (touched) {
      edited += 1;
      if (scene >= SCENES_PER_BANK) banksTouched = true;
      if (st.origLength > STOCK_STEPS || st.length > STOCK_STEPS || extWritten) longTouched = true;
      if (list.some((o) => o.op === 'prob')) probTouched = true; // word 25 in stock 1.60 is UNVERIFIED
      if (list.some((o) => o.op === 'lock')) lockTouched = true; // written PITCH / SLICE locks are UNVERIFIED on hardware
    }
  }
  const arrangement = await applyArrangementToTree(root, ops, { inflate, deflate });
  const fxApplied = await applyFxOpsToTree(root, ops, { inflate }); // insert / bus FX, sends, outputs (after the scene adds: an op may target a new scene)
  const trkApplied = applyTrackOpsToTree(root, ops); // EMBER track pages: volume, pan, PLAYBACK, AMP ENVELOPE, LFO leaves
  const smpApplied = applySampleOpsToTree(root, ops); // EMBER BROWSE / SAMPLING/EDIT: sample ref, region, slice grid
  const unverified = [
    ...(longTouched ? ['long-pattern'] : []), ...(probTouched ? ['probability'] : []), ...(lockTouched ? ['step-lock'] : []),
      ...(banksTouched ? ['banks'] : []), ...(followTouched ? ['follow'] : []), ...(timingTouched ? ['track-timing'] : []), ...fxApplied.unverified,
  ];
  return { patterns: edited, arrangement, ...(fxApplied.fx ? { fx: fxApplied.fx } : {}), ...(trkApplied.trk ? { trk: trkApplied.trk } : {}),
    ...(smpApplied.smp ? { smp: smpApplied.smp } : {}), ...(unverified.length ? { unverified } : {}) };
}
