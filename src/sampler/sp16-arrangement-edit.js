// SP-16 arrangement edit: the ops that change ArrangementData0 (rows, ARR on/off), as a compact EDIT LIST.
// One pure row engine (`applyArrangementOps`) serves the preview (view layer: the player plays the edited rows at once) and the server
// (tree layer, in sp16-pattern-edit.js: the same ops on the lossless ValueTree). Row = { scene, pattern, repeats, bpm } (zero-based, as stored).
//
// Ops (applied in order):
// { op: 'arr-set', row, scene?, pattern?, repeats?, bpm? } changes fields of an existing row (repeats 1..SP16_OBSERVED_MAX_REPEATS, bpm 0 = keep the
// tempo)
//   { op: 'arr-insert', at, scene, pattern, repeats?, bpm? } inserts a row before index `at` (at = row count appends); repeats 1, bpm 0 = inherit by default
//   { op: 'arr-delete', row }                                removes a row
//   { op: 'arr-move',   from, to }                           moves a row to index `to`
//   { op: 'arr-on',     on }                                 ProjectData.bPlayArrangement
// Limits come from sp16-arrangement-codec.js: 999 rows, repeats 1..4 for edits (the observed policy; a row the file already holds with more keeps it
// until it is edited), bpm a nonnegative float32 (0 = inherit).
import { SP16_ARRANGEMENT_CAPACITY, SP16_OBSERVED_MAX_REPEATS } from './sp16-arrangement-codec.js';
import { bad, isInt } from './sp16-edit-error.js';

export const ARRANGEMENT_OPS = Object.freeze(['arr-set', 'arr-insert', 'arr-delete', 'arr-move', 'arr-on']);
export const isArrangementOp = (o) => !!o && ARRANGEMENT_OPS.includes(o.op);
export const ARRANGEMENT_MAX_ROWS = SP16_ARRANGEMENT_CAPACITY;
export const ARRANGEMENT_MAX_REPEATS = SP16_OBSERVED_MAX_REPEATS;

const lastRow = ARRANGEMENT_MAX_ROWS - 1;

function cleanBpm(v) {
  const r = Math.fround(v);
  if (typeof v !== 'number' || !Number.isFinite(v) || v < 0 || !Number.isFinite(r) || (v > 0 && r === 0)) throw bad('bpm must be 0 or a positive tempo');
  return v;
}

/** Validates and normalises one arrangement op (drops unknown keys). Throws BAD_EDIT. */
export function cleanArrangementOp(raw) {
  const { op } = raw;
  if (op === 'arr-on') {
    if (typeof raw.on !== 'boolean') throw bad('on must be true or false');
    return { op, on: raw.on };
  }
  if (op === 'arr-delete') {
    if (!isInt(raw.row, 0, lastRow)) throw bad(`row must be 0-${lastRow}`);
    return { op, row: raw.row };
  }
  if (op === 'arr-move') {
    if (!isInt(raw.from, 0, lastRow) || !isInt(raw.to, 0, lastRow)) throw bad(`rows must be 0-${lastRow}`);
    return { op, from: raw.from, to: raw.to };
  }
  if (op === 'arr-set') {
    if (!isInt(raw.row, 0, lastRow)) throw bad(`row must be 0-${lastRow}`);
    const out = { op, row: raw.row };
    if (raw.scene !== undefined) { if (!isInt(raw.scene, 0, 15)) throw bad('scene must be 0-15'); out.scene = raw.scene; }
    if (raw.pattern !== undefined) { if (!isInt(raw.pattern, 0, 15)) throw bad('pattern must be 0-15'); out.pattern = raw.pattern; }
    if (raw.repeats !== undefined) { if (!isInt(raw.repeats, 1,
      ARRANGEMENT_MAX_REPEATS)) throw bad(`repeats must be 1-${ARRANGEMENT_MAX_REPEATS}`); out.repeats = raw.repeats; }
    if (raw.bpm !== undefined) out.bpm = cleanBpm(raw.bpm);
    if (Object.keys(out).length === 2) throw bad('arr-set changes nothing');
    return out;
  }
  // arr-insert
  if (!isInt(raw.at, 0, ARRANGEMENT_MAX_ROWS)) throw bad(`at must be 0-${ARRANGEMENT_MAX_ROWS}`);
  if (!isInt(raw.scene, 0, 15)) throw bad('scene must be 0-15');
  if (!isInt(raw.pattern, 0, 15)) throw bad('pattern must be 0-15');
  const repeats = raw.repeats === undefined ? 1 : raw.repeats;
  if (!isInt(repeats, 1, ARRANGEMENT_MAX_REPEATS)) throw bad(`repeats must be 1-${ARRANGEMENT_MAX_REPEATS}`);
  const bpm = raw.bpm === undefined ? 0 : cleanBpm(raw.bpm);
  return { op, at: raw.at, scene: raw.scene, pattern: raw.pattern, repeats, bpm };
}

/**
 * Adds one cleaned arrangement op to an op list. A later arr-on replaces the earlier one; consecutive arr-set ops on the same row merge,
 * so tapping + / - does not grow the list. Returns a new list.
 */
export function pushArrangementOp(ops, op) {
  if (op.op === 'arr-on') return [...ops.filter((o) => o.op !== 'arr-on'), op];
  const prev = ops[ops.length - 1];
  if (op.op === 'arr-set' && prev?.op === 'arr-set' && prev.row === op.row) return [...ops.slice(0, -1), { ...prev, ...op }];
  return [...ops, op];
}

const rowOf = (r) => ({ scene: r.scene, pattern: r.pattern, repeats: r.repeats, bpm: r.bpm });

/**
 * Applies the arrangement ops to a row list ({ scene, pattern, repeats, bpm }...). Pure. Throws BAD_EDIT for a row index outside the
 * list or an insert into a full arrangement.
 * @returns {{ rows: object[], playArrangement: boolean|undefined }} playArrangement = the last arr-on, undefined when none
 */
export function applyArrangementOps(baseRows, ops) {
  const rows = (baseRows || []).map(rowOf);
  let playArrangement;
  for (const op of ops) {
    if (!isArrangementOp(op)) continue;
    if (op.op === 'arr-on') { playArrangement = op.on; continue; }
    if (op.op === 'arr-insert') {
      if (rows.length >= ARRANGEMENT_MAX_ROWS) throw bad('the arrangement is full');
      if (op.at > rows.length) throw bad('insert position is past the end');
      rows.splice(op.at, 0, { scene: op.scene, pattern: op.pattern, repeats: op.repeats, bpm: op.bpm });
      continue;
    }
    if (op.op === 'arr-move') {
      if (op.from >= rows.length || op.to >= rows.length) throw bad('row is not in the arrangement');
      const [moved] = rows.splice(op.from, 1);
      rows.splice(op.to, 0, moved);
      continue;
    }
    if (op.row >= rows.length) throw bad('row is not in the arrangement');
    if (op.op === 'arr-delete') { rows.splice(op.row, 1); continue; }
    const { op: _kind, row: _row, ...fields } = op; // arr-set
    Object.assign(rows[op.row], fields);
  }
  return { rows, playArrangement };
}

/** The reader's arrangement ({ length, rows:[{row, scene, pattern, repeats, bpm}] } | null) with the ops laid over it. No arrangement op: the same object. */
export function arrangementWithOps(base, ops) {
  if (!ops.some(isArrangementOp)) return { arrangement: base, playArrangement: undefined };
  const { rows, playArrangement } = applyArrangementOps(base?.rows || [], ops);
  return { arrangement: { ...(base || {}), length: rows.length, rows: rows.map((r, i) => ({ row: i, ...r })) }, playArrangement };
}

/** A freshly read project opens in ARRANGEMENT playback when its file says so (bPlayArrangement) and it has rows to play. */
export const arrangementOnAtLoad = (project) => project?.playArrangement === true && (project.arrangement?.rows?.length || 0) > 0;
