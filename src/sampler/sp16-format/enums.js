// SP-16 format codes: value markers, slice slots, arrangement row layout, value ranges. Leaf module.
import { MARKER } from '../ember/prj/valuetree.mjs';

/** ValueTree field type markers (ember `MARKER`): INT 1, TRUE 2, FALSE 3, DOUBLE 4, STRING 5, INT64 6, ARRAY 7, BINARY 8. */
export { MARKER };

/** Byte offsets of one ArrangementData.Sections row (row size is `ARRANGEMENT_ROW_BYTES`). Integers are little-endian. */
export const ARRANGEMENT_ROW = Object.freeze({ scene: 0, pattern: 1, repeats: 2, bpm: 4 });

/** Step record slice slots: w4/w5/w6 hold start, start copy and length (ids 1/2/3), their high parts w19/w20/w21 (ids 0x10/0x11/0x12). */
export const SLICE_SLOT_IDS = Object.freeze([1, 2, 3, 0x10, 0x11, 0x12]);
/** Plain-trigger default words of w4/w5/w6: `0x3f800000 | id`. */
export const SLICE_DEFAULT_WORDS = Object.freeze([0x3f800001, 0x3f800002, 0x3f800003]);
/** High-part slot ids (w19/w20/w21). */
export const SLICE_HIGH_IDS = Object.freeze([0x10, 0x11, 0x12]);
/** Byte offsets inside the 152-byte record. */
export const SLICE_LOW_OFFSETS = Object.freeze({ start: 16, startCopy: 20, length: 24 });
export const SLICE_HIGH_OFFSETS = Object.freeze({ start: 76, startCopy: 80, length: 84 });

/** Pitch lock range in cents (PlaybackData.pitchCent and the step pitch lock). */
export const PITCH_CENTS_MAX = 2400;
export const PITCH_CENTS_MIN = -PITCH_CENTS_MAX;

/** Tempo the unit accepts for a project or scene (0 = follow the project). */
export const BPM_MIN = 40;
export const BPM_MAX = 300;
