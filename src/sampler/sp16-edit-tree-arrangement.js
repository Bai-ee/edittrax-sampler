// Loop Studio: the arrangement ops of an edit list applied to the real project's ValueTree.

import { getNode, setVar, V } from './ember/prj/valuetree.mjs';
import { sceneNodeName } from './ember/scene/banks.mjs';
import { decodeArrangementSections, SP16_ARRANGEMENT_BYTES, SP16_ARRANGEMENT_ROW_BYTES } from './sp16-arrangement-codec.js';
import { Sp16PatternEditError } from './sp16-edit-error.js';
import { sameBytes } from './sp16-bytes.js';
import { isArrangementOp, applyArrangementOps, ARRANGEMENT_MAX_ROWS } from './sp16-arrangement-edit.js';

export async function applyArrangementToTree(root, ops, { inflate, deflate }) {
  const arrOps = ops.filter(isArrangementOp);
  if (!arrOps.length) return false;
  const node = root.children.find((c) => /^ArrangementData\d*$/.test(c.type));
  if (!node) throw new Sp16PatternEditError('UNSUPPORTED', 'this project has no ArrangementData to edit');
  const path = `ProjectData/${node.type}`;
  const lengthProp = node.props.find((p) => p.name === 'length');
  const sectionsProp = node.props.find((p) => p.name === 'Sections');
  if (!lengthProp || lengthProp.var.type !== 'int' || !sectionsProp || sectionsProp.var.type !== 'binary') throw new Sp16PatternEditError(
    'UNSUPPORTED', 'ArrangementData needs integer length and binary Sections');
  if (node.props.some((p) => p.name === 'sp16xBanks') && arrOps.some((o) => o.op === 'arr-insert' || o.op === 'arr-delete' || o.op === 'arr-move')) {
    throw new Sp16PatternEditError('UNSUPPORTED', 'this arrangement carries bank data (sp16xBanks): rows cannot be inserted, deleted or moved');
  }
  const raw = Uint8Array.from(await inflate(sectionsProp.var.value));
  if (raw.byteLength !== SP16_ARRANGEMENT_BYTES) throw new Sp16PatternEditError('UNSUPPORTED', `arrangement Sections is ${raw.byteLength} bytes`);
  const count = lengthProp.var.value;
  if (!Number.isInteger(count) || count < 0 || count > ARRANGEMENT_MAX_ROWS) throw new Sp16PatternEditError('UNSUPPORTED',
    'arrangement length is out of range');
  let before;
  try { before = decodeArrangementSections(raw, { length: count }); } catch (error) { throw new Sp16PatternEditError('UNSUPPORTED',
    `arrangement unreadable: ${error.message}`); }
  const { rows,
    playArrangement } = applyArrangementOps(before.map((r) => ({ scene: r.sceneIndex, pattern: r.patternIndex, repeats: r.repeats,
    bpm: r.bpm })), arrOps);
  for (const op of arrOps) {
    if (op.op !== 'arr-set' && op.op !== 'arr-insert') continue;
    if (op.scene !== undefined && !getNode(root, `ProjectData/${sceneNodeName(op.scene)}`)) throw new Sp16PatternEditError('SCENE_MISSING',
      `scene ${op.scene + 1} is not in this project`);
  }
  // Only the rows that differ are written (an unchanged row keeps its stored bytes); rows past the new end go back to the native default 0/0/1/0.
  const next = Uint8Array.from(raw);
  const view = new DataView(next.buffer);
  const writeRow = (i, r) => {
    const o = i * SP16_ARRANGEMENT_ROW_BYTES;
    view.setUint8(o, r.scene); view.setUint8(o + 1, r.pattern); view.setUint16(o + 2, r.repeats, true); view.setFloat32(o + 4, r.bpm, true);
  };
  rows.forEach((r, i) => {
    const old = before[i];
    if (!old || old.sceneIndex !== r.scene || old.patternIndex !== r.pattern || old.repeats !== r.repeats || !Object.is(old.bpm, r.bpm)) writeRow(i, r);
  });
  for (let i = rows.length; i < before.length; i += 1) writeRow(i, { scene: 0, pattern: 0, repeats: 1, bpm: 0 });
  let touched = false;
  if (!sameBytes(next, raw)) { setVar(root, path, 'Sections', V.binary(Uint8Array.from(await deflate(next)))); touched = true; }
  if (rows.length !== count) { setVar(root, path, 'length', V.int(rows.length)); touched = true; }
  if (playArrangement !== undefined) {
    const cur = getNode(root, 'ProjectData')?.props.find((p) => p.name === 'bPlayArrangement')?.var;
    if (!cur || cur.type !== 'bool') throw new Sp16PatternEditError('UNSUPPORTED', 'ProjectData has no bPlayArrangement flag to edit');
    if (cur.value !== playArrangement) { setVar(root, 'ProjectData', 'bPlayArrangement', V.bool(playArrangement)); touched = true; }
  }
  return touched;
}
