// SP-16 scene edit ops: banks B-D (new scenes), follow actions, per-track timing / polymeter. EMBER-only data, NOT proven on hardware:
// every save that writes one of them reports `unverified: ['banks' | 'follow' | 'track-timing']`.
//
// Same three layers as sp16-pattern-edit.js, whose op list these ops join:
//   1. the ops (`cleanSceneOp`, `pushSceneOp`);
// 2. the VIEW layer (`newSceneModel`, `timingWith`, `ruleEqual`): the reader's scene / pattern model with the ops laid over it, so the player plays
// an edit at once;
//   3. the TREE layer (`applySceneAddsToTree`, `applyFollowToNode`, `applyTimingToNode`): the same ops on the lossless ValueTree.
//
// Ops (zero-based indices as stored):
// { op: 'scene-add', scene, from, empty } creates scene `scene` (16..63, the NEXT free bank slot) as a clone of scene `from` (empty: no samples, no
// steps)
// { op: 'follow', scene, pattern, rule } sets the follow rule of a scene (pattern null) or of a pattern; rule { act 0..8, bars, count 1..64, chance
// 1..100, target 0..63 }; act 0 = OFF removes it
// { op: 'timing', scene, pattern, track, length?, start?, rate? } per-track loop length 0..256 (0 = pattern length) / loop start 0..255 / rate index
// 0..5 (2 = 1/16)
//   { op: 'reset',     scene, pattern, mode }           pattern grid reset 0 FREE, 1 PATTERN, 2..6 every 1, 2, 4, 8, 16 bars
// Pure ESM; compression is injected (`deflate`) like in sp16-pattern-edit.js.
import { makeNode, getNode, insertChild, setVar, removeVar, V } from './ember/prj/valuetree.mjs';
import { addScene, parseNodeName, sceneNodeName, MAX_SCENES, MAX_PATTERNS } from './ember/scene/banks.mjs';
import { normalizeRule, packFollow, ACT } from './ember/scene/follow.mjs';
import {
  unpackLengths, unpackStarts, unpackRates, packLengths, packStarts, packRates, DEFAULT_RATE, TRACKS,
} from './ember/scene/track-timing.mjs';
import { STEP_BYTES, emptyStepWords, stepToBytes } from './ember/pattern/step-word.mjs';
import { STOCK_STEPS } from './ember/pattern/long-pattern.mjs';
import { Sp16PatternEditError, bad, isInt } from './sp16-edit-error.js';
import { SCENES_PER_BANK } from './sp16-format/constants.js';

export const SCENE_OPS = Object.freeze(['scene-add', 'follow', 'timing', 'reset']);
export const isSceneOp = (o) => !!o && SCENE_OPS.includes(o.op);
export const FIRST_BANK_SCENE = SCENES_PER_BANK;

// ── 1. the ops ──────────────────────────────────────────────────────────────

function cleanRule(raw, isScene) {
  if (!raw || typeof raw !== 'object') throw bad('follow rule is not an object');
  if (!isInt(raw.act, 0, 8)) throw bad('follow act must be 0-8');
  if (raw.count !== undefined && !isInt(raw.count, 1, 64)) throw bad('follow count must be 1-64');
  if (raw.chance !== undefined && !isInt(raw.chance, 1, 100)) throw bad('follow chance must be 1-100');
  if (raw.target !== undefined && !isInt(raw.target, 0, 63)) throw bad('follow target must be 0-63');
  const rule = normalizeRule({ act: raw.act, bars: isScene && raw.bars === true, count: raw.count, chance: raw.chance, target: raw.target });
  return rule;
}

/** Validates and normalises one scene op (drops unknown keys). Throws BAD_EDIT. */
export function cleanSceneOp(raw) {
  const { op } = raw;
  if (!isInt(raw.scene, 0, MAX_SCENES - 1)) throw bad(`scene must be 0-${MAX_SCENES - 1}`);
  if (op === 'scene-add') {
    if (!isInt(raw.scene, FIRST_BANK_SCENE, MAX_SCENES - 1)) throw bad('a new scene goes to bank B-D (16-63)');
    if (!isInt(raw.from, 0, MAX_SCENES - 1)) throw bad('from must be a scene 0-63');
    if (raw.empty !== undefined && typeof raw.empty !== 'boolean') throw bad('empty must be true or false');
    return { op, scene: raw.scene, from: raw.from, empty: raw.empty === true };
  }
  if (op === 'follow') {
    if (raw.pattern !== null && raw.pattern !== undefined && !isInt(raw.pattern, 0,
      MAX_PATTERNS - 1)) throw bad(`pattern must be 0-${MAX_PATTERNS - 1} or null`);
    const pattern = raw.pattern ?? null;
    return { op, scene: raw.scene, pattern, rule: cleanRule(raw.rule, pattern === null) };
  }
  if (!isInt(raw.pattern, 0, MAX_PATTERNS - 1)) throw bad(`pattern must be 0-${MAX_PATTERNS - 1}`);
  if (op === 'reset') {
    if (!isInt(raw.mode, 0, 6)) throw bad('reset mode must be 0-6');
    return { op, scene: raw.scene, pattern: raw.pattern, mode: raw.mode };
  }
  // timing
  if (!isInt(raw.track, 0, TRACKS - 1)) throw bad('track must be 0-15');
  const out = { op, scene: raw.scene, pattern: raw.pattern, track: raw.track };
  if (raw.length !== undefined) { if (!isInt(raw.length, 0, 256)) throw bad('track length must be 0-256'); out.length = raw.length; }
  if (raw.start !== undefined) { if (!isInt(raw.start, 0, 255)) throw bad('track start must be 0-255'); out.start = raw.start; }
  if (raw.rate !== undefined) { if (!isInt(raw.rate, 0, 5)) throw bad('track rate must be 0-5'); out.rate = raw.rate; }
  if (Object.keys(out).length === 4) throw bad('timing changes nothing');
  return out;
}

const sameTarget = (a, b) => a.scene === b.scene && (a.pattern ?? null) === (b.pattern ?? null);

/**
 * Adds one cleaned scene op to an op list and keeps it small: a follow replaces the earlier rule of its target, timing ops on one track merge,
 * a reset replaces the earlier one of its pattern, a scene-add of a slot already in the list is dropped. Returns a new list.
 */
export function pushSceneOp(ops, op) {
  if (op.op === 'scene-add') return ops.some((o) => o.op === 'scene-add' && o.scene === op.scene) ? ops : [...ops, op];
  if (op.op === 'follow') return [...ops.filter((o) => !(o.op === 'follow' && sameTarget(o, op))), op];
  if (op.op === 'reset') return [...ops.filter((o) => !(o.op === 'reset' && sameTarget(o, op))), op];
  const prior = ops.find((o) => o.op === 'timing' && sameTarget(o, op) && o.track === op.track);
  if (!prior) return [...ops, op];
  return [...ops.filter((o) => o !== prior), { ...prior, ...op }];
}

// ── 2. the view layer ───────────────────────────────────────────────────────

export const ruleEqual = (a, b) => (!a && !b)
  || (!!a && !!b && a.act === b.act && !!a.bars === !!b.bars && a.count === b.count && a.chance === b.chance && a.target === b.target);

/** A rule as the view model keeps it: OFF = no rule (undefined). */
export const viewRule = (rule) => (rule.act === ACT.OFF ? undefined : rule);

const plainTiming = (t) => t.reset === 0 && t.lengths.every((v) => v === 0) && t.starts.every((v) => v === 0) && t.rates.every((v) => v === DEFAULT_RATE);

/** The pattern's timing with one `timing` / `reset` op applied; null when the result is all default (no timing block). */
export function timingWith(timing, op) {
  const t = timing
    ? { lengths: [...timing.lengths], starts: [...timing.starts], rates: [...timing.rates], reset: timing.reset }
    : { lengths: Array(TRACKS).fill(0), starts: Array(TRACKS).fill(0), rates: Array(TRACKS).fill(DEFAULT_RATE), reset: 0 };
  if (op.op === 'reset') t.reset = op.mode;
  else {
    if (op.length !== undefined) t.lengths[op.track] = op.length;
    if (op.start !== undefined) t.starts[op.track] = op.start;
    if (op.rate !== undefined) t.rates[op.track] = op.rate;
  }
  return plainTiming(t) ? null : t;
}

const blankPatternModel = () => ({ index: 0, length: 16, realLength: 16, events: [], extEvents: [], trackMutes: undefined, trackSolos: undefined });

/** The reader model of a new scene: a clone of scene `op.from` (its patterns are shared until an edit copies them), or the same scene emptied. */
export function newSceneModel(scenes, op) {
  const src = scenes.find((s) => s.slot === op.from);
  if (!src) return null;
  const model = { ...src, slot: op.scene, arrangement: null };
  if (!op.empty) return model;
  delete model.follow;
  return {
    ...model,
    name: '',
    empty: true,
    patterns: [blankPatternModel()],
    tracks: src.tracks.map((pad) => ({ ...pad, sample: null, startSample: 0, lengthSample: 0, notEmulated: [] })),
    notEmulated: [],
  };
}

// ── 3. the tree layer ───────────────────────────────────────────────────────

const sceneIndexesOf = (root) => root.children.map((c) => parseNodeName(c.type)).filter((p) => p?.kind === 'scene').map((p) => p.index);

function cloneNode(n) {
  return { ...n, props: n.props.map((p) => ({ ...p })), children: n.children.map(cloneNode) };
}

async function blankPatternNode(deflate) {
  const raw = new Uint8Array(TRACKS * STOCK_STEPS * STEP_BYTES);
  const blank = emptyStepWords();
  for (let i = 0; i < TRACKS * STOCK_STEPS; i += 1) stepToBytes(blank, raw, i * STEP_BYTES);
  return makeNode('PatternData0', { Steps: V.binary(Uint8Array.from(await deflate(raw))), Length: V.int(16) });
}

const countType = (node, re) => node.children.reduce((n, c) => n + (re.test(c.type) ? 1 : 0) + countType(c, re), 0);

/**
 * Bank A holds all 16 scenes, each with 16 TrackData, SendFx, MasterFx, RoutingData (+16 TrackRoutingData). A project that does not is not
 * extended.
 */
function assertBankAComplete(root) {
  for (let i = 0; i < 16; i += 1) {
    const sc = getNode(root, `ProjectData/${sceneNodeName(i)}`);
    if (!sc) continue; // a missing scene is reported by addScene
    const tracks = sc.children.filter((c) => /^TrackData\d+$/.test(c.type)).length;
    const ok = tracks === 16 && ['SendFx', 'MasterFx', 'RoutingData'].every((t) => sc.children.some((c) => c.type === t)) && countType(sc,
      /^TrackRoutingData\d+$/) >= 16;
    if (!ok) throw new Sp16PatternEditError('UNSUPPORTED',
      `bank A scene ${i + 1} is incomplete (needs 16 TrackData, SendFx, MasterFx, RoutingData): banks B-D cannot be added`);
  }
}

/**
 * Creates the new bank scenes of the ops (in order) as clones of their source scene, right after the last scene node. EMBER16 counts scenes upward
 * from 0, so a new scene must take the NEXT index, and bank A must hold all 16 scenes first (PAIR `addScene` refuses otherwise: a project that does not
 * is not extended, never silently padded). Returns the number of scenes created.
 */
export async function applySceneAddsToTree(root, ops, { deflate }) {
  let n = 0;
  for (const op of ops) {
    if (op.op !== 'scene-add') continue;
    let added;
    try { ({ added } = addScene(sceneIndexesOf(root))); } catch (error) {
      throw new Sp16PatternEditError('UNSUPPORTED',
        error.message.replace(/^cannot add: /, '')
        .replace(/^bank A scene \d+ missing \(bank A must hold all 16\)$/, 'bank A must hold all 16 scenes before bank B-D can be used'));
    }
    assertBankAComplete(root);
    if (added !== op.scene) throw bad(`scene ${op.scene + 1} is not the next free scene (${added + 1})`);
    const srcName = sceneNodeName(op.from);
    const src = getNode(root, `ProjectData/${srcName}`);
    if (!src) throw new Sp16PatternEditError('SCENE_MISSING', `scene ${op.from + 1} is not in this project`);
    const copy = cloneNode(src);
    copy.type = sceneNodeName(op.scene); copy.typeRaw = null; copy.raw = null; copy.dirty = true;
    if (op.empty) {
      copy.children = [await blankPatternNode(deflate), ...copy.children.filter((c) => parseNodeName(c.type)?.kind !== 'pattern')];
      copy.props = copy.props.filter((p) => p.name !== 'sp16xFollow');
      copy.props = copy.props.map((p) => (p.name === 'name' && p.var.type === 'string' ? { ...p, var: V.string('') } : p));
      for (const track of copy.children.filter((c) => /^TrackData\d+$/.test(c.type))) {
        const playback = track.children.find((c) => c.type === 'PlaybackData');
        const url = playback?.props.find((p) => p.name === 'audioSourceUrl');
        if (url && url.var.type === 'string' && url.var.value !== '') { url.var = V.string(''); playback.dirty = true; track.dirty = true; }
        for (const name of ['startSample', 'lengthSample']) { // the view zeroes the pad's trim with its sample: the tree does the same
          const leaf = playback?.props.find((q) => q.name === name);
          if (leaf && leaf.var.value !== 0) { leaf.var = V.int(0); playback.dirty = true; track.dirty = true; }
        }
      }
    }
    const at = root.children.reduce((last, c, i) => (parseNodeName(c.type)?.kind === 'scene' ? i : last), -1);
    insertChild(root, 'ProjectData', copy, at + 1);
    n += 1;
  }
  return n;
}

/** Sets / removes `sp16xFollow` on the node at `path` (int, omitted when OFF). Returns true when the tree changed. */
export function applyFollowToNode(root, path, rule) {
  const node = getNode(root, path);
  const cur = node.props.find((p) => p.name === 'sp16xFollow');
  const want = packFollow(rule);
  if (want === null) return cur ? removeVar(root, path, 'sp16xFollow') : false;
  if (cur && cur.var.type === 'int' && cur.var.value === want) return false;
  setVar(root, path, 'sp16xFollow', V.int(want));
  return true;
}

const sameList = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);

/**
 * Applies `timing` / `reset` ops to one pattern node: the three per-track lists (written as 16 comma separated ints, only when any entry differs from
 * the default, else the property is dropped) and `sp16appReset` (int 1..6, omitted when 0). A value that does not change leaves the stored property alone.
 * Returns true when the tree changed.
 */
export function applyTimingToNode(root, path, ops) {
  const node = getNode(root, path);
  const read = (name) => node.props.find((p) => p.name === name)?.var;
  const str = (name) => { const v = read(name); return v && v.type === 'string' ? v.value : undefined; };
  const cur = { lengths: unpackLengths(str('sp16appLength')), starts: unpackStarts(str('sp16appStart')), rates: unpackRates(str('sp16appRate')) };
  const next = { lengths: [...cur.lengths], starts: [...cur.starts], rates: [...cur.rates] };
  let reset = read('sp16appReset')?.value;
  reset = Number.isInteger(reset) && reset >= 1 && reset <= 6 ? reset : 0;
  const resetBefore = reset;
  for (const op of ops) {
    if (op.op === 'reset') { reset = op.mode; continue; }
    if (op.op !== 'timing') continue;
    if (op.length !== undefined) next.lengths[op.track] = op.length;
    if (op.start !== undefined) next.starts[op.track] = op.start;
    if (op.rate !== undefined) next.rates[op.track] = op.rate;
  }
  let touched = false;
  const put = (name, now, before, packed) => {
    if (sameList(now, before)) return;
    if (packed === null) { if (removeVar(root, path, name)) touched = true; return; }
    setVar(root, path, name, V.string(packed)); touched = true;
  };
  put('sp16appLength', next.lengths, cur.lengths, packLengths(next.lengths));
  put('sp16appStart', next.starts, cur.starts, packStarts(next.starts));
  put('sp16appRate', next.rates, cur.rates, packRates(next.rates));
  if (reset !== resetBefore) {
    if (reset === 0) { if (removeVar(root, path, 'sp16appReset')) touched = true; } else { setVar(root, path, 'sp16appReset', V.int(reset)); touched = true; }
  }
  return touched;
}
