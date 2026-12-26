// SP-16 tempo edit: patch ONLY the bpm leaves of a project (`projectBpm` on the root, `bpm` on a `SceneData<n>`; scene bpm 0 = follow the project).
//
// Pure ESM on platform primitives (same family as sp16-scene-transplant.js), so it runs in node:test and in browsers.
// Nothing else in the project is touched: the inflated ProjectData is patched leaf by leaf (parseTlv + applyPatches), so every other
// scene, pattern, arrangement row and sample reference stays byte-identical. For a `.tpkg` the zip is rewritten at BYTE level: only the
// `.prj` member's data is replaced (same stored / deflated method), every other member is copied verbatim and only the central
// directory offsets after it shift. Zip64 and encrypted archives are refused (UNSUPPORTED).
//
// Arrangement rows carry their own f32 bpm (0 = inherit). This module never rewrites rows: a row that pins a tempo keeps it.

import {
  applyPatches, encodeDoubleField, encodeIntField, parseTlv, unwrapVltrgzip, wrapVltrgzip,
} from './sp16-scn-writer.js';
import { Sp16BpmEditError } from './sp16-edit-error.js';
import { appendTpkgMembers, patchTpkgPrj } from './sp16-zip-write.js';
import { sceneNodeName } from './ember/scene/banks.mjs';
import { VLTRGZIP_MAGIC } from './sp16-format/constants.js';
import { BPM_MAX, BPM_MIN } from './sp16-format/enums.js';

export { Sp16BpmEditError, appendTpkgMembers, patchTpkgPrj };

export const SP16_BPM_MIN = BPM_MIN;
export const SP16_BPM_MAX = BPM_MAX;
const SP16_SCENE_SLOT_COUNT = 64; // banks A-D (scenes 16..63 are `Sp16xSceneData<n>` nodes)

/** One decimal, inside 40..300. Returns the rounded number or null. `allowZero` accepts 0 (scene: follow the project). */
export function normalizeBpm(value, { allowZero = false } = {}) {
  const n = typeof value === 'string' && value.trim() !== '' ? Number(value) : value;
  if (typeof n !== 'number' || !Number.isFinite(n)) return null;
  if (allowZero && n === 0) return 0;
  const r = Math.round(n * 10) / 10;
  return r >= SP16_BPM_MIN && r <= SP16_BPM_MAX ? r : null;
}

/** Step a bpm by `delta` (one decimal, clamped to the range). A scene that follows the project (0) starts from `from`. */
export function stepBpm(current, delta, from = 120) {
  const base = Number.isFinite(current) && current > 0 ? current : from;
  const next = Math.round((base + delta) * 10) / 10;
  return Math.min(SP16_BPM_MAX, Math.max(SP16_BPM_MIN, next));
}

/**
 * Validates `{ projectBpm?, sceneBpm?: { [slot]: bpm } }` and returns the cleaned edits `{ projectBpm?, sceneBpm: { [slot]: bpm } }`.
 * Throws BAD_EDIT on a bad slot / bpm or an empty edit.
 */
export function cleanEdits(edits) {
  if (!edits || typeof edits !== 'object') throw new Sp16BpmEditError('BAD_EDIT', 'edits missing');
  const out = { sceneBpm: {} };
  if (edits.projectBpm !== undefined && edits.projectBpm !== null) {
    const p = normalizeBpm(edits.projectBpm);
    if (p === null) throw new Sp16BpmEditError('BAD_EDIT', `project bpm must be ${SP16_BPM_MIN}-${SP16_BPM_MAX}`);
    out.projectBpm = p;
  }
  const scenes = edits.sceneBpm && typeof edits.sceneBpm === 'object' && !Array.isArray(edits.sceneBpm) ? edits.sceneBpm : {};
  for (const [k, v] of Object.entries(scenes)) {
    const slot = Number(k);
    if (!/^\d+$/.test(k) || !Number.isInteger(slot) || slot < 0 || slot >= SP16_SCENE_SLOT_COUNT) throw new Sp16BpmEditError('BAD_EDIT',
      `scene slot must be 0-${SP16_SCENE_SLOT_COUNT - 1}`);
    const b = normalizeBpm(v, { allowZero: true });
    if (b === null) throw new Sp16BpmEditError('BAD_EDIT', `scene bpm must be 0 (follow project) or ${SP16_BPM_MIN}-${SP16_BPM_MAX}`);
    out.sceneBpm[slot] = b;
  }
  if (out.projectBpm === undefined && !Object.keys(out.sceneBpm).length) throw new Sp16BpmEditError('BAD_EDIT', 'no tempo edits');
  return out;
}

const TYPE_INT = 0x01;
const TYPE_DOUBLE = 0x04;

function bpmPatch(leaf, value, label) {
  if (!leaf) throw new Sp16BpmEditError('UNSUPPORTED', `${label} has no bpm field to edit`);
  if (leaf.type === TYPE_DOUBLE) return { start: leaf.fieldStart, end: leaf.end, bytes: encodeDoubleField(value) };
  if (leaf.type === TYPE_INT && Number.isInteger(value)) return { start: leaf.fieldStart, end: leaf.end, bytes: encodeIntField(value) };
  throw new Sp16BpmEditError('UNSUPPORTED', `${label} bpm field type is not editable`);
}

/** Patches the bpm leaves of an INFLATED ProjectData blob. Returns the new inflated bytes. */
export function patchBpmLeaves(inflated, rawEdits) {
  const edits = cleanEdits(rawEdits);
  let root;
  try { root = parseTlv(inflated); } catch (error) { throw new Sp16BpmEditError('BAD_SOURCE', `project unreadable: ${error.message}`); }
  if (root.key !== 'ProjectData') throw new Sp16BpmEditError('BAD_SOURCE', 'not a native ProjectData');
  const patches = [];
  if (edits.projectBpm !== undefined) patches.push(bpmPatch(root.leafByKey.get('projectBpm'), edits.projectBpm, 'the project'));
  for (const [slot, value] of Object.entries(edits.sceneBpm)) {
    const scene = root.containerByKey.get(sceneNodeName(Number(slot)));
    if (!scene) throw new Sp16BpmEditError('SCENE_MISSING', `scene ${Number(slot) + 1} is not in this project`);
    patches.push(bpmPatch(scene.leafByKey.get('bpm'), value, `scene ${Number(slot) + 1}`));
  }
  return applyPatches(inflated, patches);
}

const VLTR = VLTRGZIP_MAGIC;
const PROJECT_KEY = 'ProjectData\0';
const startsWith = (bytes, text) => bytes.length >= text.length && [...text].every((c, i) => bytes[i] === c.charCodeAt(0));

/** Patches a `.prj` member blob (vltrgzip-wrapped, or a raw ProjectData). Same envelope in, same envelope out. */
export async function patchPrjBlob(blob, edits) {
  const bytes = blob instanceof Uint8Array ? blob : new Uint8Array(blob);
  if (startsWith(bytes, PROJECT_KEY)) return patchBpmLeaves(bytes, edits);
  if (!startsWith(bytes, VLTR)) throw new Sp16BpmEditError('BAD_SOURCE', 'project blob is not vltrgzip');
  let inflated;
  try { inflated = await unwrapVltrgzip(bytes); } catch (error) { throw new Sp16BpmEditError('BAD_SOURCE', `project unreadable: ${error.message}`); }
  return wrapVltrgzip(patchBpmLeaves(inflated, edits));
}

// ── tpkg zip: replace one member's data, copy everything else verbatim (patchTpkgPrj, appendTpkgMembers: sp16-zip-write.js) ──

/**
 * Rewrites a `.tpkg` with the bpm leaves of its `.prj` member patched. Every other byte of every other member is copied unchanged;
 * the `.prj` member keeps its name, header and method (stored stays stored, deflated stays deflated).
 * @returns {Promise<Uint8Array>}
 */
export async function patchTpkgBpm(input, rawEdits) {
  const edits = cleanEdits(rawEdits);
  return patchTpkgPrj(input, (blob) => patchPrjBlob(blob, edits));
}

/** The stem for the edited copy: "<original stem> EDIT" (the -v2 versioning is the writer's job). */
export function editedStem(fileName) {
  return `${String(fileName || '').replace(/\.[^.\\/]+$/, '').split(/[\\/]/).pop()} EDIT`;
}

// ── UI-independent edit state (the preview keeps this; the server gets tempoPayload) ──────────────────
// edits = { project: number | null, scenes: { [slot]: number } } holds only values that DIFFER from the file as opened
// (`base` = { project, scenes: { [slot]: rawSceneBpm } }); scene value 0 = follow the project.

export const emptyTempoEdits = () => ({ project: null, scenes: {} });

export const tempoEdited = (edits) => !!edits && (edits.project !== null || Object.keys(edits.scenes).length > 0);

/** Sets one tempo ({ target: 'scene' | 'project', slot?, value }). A value equal to the opened file's drops the edit. Returns new edits. */
export function setTempoEdit(edits, base, { target, slot, value }) {
  const next = { project: edits.project, scenes: { ...edits.scenes } };
  if (target === 'project') {
    const v = normalizeBpm(value);
    if (v === null) return edits;
    next.project = v === base.project ? null : v;
  } else {
    const v = normalizeBpm(value, { allowZero: true });
    if (v === null || !Number.isInteger(slot)) return edits;
    if (v === (base.scenes[slot] ?? 0)) delete next.scenes[slot]; else next.scenes[slot] = v;
  }
  return next;
}

/** Body `edits` for the server (see saveBpmEditToVirtual). */
export function tempoPayload(edits) {
  return { ...(edits.project !== null ? { projectBpm: edits.project } : {}), sceneBpm: { ...edits.scenes } };
}

/** `base` of a freshly read project: the tempos as the file stores them. */
export const tempoBaseOf = (project) => ({ project: project.bpm,
  scenes: Object.fromEntries(project.scenes.map((s) => [s.slot, Number.isFinite(s.bpm) ? s.bpm : 0])) });

/** Project bpm and scenes with the edits applied over `base` (scenes whose tempo did not change keep their object): what the player and the LCD use. */
export function applyTempoEdits(project, base, edits) {
  const projectBpm = edits.project !== null ? edits.project : base.project;
  const scenes = project.scenes.map((s) => {
    const raw = Object.prototype.hasOwnProperty.call(edits.scenes, s.slot) ? edits.scenes[s.slot] : (base.scenes[s.slot] ?? 0);
    const effective = raw > 0 ? raw : projectBpm;
    return s.bpm === raw && s.effectiveBpm === effective ? s : { ...s, bpm: raw, effectiveBpm: effective };
  });
  return { projectBpm, scenes };
}
