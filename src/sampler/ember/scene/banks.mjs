// From pair (commit 889c7bf). Copyright (C) 2026 Bai-ee. SPDX-License-Identifier: AGPL-3.0-only
// Banks A-D: scene/pattern index <-> bank/slot <-> node name, contiguity rules.
// Spec: docs/P0-SPEC.md 3.4 (bank maths and disk names are VERIFIED there).
// Plain values only: a "scene list" here is an array of present scene indexes.

export const BANK_COUNT = 4;
export const SLOTS_PER_BANK = 16;
export const MAX_SCENES = 64;
export const MAX_PATTERNS = 64;
export const BANK_NAMES = ['A', 'B', 'C', 'D'];

function assertIndex(i, max, what) {
  if (!Number.isInteger(i) || i < 0 || i >= max) throw new RangeError(`${what} ${i} out of range 0..${max - 1}`);
}

/** bank letter or 0..3 plus slot 0..15 -> index 0..63 */
export function indexOf(bank, slot) {
  const b = typeof bank === 'string' ? BANK_NAMES.indexOf(bank.toUpperCase()) : bank;
  assertIndex(b, BANK_COUNT, 'bank');
  assertIndex(slot, SLOTS_PER_BANK, 'slot');
  return b * SLOTS_PER_BANK + slot;
}

/** index 0..63 -> { bank: 0..3, bankName: 'A'..'D', slot: 0..15 } */
export function bankSlot(index) {
  assertIndex(index, MAX_SCENES, 'index');
  const bank = index >> 4;
  return { bank, bankName: BANK_NAMES[bank], slot: index & 15 };
}

/** Disk node name of a scene: stock names for 0..15, Sp16xSceneData<i> for 16..63. */
export function sceneNodeName(index) {
  assertIndex(index, MAX_SCENES, 'scene index');
  return index < 16 ? `SceneData${index}` : `Sp16xSceneData${index}`;
}

/** Disk node name of a pattern (inside any scene node). */
export function patternNodeName(index) {
  assertIndex(index, MAX_PATTERNS, 'pattern index');
  return index < 16 ? `PatternData${index}` : `Sp16xPatternData${index}`;
}

/** Inverse of sceneNodeName / patternNodeName. Returns { kind, index } or null. */
export function parseNodeName(name) {
  const m = /^(Sp16x)?(SceneData|PatternData)(\d+)$/.exec(name);
  if (!m) return null;
  const index = Number(m[3]);
  if (index > 63) return null;
  const extra = !!m[1];
  // Stock names only for 0..15; extension names only for 16..63.
  if (extra !== (index >= 16)) return null;
  return { kind: m[2] === 'SceneData' ? 'scene' : 'pattern', index };
}

/**
 * Validate a list of present scene indexes.
 * Rules: bank A (0..15) must be complete; from 16 up indexes must be contiguous
 * (loader counts upward from 0 while the node exists, so a gap hides everything after it).
 * Returns { ok, errors[], count (scenes the loader would see), hidden[] (present but invisible) }.
 */
export function validateScenes(indexes) {
  const errors = [];
  const set = new Set();
  for (const i of indexes) {
    if (!Number.isInteger(i) || i < 0 || i >= MAX_SCENES) { errors.push(`scene index ${i} out of range 0..63`); continue; }
    if (set.has(i)) errors.push(`duplicate scene index ${i}`);
    set.add(i);
  }
  for (let i = 0; i < 16; i++) if (!set.has(i)) errors.push(`bank A scene ${i} missing (bank A must hold all 16)`);
  let count = 0;
  while (set.has(count)) count++;
  const hidden = [...set].filter((i) => i >= count).sort((a, b) => a - b);
  for (const i of hidden) {
    if (i >= 16) errors.push(`scene ${i} is invisible: scene ${count} is missing before it (gap)`);
  }
  return { ok: errors.length === 0, errors, count, hidden };
}

/** Pattern slots are sparse; only check range and duplicates. */
export function validatePatterns(indexes) {
  const errors = [];
  const seen = new Set();
  for (const i of indexes) {
    if (!Number.isInteger(i) || i < 0 || i >= MAX_PATTERNS) errors.push(`pattern index ${i} out of range 0..63`);
    else if (seen.has(i)) errors.push(`duplicate pattern index ${i}`);
    seen.add(i);
  }
  return { ok: errors.length === 0, errors };
}

/** Next index to add so the list stays contiguous: the loader-visible count. null when full. */
export function nextSceneIndex(indexes) {
  const { count } = validateScenes(indexes);
  return count >= MAX_SCENES ? null : count;
}

/** Add a scene at the end. Returns { indexes, added }. Throws when full or bank A is incomplete. */
export function addScene(indexes) {
  const v = validateScenes(indexes);
  if (!v.ok && v.errors.some((e) => e.startsWith('bank A') || e.startsWith('duplicate'))) {
    throw new Error(`cannot add: ${v.errors[0]}`);
  }
  if (v.count >= MAX_SCENES) throw new Error('all 64 scenes in use');
  const added = v.count;
  return { indexes: [...indexes.filter((i) => i < added), added].sort((a, b) => a - b), added };
}

/**
 * Remove a scene from banks B-D (index >= 16) and shift later ones down by one,
 * so indexes stay contiguous. Returns { indexes, moved: [{from,to}] } -- the caller
 * renames nodes and fixes follow GOTO targets / sp16xSceneIndex with `moved`.
 * Bank A scenes cannot be removed (stock needs all 16).
 */
export function removeScene(indexes, index) {
  if (!Number.isInteger(index) || index < 16 || index >= MAX_SCENES) throw new RangeError('only scenes 16..63 can be removed');
  const v = validateScenes(indexes);
  if (!v.ok) throw new Error(`cannot remove from an invalid list: ${v.errors[0]}`);
  if (index >= v.count) throw new RangeError(`scene ${index} is not present`);
  const moved = [];
  const out = [];
  for (let i = 0; i < v.count; i++) {
    if (i === index) continue;
    const to = i > index ? i - 1 : i;
    if (to !== i) moved.push({ from: i, to });
    out.push(to);
  }
  return { indexes: out, moved };
}

/** Remap a scene reference (start scene, GOTO target) after removeScene; null if it was the removed one. */
export function remapAfterRemove(ref, removed) {
  if (ref === removed) return null;
  return ref > removed ? ref - 1 : ref;
}

/**
 * The stock pair written for a start scene: stock sceneIndex = index & 15,
 * sp16xSceneIndex only when >= 16 (spec 3.1).
 */
export function startSceneProps(index) {
  assertIndex(index, MAX_SCENES, 'scene index');
  return index >= 16 ? { sceneIndex: index & 15, sp16xSceneIndex: index } : { sceneIndex: index };
}
