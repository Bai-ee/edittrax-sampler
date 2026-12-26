// SP-16 pattern edit: step on/off, per-step velocity, pattern length and clear, as a compact EDIT LIST.
//
// Three layers, one op vocabulary:
//   1. the op list itself (`cleanPatternOps`, `pushPatternOp`): what the preview keeps and the server receives;
//   2. the VIEW layer (`scenesWithPatternOps`): ops applied to the reader's scene model, so the player plays an edit at once;
//   3. the TREE layer (`applyPatternOpsToTree`, `editProjectPayload`): the same ops applied to the lossless ValueTree of the
//      real project (vendored PAIR codec), so a save changes only the leaves that were edited and every other byte survives.
//
// Ops (applied in order; scene/pattern/track are the stored zero-based indices):
//   { op: 'step',   scene, pattern, track, step, on, velocity? }   on = true sets the step (keeps one that is already set), false clears it
//   { op: 'vel',    scene, pattern, track, step, velocity }        1..127 sets the velocity lock of a SET step, null removes the lock
//   { op: 'prob',   scene, pattern, track, step, prob }            0..45 = the step's probability / condition (word 25), null or 0 removes it; SET steps only
// { op: 'length', scene, pattern, length } 4..256 (MIN_LENGTH of the PAIR corpus); over 64 = a LONG pattern (Length 64 + sp16appPatternLength)
//   { op: 'clear',  scene, pattern }                               every step of the pattern off (locks go with them)
//   { op: 'lock',   scene, pattern, track, step, kind, value }     PITCH / SLICE lock of a SET step (sp16-step-lock-edit.js)
// plus the arrangement ops of sp16-arrangement-edit.js (arr-set, arr-insert, arr-delete, arr-move, arr-on) and the scene ops of
// sp16-scene-edit.js (scene-add: a new scene in banks B-D, follow: scene / pattern follow rule, timing / reset: per-track loop length, start, rate
// and pattern reset) in the same list.
// Scenes are 0..63 (banks A-D: 16..63 live in Sp16xSceneData<n> nodes), patterns 0..63.
//
// New steps are the 38-word record of ember/pattern/step-word.mjs with the spec defaults (VERIFIED-CORPUS: trigger flags 0xF,
// every parameter word at its no-lock default). INFERRED / UNVERIFIED ON HARDWARE: a step turned on in a slice pad gets the
// default slice-trigger words (the pad plays its default slice). Steps 64..255 and lengths over 64 (long patterns) are written the
// PAIR way (extension steps in `sp16appSteps`, INFERRED word 1 = the absolute step index): UNVERIFIED on hardware, so the tree layer reports
// `unverified: ['long-pattern']` for every project it saves with such an edit.
// Pure ESM; compression is injected (`inflate` / `deflate`: Uint8Array -> Uint8Array | Promise) so it runs in node and in browsers.

import { parse, serialize, getNode, setVar, V } from './ember/prj/valuetree.mjs';
import { Sp16PatternEditError } from './sp16-edit-error.js';
import { arrangementWithOps } from './sp16-arrangement-edit.js';
import { unwrapContainer, wrapContainer } from './ember/prj/container.mjs';
import { MAX_STEPS, MIN_LENGTH } from './ember/pattern/long-pattern.mjs';
import { SCENES_PER_BANK } from './sp16-format/constants.js';
import { treePath, applyPatternOpsToTree } from './sp16-edit-tree-pattern.js';

export { MIN_LENGTH, MAX_STEPS, Sp16PatternEditError, arrangementWithOps };
export { SP16_EDIT_MAX_OPS, cleanPatternOp, cleanPatternOps, pushPatternOp, hasLengthOp } from './sp16-edit-ops.js';
export { patternsWithOps, scenesWithPatternOps, stepSetOf, stepProbOf, stepVelocityOf } from './sp16-edit-view.js';
export { applyPatternOpsToTree };

const sceneNodes = (root) => root.children.filter((c) => /SceneData\d+$/.test(c.type)); // bank A (SceneData0..15) and every Sp16xSceneData16.. node present

/** Sample references (`audioSourceUrl`) of every pad of every scene node in the tree, unique, in file order. */
export function sampleRefsOfTree(root) {
  const seen = new Set();
  for (const scene of sceneNodes(root)) {
    for (const track of scene.children.filter((c) => /^TrackData\d+$/.test(c.type))) {
      const playback = track.children.find((c) => c.type === 'PlaybackData');
      const url = playback?.props.find((p) => p.name === 'audioSourceUrl')?.var;
      if (url && url.type === 'string' && url.value) seen.add(url.value);
    }
  }
  return [...seen];
}

/** Rewrites pad sample refs through `map` (old ref -> new ref) on the tree. Returns how many pads changed. */
function rewriteSampleRefs(root, map) {
  if (!map || !map.size) return 0;
  let n = 0;
  for (const scene of sceneNodes(root)) {
    for (const track of scene.children.filter((c) => /^TrackData\d+$/.test(c.type))) {
      const playback = track.children.find((c) => c.type === 'PlaybackData');
      const url = playback?.props.find((p) => p.name === 'audioSourceUrl')?.var;
      if (url && url.type === 'string' && map.has(url.value)) {
        setVar(root, `ProjectData/${scene.type}/${track.type}/PlaybackData`, 'audioSourceUrl', V.string(map.get(url.value)));
        n += 1;
      }
    }
  }
  return n;
}

/** Applies the tempo edits to the tree. Returns { n: leaves changed, banks: a bank B-D scene (index 16+) changed }. */
function applyTempoToTree(root, tempo) {
  let n = 0;
  let banks = false;
  if (!tempo) return { n, banks };
  const put = (path, current, value, label) => {
    if (!current) throw new Sp16PatternEditError('UNSUPPORTED', `${label} has no bpm field to edit`);
    if (current.type === 'double') { if (current.value !== value) { setVar(root, path, current.name, V.double(value)); n += 1; } return; }
    if (current.type === 'int' && Number.isInteger(value)) { if (current.value !== value) { setVar(root, path, current.name, V.int(value)); n += 1; } return; }
    throw new Sp16PatternEditError('UNSUPPORTED', `${label} bpm field type is not editable`);
  };
  const leaf = (path, name) => { const p = getNode(root, path)?.props.find((x) => x.name === name); return p ? { name, type: p.var.type,
    value: p.var.value } : null; };
  if (tempo.projectBpm !== undefined) put('ProjectData', leaf('ProjectData', 'projectBpm'), tempo.projectBpm, 'the project');
  for (const [slot, value] of Object.entries(tempo.sceneBpm || {})) {
    const path = treePath(Number(slot));
    if (!getNode(root, path)) throw new Sp16PatternEditError('SCENE_MISSING', `scene ${Number(slot) + 1} is not in this project`);
    const before = n;
    put(path, leaf(path, 'bpm'), value, `scene ${Number(slot) + 1}`);
    if (Number(slot) >= SCENES_PER_BANK && n > before) banks = true;
  }
  return { n, banks };
}

/**
 * A `.prj` blob (vltrgzip-wrapped or a bare ProjectData) -> the same envelope with the ops (and optional cleaned tempo edits) applied.
 * Nothing edited: the ORIGINAL bytes come back (the original zlib stream is reused, never recompressed).
 * @param {{ inflate: Function, deflate: Function, tempo?: object }} io `deflate(bytes, level)` must be zlib-wrapped (node zlib.deflateSync)
 * @returns {Promise<{ bytes: Uint8Array, changed: boolean, patterns: number, arrangement: boolean, unverified?: string[], refs: string[], bpm:
 * number|undefined }>} `refs` = the refs BEFORE `rewriteRefs`
 */
export async function editProjectPayload(blob, rawOps, { inflate, deflate, tempo, rewriteRefs } = {}) {
  const input = blob instanceof Uint8Array ? blob : new Uint8Array(blob);
  let unwrapped;
  try { unwrapped = await unwrapContainer(input, { inflate }); } catch (error) { throw new Sp16PatternEditError('BAD_SOURCE',
    `project unreadable: ${error.message}`); }
  let root;
  try { root = parse(unwrapped.payload); } catch (error) { throw new Sp16PatternEditError('BAD_SOURCE', `project unreadable: ${error.message}`); }
  if (root.type !== 'ProjectData') throw new Sp16PatternEditError('BAD_SOURCE', 'not a native ProjectData');
  const applied = await applyPatternOpsToTree(root, rawOps || [], { inflate, deflate });
  const { patterns, arrangement } = applied;
  const tempoApplied = applyTempoToTree(root, tempo);
  const unverified = tempoApplied.banks && !(applied.unverified || []).includes('banks') ? [...(applied.unverified || []), 'banks'] : applied.unverified;
  const refs = sampleRefsOfTree(root);
  const bpm = getNode(root, 'ProjectData')?.props.find((p) => p.name === 'projectBpm')?.var.value;
  rewriteSampleRefs(root, rewriteRefs);
  if (!root.dirty) return { bytes: input, changed: false, patterns: 0, arrangement: false, refs, bpm };
  const bytes = await wrapContainer(serialize(root), { deflate, meta: unwrapped.meta, unedited: false });
  return { bytes, changed: true, patterns, arrangement, refs, bpm, ...(unverified ? { unverified } : {}) };
}

