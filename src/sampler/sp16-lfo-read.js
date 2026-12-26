// SP-16 track LFO, reading half: LfoData from a project value tree or the reader's pad.lfo, as plain data. Pure, no WebAudio.
// The playback half is sp16-lfo.js, which re-exports these names.

import { parse } from './ember/prj/valuetree.mjs';
import { unwrapContainer } from './ember/prj/container.mjs';
import { platformInflate } from './ember/compression.js';
import { readSp16Zip } from './sp16-zip-read.js';
import { utf8OrLatin1 } from './sp16-bytes.js';

function strOf(v) {
  if (!v) return undefined;
  if (typeof v.value === 'string') return v.value;
  if (v.type !== 'string' || !v.raw) return undefined;
  return utf8OrLatin1(v.raw.subarray(2 + (v.raw[0] & 0x7f), v.raw.length - 1)); // as the project reader decodes strings (sp16-reader-tree.js)
}

/** One LfoData node as plain data; `get(name)` returns the leaf var. Null when the node is missing. */
export function readLfoNode(get) {
  if (!get) return null;
  const n = (k, d) => { const v = get(k); return typeof v?.value === 'number' ? v.value : d; };
  const b = (k) => get(k)?.value === true;
  return {
    speed: n('speed', 0), depth: n('depth', 0), phase: n('phaseOffset', 0), dest: n('destination', 0),
    type: strOf(get('type')) ?? 'Sine', triggerMode: strOf(get('triggerMode')) ?? 'Trigger', triggerOn: strOf(get('triggerOn')) ?? 'Full',
    sync: b('sync'), randStart: n('randStartNum', 0), bypass: b('bypass'),
  };
}

const childOf = (node, type) => node?.children?.find((c) => c.type === type);
const propGet = (node) => (node ? (name) => node.props.find((p) => p.name === name)?.var : null);
const SCENE_RE = /^(?:SceneData|Sp16xSceneData)(\d+)$/;

/** LFOs of every scene of a parsed (raw) ProjectData root: Map(scene slot -> lfo[16] (null where missing)). */
export function readTreeLfos(root) {
  const out = new Map();
  for (const sc of root?.children || []) {
    const m = SCENE_RE.exec(sc.type);
    if (!m) continue;
    out.set(Number(m[1]), Array.from({ length: 16 }, (_, t) => readLfoNode(propGet(childOf(childOf(sc, `TrackData${t}`), 'LfoData')))));
  }
  return out;
}

/** Reads the LFOs of a `.prj` / `.scn` / `.tpkg` file's bytes. Never throws: an unreadable file gives an empty map. */
export async function readProjectLfos(bytes, fileName = '') {
  try {
    let blob = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    if (/\.(tpkg|scn)$/i.test(fileName) || (blob[0] === 0x50 && blob[1] === 0x4b)) {
      const members = await readSp16Zip(blob, []);
      const prj = members.find((m) => /\.prj$/i.test(m.name));
      if (!prj) return new Map();
      blob = prj.data;
    }
    const { payload } = await unwrapContainer(blob, { inflate: platformInflate });
    return readTreeLfos(parse(payload));
  } catch { return new Map(); }
}

/** Copies the LFOs onto the reader's project: scene.lfos = lfo[16]. Returns the same project (scenes mutated in place). */
export function attachLfos(project, lfoMap) {
  for (const sc of project?.scenes || []) {
    const l = lfoMap?.get(sc.slot);
    if (l) sc.lfos = l;
  }
  return project;
}

/**
 * The reader's `pad.lfo` (raw LfoData leaf names, also what EMBER's track edits write: sp16-track-edit.js) in the engine shape readLfoNode gives.
 * An object already in the engine shape (no `destination` key) is returned as is.
 */
export function lfoFromLeaves(raw) {
  if (!raw || !('destination' in raw)) return raw || null;
  const n = (v, d) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
  const str = (v, d) => (typeof v === 'string' ? v : d);
  return {
    speed: n(raw.speed, 0), depth: n(raw.depth, 0), phase: n(raw.phaseOffset, 0), dest: n(raw.destination, 0),
    type: str(raw.type, 'Sine'), triggerMode: str(raw.triggerMode, 'Trigger'), triggerOn: str(raw.triggerOn, 'Full'),
    sync: raw.sync === true, randStart: n(raw.randStartNum, 0), bypass: raw.bypass === true,
  };
}

/** The LFO of a track: the reader's `tracks[t].lfo` when present (live EMBER edits land there), else `scene.lfos[t]`. */
export const lfoOf = (scene, t) => lfoFromLeaves(scene?.tracks?.[t]?.lfo) ?? scene?.lfos?.[t] ?? null;
