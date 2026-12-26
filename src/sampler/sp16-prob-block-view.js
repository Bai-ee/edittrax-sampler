// SP-16 preview probability and block helpers: 64-step blocks of a long pattern and the step probability / condition steps.
// Pure functions; the screen state lives in Sp16Preview.
import { pageKeys, clamp } from './sp16-preview-ui.js';
import { BLOCK_STEPS } from './sp16-lcd-consts.js';
import { PROB_TABLE, VALUE_MAX } from './ember/pattern/step-word.mjs';

export { BLOCK_STEPS };
export const MAX_BLOCKS = 4; // 256 steps

/** Number of 64-step blocks a pattern of `length` steps spans: 1..4. */
export const blockCount = (length) => clamp(Math.ceil((Number.isFinite(length) && length > 0 ? length : 16) / BLOCK_STEPS), 1, MAX_BLOCKS);

/** Steps of the pattern inside block `block` (0..3): 1..64, the part of `length` past the block start (64 for a full block, 0 beyond the pattern). */
export const blockLengthOf = (length, block) => clamp(length - block * BLOCK_STEPS, 0, BLOCK_STEPS);

/** The 16 step keys of a bar page inside a block: like pageKeys, with `step` as the absolute step of the pattern. */
export function blockKeys(page, length, block) {
  const local = pageKeys(page, Math.max(1, blockLengthOf(length, block)));
  return local.map((k) => ({ ...k, inRange: blockLengthOf(length, block) > 0 && k.inRange, step: block * BLOCK_STEPS + k.step }));
}

/** "65-128" for block 1 (steps shown to the user, one-based). */
export const blockRangeText = (block) => `${block * BLOCK_STEPS + 1}-${(block + 1) * BLOCK_STEPS}`;

/** Stock label of a probability value: OFF (none), ALWAYS (45, "--" on the unit), else the table label (10%, 1ST, NOT 1ST, 2:3). */
export function probText(value) {
  if (!Number.isInteger(value) || value <= 0 || value > VALUE_MAX) return 'OFF';
  return value === VALUE_MAX ? 'ALWAYS' : PROB_TABLE[value].label;
}

/** The value `delta` places along the 0..45 table from `value` (wraps around). */
export const stepProb = (value, delta) => {
  const cur = Number.isInteger(value) && value > 0 && value <= VALUE_MAX ? value : 0;
  const n = VALUE_MAX + 1;
  return (((cur + delta) % n) + n) % n;
};
