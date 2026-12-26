// SP-16 track edit ops: the per-track sound settings the EMBER pages edit (HOME / MIXER volume and pan, PLAYBACK, AMP ENVELOPE, LFO).
//
// Same three layers as sp16-fx-edit.js, and the ops join the same edit list (sp16-pattern-edit.js):
//   1. the op (`cleanTrackOp`, `pushTrackOp`): one field of one track, validated against TRACK_FIELDS and clamped;
// 2. the VIEW layer (`tracksWithOps`): the reader's `scene.tracks` with the ops laid over them, so the CLASSIC and EMBER glass and the player see an
// edit at once;
//   3. the TREE layer (`applyTrackOpsToTree`): setVar on the one leaf; a leaf the file does not have, or holds as another type, is refused (never added).
//
// Op: { op: 'trk', scene, track, field, value }   field = a key of TRACK_FIELDS ('volume', 'amp.attackNorm', 'lfo.depth', ...).
// Ranges: every enum below is a value seen in real project files (library survey, 68k tracks); nothing unseen is ever written.
// INFERRED (no spec): the LFO destination codes (LFO_DESTS), the pan and choke ranges, the LFO speed and AMP time curves (texts only).
import { getNode, setVar, V } from './ember/prj/valuetree.mjs';
import { sceneNodeName, MAX_SCENES } from './ember/scene/banks.mjs';
import { Sp16PatternEditError, bad, isInt } from './sp16-edit-error.js';
import { PITCH_CENTS_MAX, PITCH_CENTS_MIN } from './sp16-format/enums.js';

const clampInt = (v, lo, hi) => Math.min(hi, Math.max(lo, Math.round(v)));
const NORM_STEPS = 127; // stored norms are k / 127 in float32 (every file value seen is)

/**
 * LFO destination codes. Stored as an int; 0 = none on 54k of 68k tracks. The rest is UNVERIFIED on the unit. The names and `play` follow the preview's one
 * LFO engine (sp16-lfo.js LFO_DEST: 10 PITCH, 11 START, 13 LENGTH, 20 VOLUME, 30 PAN); a test keeps the two in step. Other codes (21, 23, 31, 1xx / 2xx FX
 * parameters, ...) are shown raw, kept, never offered.
 * `play`: the preview moves this target on a sounding voice; START / LENGTH are stored and shown only (per-hit, not wired yet).
 */
export const LFO_DESTS = Object.freeze([
  { code: 0, label: 'OFF', play: false },
  { code: 10, label: 'PITCH', play: 'pitch' },
  { code: 11, label: 'START', play: false },
  { code: 13, label: 'LENGTH', play: false },
  { code: 20, label: 'VOLUME', play: 'volume' },
  { code: 30, label: 'PAN', play: 'pan' },
]);
const LFO_DEST_CODES = LFO_DESTS.map((d) => d.code);
const lfoDest = (code) => LFO_DESTS.find((d) => d.code === code) || null;
/** Text of a destination code: the known name, FX1 / FX2 plus the raw parameter number, or the raw code. */
export function lfoDestText(code) {
  const d = lfoDest(code);
  if (d) return d.label;
  if (Number.isInteger(code) && code >= 100 && code < 300) return `FX${Math.floor(code / 100)} ${code % 100}`;
  return Number.isInteger(code) ? `CODE ${code}` : '--';
}

const fieldDef = (node, leaf, kind, o = {}) => ({ node, leaf, kind, ...o });
/**
 * Every editable field: `node` = child of TrackData<t> ('' = the track node), `leaf`, `kind` int | norm | bool | enum, range or values, `path` in the
 * view pad.
 */
export const TRACK_FIELDS = Object.freeze({
  volume: fieldDef('', 'volume', 'int', { min: 0, max: 127 }),
  pan: fieldDef('', 'pan', 'int', { min: -64, max: 63 }),
  triggerMode: fieldDef('', 'triggerMode', 'enum', { values: ['OneShot', 'Gate'] }),
  chokeGroup: fieldDef('', 'chokeGroup', 'int', { min: -1, max: 3 }),
  pitchCent: fieldDef('PlaybackData', 'pitchCent', 'int', { min: PITCH_CENTS_MIN, max: PITCH_CENTS_MAX }),
  bLoop: fieldDef('PlaybackData', 'bLoop', 'bool'),
  bReverse: fieldDef('PlaybackData', 'bReverse', 'bool'),
  stretchMode: fieldDef('PlaybackData', 'stretchMode', 'enum', { values: ['Off', 'Resample', 'MT'] }),
  'amp.volumeIndex': fieldDef('AmpEnvelopeData', 'volumeIndex', 'int', { min: 0, max: 127 }),
  'amp.attackNorm': fieldDef('AmpEnvelopeData', 'attackNorm', 'norm'),
  'amp.holdNorm': fieldDef('AmpEnvelopeData', 'holdNorm', 'norm'),
  'amp.releaseNorm': fieldDef('AmpEnvelopeData', 'releaseNorm', 'norm'),
  'amp.bVelocityEffective': fieldDef('AmpEnvelopeData', 'bVelocityEffective', 'bool'),
  'amp.bSync': fieldDef('AmpEnvelopeData', 'bSync', 'bool'),
  'amp.bBypass': fieldDef('AmpEnvelopeData', 'bBypass', 'bool'),
  'lfo.speed': fieldDef('LfoData', 'speed', 'norm'),
  'lfo.depth': fieldDef('LfoData', 'depth', 'int', { min: -64, max: 63 }),
  'lfo.phaseOffset': fieldDef('LfoData', 'phaseOffset', 'int', { min: 0, max: 127 }),
  'lfo.destination': fieldDef('LfoData', 'destination', 'code', { values: LFO_DEST_CODES }),
  'lfo.type': fieldDef('LfoData', 'type', 'enum', { values: ['Sine', 'Triangle', 'Saw', 'Random'] }),
  'lfo.triggerMode': fieldDef('LfoData', 'triggerMode', 'enum', { values: ['Trigger', 'Free', 'SampleHold'] }),
  'lfo.triggerOn': fieldDef('LfoData', 'triggerOn', 'enum', { values: ['Full', 'FullAndHalf'] }),
  'lfo.sync': fieldDef('LfoData', 'sync', 'bool'),
  'lfo.bypass': fieldDef('LfoData', 'bypass', 'bool'),
});
export const isTrackOp = (o) => !!o && o.op === 'trk';

/** The view pad object a field lives in: 'amp.x' -> pad.ampEnv, 'lfo.x' -> pad.lfo, else the pad. */
const groupOf = (field) => (field.startsWith('amp.') ? 'ampEnv' : field.startsWith('lfo.') ? 'lfo' : null);
const keyOf = (field) => field.replace(/^(amp|lfo)\./, '');
/** The value a pad holds for `field` (undefined when the file has no such leaf). */
export function trackValue(pad, field) {
  const g = groupOf(field);
  const src = g ? pad?.[g] : pad;
  return src ? src[keyOf(field)] : undefined;
}
/** Norm (0..1 double) <-> knob value 0..127. */
export const normToKnob = (x) => (Number.isFinite(x) ? clampInt(x * NORM_STEPS, 0, NORM_STEPS) : null);
export const knobToNorm = (k) => Math.fround(clampInt(k, 0, NORM_STEPS) / NORM_STEPS);

// ── 1. the op ───────────────────────────────────────────────────────────────

/** Validates and normalises one track op (clamps numbers; norms are snapped to k / 127). Throws BAD_EDIT. */
export function cleanTrackOp(raw) {
  if (!isInt(raw.scene, 0, MAX_SCENES - 1)) throw bad(`scene must be 0-${MAX_SCENES - 1}`);
  if (!isInt(raw.track, 0, 15)) throw bad('track must be 0-15');
  const f = TRACK_FIELDS[raw.field];
  if (!f) throw bad(`unknown track field "${String(raw.field).slice(0, 24)}"`);
  const base = { op: 'trk', scene: raw.scene, track: raw.track, field: raw.field };
  const v = raw.value;
  if (f.kind === 'bool') { if (typeof v !== 'boolean') throw bad('value must be true or false'); return { ...base, value: v }; }
  if (f.kind === 'enum' || f.kind === 'code') { if (!f.values.includes(v)) throw bad(
    `${raw.field} has no value "${String(v).slice(0, 24)}"`); return { ...base, value: v }; }
  if (!Number.isFinite(v)) throw bad('value must be a number');
  if (f.kind === 'norm') return { ...base, value: knobToNorm(v * NORM_STEPS) };
  return { ...base, value: clampInt(v, f.min, f.max) };
}

/** Adds one cleaned track op: it replaces the earlier op on the same field of the same track. Returns a new list. */
export function pushTrackOp(ops, op) {
  return [...ops.filter((o) => !(o.op === 'trk' && o.scene === op.scene && o.track === op.track && o.field === op.field)), op];
}

// ── 2. the view ─────────────────────────────────────────────────────────────

/** `tracks` of scene `slot` with the track ops applied (new objects for the edited pads, the rest shared). A field the pad lacks is skipped. */
export function tracksWithOps(tracks, ops, slot) {
  const mine = ops.filter((o) => o.op === 'trk' && o.scene === slot);
  if (!mine.length || !Array.isArray(tracks)) return tracks;
  const out = [...tracks];
  let changed = false;
  for (const op of mine) {
    const pad = out[op.track];
    if (!pad || trackValue(pad, op.field) === undefined) continue;
    const g = groupOf(op.field);
    const k = keyOf(op.field);
    out[op.track] = g ? { ...pad, [g]: { ...pad[g], [k]: op.value } } : { ...pad, [k]: op.value };
    changed = true;
  }
  return changed ? out : tracks;
}

// ── 3. the tree ─────────────────────────────────────────────────────────────

const VAR_TYPE = { int: 'int', code: 'int', norm: 'double', bool: 'bool', enum: 'string' };
const makeVar = (kind, v) => (kind === 'norm' ? V.double(v) : kind === 'bool' ? V.bool(v) : kind === 'enum' ? V.string(v) : V.int(v));

/** Applies the track ops to a parsed ValueTree. Returns { trk: leaves edited }. A refused op throws TRACK_REFUSED with its `opIndex` (the client drops it). */
export function applyTrackOpsToTree(root, rawOps) {
  const indexOf = new Map(rawOps.map((o, i) => [o, i]));
  const last = new Map();
  for (const op of rawOps) if (isTrackOp(op)) last.set(`${op.scene}:${op.track}:${op.field}`, op); // the last op of a field wins (pushTrackOp keeps one anyway)
  let edited = 0;
  for (const op of last.values()) {
    const fail = (message) => Object.assign(new Sp16PatternEditError('TRACK_REFUSED', message), { opIndex: indexOf.get(op) });
    const f = TRACK_FIELDS[op.field];
    const scenePath = `ProjectData/${sceneNodeName(op.scene)}`;
    if (!getNode(root, scenePath)) throw new Sp16PatternEditError('SCENE_MISSING', `scene ${op.scene + 1} is not in this project`);
    const path = `${scenePath}/TrackData${op.track}${f.node ? `/${f.node}` : ''}`;
    const node = getNode(root, path);
    if (!node) throw fail(`scene ${op.scene + 1} track ${op.track + 1} has no ${f.node || 'TrackData'}`);
    const cur = node.props.find((p) => p.name === f.leaf)?.var;
    if (!cur) throw fail(`track ${op.track + 1} has no ${f.leaf} to edit`);
    if (cur.type !== VAR_TYPE[f.kind]) throw fail(`track ${op.track + 1} ${f.leaf} is stored as ${cur.type}`);
    const same = f.kind === 'norm' ? Math.fround(cur.value) === op.value : cur.value === op.value;
    if (same) continue;
    setVar(root, path, f.leaf, makeVar(f.kind, op.value));
    edited += 1;
  }
  return { trk: edited };
}
