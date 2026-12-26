// SP-16 sample edit ops: what the EMBER BROWSE and SAMPLING/EDIT pages change on a track (its sample, its play region, its slice grid).
//
// Same three layers as sp16-track-edit.js, and the ops join the same edit list (sp16-pattern-edit.js):
//   1. the op (`cleanSampleOp`, `pushSampleOp`): validated, one op of a kind per track (the last wins);
//   2. the VIEW layer (`tracksWithSampleOps`): the reader's `scene.tracks` with the ops laid over them (CLASSIC, EMBER and the player see them at once);
//   3. the TREE layer (`applySampleOpsToTree`): setVar on existing leaves only; a leaf the file does not have, or holds as another type, is refused.
//
// Ops:
//   { op: 'smp', scene, track, ref, frames }              assign a sample: audioSourceUrl = ref, START 0, LOOP START 0, LENGTH frames, slice grid cleared
//   { op: 'rgn', scene, track, start, loopStart, length } the play region (PlaybackData startSample / loopStartSample / lengthSample, file frames)
//   { op: 'slc', scene, track, grids }                    the slice grid: SliceData grids = boundary frames (first .. last), nGrids = grids.length - 1
// Grid format as the unit writes it (real device saves): an int array of slice boundaries in file frames, first = the slice start, last = the end,
// nGrids = number of slices. An empty array is the stock "uniform grid" state (nGrids still set): the CLEAR action writes [] and nGrids 1.
import { getNode, setVar, V } from './ember/prj/valuetree.mjs';
import { sceneNodeName, MAX_SCENES } from './ember/scene/banks.mjs';
import { Sp16PatternEditError, bad, isInt } from './sp16-edit-error.js';
import { parseSampleRef } from './sp16-project-reader.js';

export const SAMPLE_OPS = Object.freeze(['smp', 'rgn', 'slc']);
export const isSampleOp = (o) => !!o && SAMPLE_OPS.includes(o.op);
const MAX_FRAMES = 0x7fffffff; // int leaf
export const MAX_SLICES = 64; // the most a device save holds
// A sample ref the unit can resolve: the card's sample folder or a package temp member. Printable ASCII only (editors keep to ASCII, FORMAT.md).
const REF_RE = /^\$(?:Int0|Ext0)\/%(?:Smp|Tmp)\/[\x20-\x7e]+$/;
export const isAssignableRef = (ref) => typeof ref === 'string' && ref.length <= 400 && REF_RE.test(ref) && !ref.split('/').includes('..');

// ── 1. the op ───────────────────────────────────────────────────────────────

/** Validates one sample op. Throws BAD_EDIT. */
export function cleanSampleOp(raw) {
  if (!isInt(raw.scene, 0, MAX_SCENES - 1)) throw bad(`scene must be 0-${MAX_SCENES - 1}`);
  if (!isInt(raw.track, 0, 15)) throw bad('track must be 0-15');
  const base = { op: raw.op, scene: raw.scene, track: raw.track };
  if (raw.op === 'smp') {
    if (!isAssignableRef(raw.ref)) throw bad('sample ref must be a card or package sample');
    if (!isInt(raw.frames, 1, MAX_FRAMES)) throw bad('frames must be a positive integer');
    return { ...base, ref: raw.ref, frames: raw.frames };
  }
  if (raw.op === 'rgn') {
    const { start, loopStart, length } = raw;
    if (!isInt(start, 0, MAX_FRAMES) || !isInt(length, 1, MAX_FRAMES) || !isInt(loopStart, 0,
      MAX_FRAMES)) throw bad('start, loop start and length must be frames');
    if (start + length > MAX_FRAMES) throw bad('region is too long');
    if (loopStart < start || loopStart >= start + length) throw bad('loop start must sit inside the region');
    return { ...base, start, loopStart, length };
  }
  if (raw.op === 'slc') {
    const g = raw.grids;
    if (!Array.isArray(g) || g.length === 1 || g.length > MAX_SLICES + 1) throw bad(`grids must be empty or 2-${MAX_SLICES + 1} boundaries`);
    for (let i = 0; i < g.length; i += 1) {
      if (!isInt(g[i], 0, MAX_FRAMES)) throw bad('grid points must be frames');
      if (i && g[i] <= g[i - 1]) throw bad('grid points must rise');
    }
    return { ...base, grids: [...g] };
  }
  throw bad(`unknown sample edit "${String(raw.op).slice(0, 12)}"`);
}

/** Adds one cleaned op: it replaces the earlier op of its kind on the track; a new sample also drops that track's region and slice edits. */
export function pushSampleOp(ops, op) {
  const same = (o) => o.scene === op.scene && o.track === op.track;
  const drop = op.op === 'smp' ? (o) => isSampleOp(o) && same(o) : (o) => o.op === op.op && same(o);
  return [...ops.filter((o) => !drop(o)), op];
}

// ── 2. the view ─────────────────────────────────────────────────────────────

/** One op laid over a view pad (a new object). Fields the pad lacks are left alone (as the tree layer refuses them). */
function padWithSampleOp(pad, op) {
  if (op.op === 'smp') {
    const next = { ...pad, sample: parseSampleRef(op.ref), startSample: 0, loopStartSample: 0, lengthSample: op.frames };
    if (Array.isArray(pad.grids)) next.grids = [];
    return next;
  }
  if (op.op === 'rgn') return { ...pad, startSample: op.start, loopStartSample: op.loopStart, lengthSample: op.length };
  return { ...pad, grids: op.grids, nGrids: Math.max(1, op.grids.length - 1) };
}

/** `tracks` of scene `slot` with the sample ops applied in list order (new objects for edited pads, the rest shared). */
export function tracksWithSampleOps(tracks, ops, slot) {
  const mine = ops.filter((o) => isSampleOp(o) && o.scene === slot);
  if (!mine.length || !Array.isArray(tracks)) return tracks;
  const out = [...tracks];
  for (const op of mine) if (out[op.track]) out[op.track] = padWithSampleOp(out[op.track], op);
  return out;
}

// ── 3. the tree ─────────────────────────────────────────────────────────────

const sameArray = (a, b) => Array.isArray(a) && a.length === b.length && a.every((v, i) => v === b[i]);

/** Applies the sample ops to a parsed ValueTree in list order. Returns { smp: leaves edited }. A refused op throws TRACK_REFUSED with its `opIndex`. */
export function applySampleOpsToTree(root, rawOps) {
  let edited = 0;
  rawOps.forEach((op, opIndex) => {
    if (!isSampleOp(op)) return;
    const fail = (message) => Object.assign(new Sp16PatternEditError('TRACK_REFUSED', message), { opIndex });
    const scenePath = `ProjectData/${sceneNodeName(op.scene)}`;
    if (!getNode(root, scenePath)) throw new Sp16PatternEditError('SCENE_MISSING', `scene ${op.scene + 1} is not in this project`);
    const trackPath = `${scenePath}/TrackData${op.track}`;
    const leafAt = (path, name, type) => {
      const node = getNode(root, path);
      if (!node) throw fail(`track ${op.track + 1} has no ${path.split('/').pop()}`);
      const v = node.props.find((p) => p.name === name)?.var;
      if (!v) throw fail(`track ${op.track + 1} has no ${name} to edit`);
      if (v.type !== type) throw fail(`track ${op.track + 1} ${name} is stored as ${v.type}`);
      return v;
    };
    const put = (path, name, type, value) => {
      const cur = leafAt(path, name, type);
      if (type === 'array' ? sameArray(cur.value.map((x) => x.value), value) : cur.value === value) return;
      setVar(root, path, name, type === 'array' ? V.array(value.map((x) => V.int(x))) : type === 'string' ? V.string(value) : V.int(value));
      edited += 1;
    };
    const pb = `${trackPath}/PlaybackData`;
    const sl = `${trackPath}/SliceData`;
    if (op.op === 'smp') {
      leafAt(pb, 'audioSourceUrl', 'string'); // check every leaf before the first write: a refused op changes nothing
      ['startSample', 'loopStartSample', 'lengthSample'].forEach((n) => leafAt(pb, n, 'int'));
      const hasGrid = !!getNode(root, sl)?.props.find((p) => p.name === 'grids');
      put(pb, 'audioSourceUrl', 'string', op.ref);
      put(pb, 'startSample', 'int', 0);
      put(pb, 'loopStartSample', 'int', 0);
      put(pb, 'lengthSample', 'int', op.frames);
      if (hasGrid) put(sl, 'grids', 'array', []);
    } else if (op.op === 'rgn') {
      ['startSample', 'loopStartSample', 'lengthSample'].forEach((n) => leafAt(pb, n, 'int'));
      put(pb, 'startSample', 'int', op.start);
      put(pb, 'loopStartSample', 'int', op.loopStart);
      put(pb, 'lengthSample', 'int', op.length);
    } else {
      leafAt(sl, 'grids', 'array'); leafAt(sl, 'nGrids', 'int');
      put(sl, 'grids', 'array', op.grids);
      put(sl, 'nGrids', 'int', Math.max(1, op.grids.length - 1));
    }
  });
  return { smp: edited };
}
