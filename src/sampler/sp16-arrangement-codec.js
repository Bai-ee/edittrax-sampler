// SP-16 ArrangementData.Sections research codec.
//
// Observed in native factory/current project files: 999 rows of 8 bytes.
// The row interpretation (scene, pattern, repeats, float32 BPM) is strongly
// supported by native data, but still awaits controlled device-save and
// playback verification. This module does not establish song-mode persistence,
// tempo inheritance, end-of-song behavior, or hardware acceptance.

import {
  applyPatches, deflateZlib, encodeIntField, parseTlv,
} from './sp16-scn-writer.js';
import { inflateZlib } from './compress.js';
import { ARRANGEMENT_ROWS, ARRANGEMENT_ROW_BYTES } from './sp16-format/constants.js';
import { ARRANGEMENT_ROW as ROW, MARKER } from './sp16-format/enums.js';

export const SP16_ARRANGEMENT_CAPACITY = ARRANGEMENT_ROWS;
export const SP16_ARRANGEMENT_ROW_BYTES = ARRANGEMENT_ROW_BYTES;
export const SP16_ARRANGEMENT_BYTES = SP16_ARRANGEMENT_CAPACITY * SP16_ARRANGEMENT_ROW_BYTES;
// These repetitions occur in the populated native specimen. This is a safe
// encoder policy, not a claim that four is the hardware/UI maximum.
export const SP16_OBSERVED_MAX_REPEATS = 4;

function bytesOf(value) {
  if (value instanceof Uint8Array) return value;
  if (value instanceof ArrayBuffer) return new Uint8Array(value);
  throw new TypeError('SP-16 arrangement bytes must be a Uint8Array or ArrayBuffer');
}

function integer(value, min, max, label) {
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new RangeError(`${label} must be an integer from ${min} to ${max}`);
  }
  return value;
}

function validateRow(row, index, maxRepeats) {
  if (!row || typeof row !== 'object' || Array.isArray(row)) {
    throw new TypeError(`arrangement row ${index} must be an object`);
  }
  integer(row.sceneIndex, 0, 15, `row ${index} sceneIndex`);
  integer(row.patternIndex, 0, 15, `row ${index} patternIndex`);
  integer(row.repeats, 1, maxRepeats, `row ${index} repeats`);
  const rounded = Math.fround(row.bpm);
  if (typeof row.bpm !== 'number' || !Number.isFinite(row.bpm) || row.bpm < 0
      || !Number.isFinite(rounded) || (row.bpm > 0 && rounded === 0)) {
    throw new RangeError(`row ${index} bpm must be nonnegative, finite, and representable as float32`);
  }
}

/**
 * Encode active rows into the observed fixed-capacity Sections payload.
 * Each row is {sceneIndex, patternIndex, repeats, bpm}; BPM 0 preserves the
 * native representation tentatively identified as inherited tempo.
 * Unused rows use the native default 0/0/1/0.
 *
 * maxRepeats defaults to the largest observed repeat count (4). A larger
 * explicit limit is available for callers with independently verified device
 * evidence; the uint16 storage width alone does not establish a UI maximum.
 */
export function encodeArrangementSections(rows, { maxRepeats = SP16_OBSERVED_MAX_REPEATS } = {}) {
  if (!Array.isArray(rows)) throw new TypeError('arrangement rows must be an array');
  integer(rows.length, 0, SP16_ARRANGEMENT_CAPACITY, 'arrangement row count');
  integer(maxRepeats, 1, 0xffff, 'maxRepeats');
  const bytes = new Uint8Array(SP16_ARRANGEMENT_BYTES);
  const view = new DataView(bytes.buffer);
  for (let index = 0; index < SP16_ARRANGEMENT_CAPACITY; index += 1) {
    const offset = index * SP16_ARRANGEMENT_ROW_BYTES;
    view.setUint16(offset + ROW.repeats, 1, true);
    if (index >= rows.length) continue;
    const row = rows[index];
    validateRow(row, index, maxRepeats);
    view.setUint8(offset + ROW.scene, row.sceneIndex);
    view.setUint8(offset + ROW.pattern, row.patternIndex);
    view.setUint16(offset + ROW.repeats, row.repeats, true);
    view.setFloat32(offset + ROW.bpm, row.bpm, true);
  }
  return bytes;
}

/**
 * Decode `length` active rows from an uncompressed native Sections payload.
 * Without length, all 999 stored rows are returned, including unused defaults.
 * The reader accepts positive uint16 repeat values beyond the safe encoder's
 * default policy so native inspection does not mistake that policy for a limit.
 */
export function decodeArrangementSections(input, { length = SP16_ARRANGEMENT_CAPACITY } = {}) {
  const bytes = bytesOf(input);
  if (bytes.byteLength !== SP16_ARRANGEMENT_BYTES) {
    throw new RangeError(`SP-16 Sections must contain exactly ${SP16_ARRANGEMENT_BYTES} bytes`);
  }
  integer(length, 0, SP16_ARRANGEMENT_CAPACITY, 'arrangement length');
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return Array.from({ length }, (_, index) => {
    const offset = index * SP16_ARRANGEMENT_ROW_BYTES;
    const row = {
      sceneIndex: view.getUint8(offset + ROW.scene),
      patternIndex: view.getUint8(offset + ROW.pattern),
      repeats: view.getUint16(offset + ROW.repeats, true),
      bpm: view.getFloat32(offset + ROW.bpm, true),
    };
    validateRow(row, index, 0xffff);
    return row;
  });
}

function compressedField(payload) {
  const length = payload.byteLength + 1; // type byte + compressed payload
  if (length > 0xffff) throw new RangeError('SP-16 compressed Sections field exceeds uint16 length');
  const bytes = new Uint8Array(payload.byteLength + 4);
  bytes[0] = 0x02;
  new DataView(bytes.buffer).setUint16(1, length, true);
  bytes[3] = MARKER.BINARY;
  bytes.set(payload, 4);
  return bytes;
}

/**
 * Patch ONLY length and Sections in an existing inflated full ProjectData.
 * Returns new inflated bytes. Requires the native ArrangementData0 structure;
 * it never adds invented containers, changes samples/patterns, or enables song
 * mode. The caller separately owns those settings and their device validation.
 */
export async function patchArrangement(input, { rows, maxRepeats = SP16_OBSERVED_MAX_REPEATS } = {}) {
  const sections = encodeArrangementSections(rows, { maxRepeats });
  const bytes = bytesOf(input);
  const root = parseTlv(bytes);
  const arrangements = root.containers.filter((node) => /^ArrangementData\d+$/.test(node.key));
  if (root.key !== 'ProjectData' || arrangements.length !== 1 || arrangements[0].key !== 'ArrangementData0') {
    throw new Error('SP-16 full project must contain exactly one native ArrangementData0');
  }
  const node = arrangements[0];
  const lengthLeaf = node.leafByKey.get('length');
  const sectionsLeaf = node.leafByKey.get('Sections');
  if (lengthLeaf?.type !== MARKER.INT || sectionsLeaf?.type !== MARKER.BINARY) {
    throw new Error('SP-16 ArrangementData0 requires integer length and compressed Sections fields');
  }
  const zipped = await deflateZlib(sections);
  return applyPatches(bytes, [
    { start: lengthLeaf.fieldStart, end: lengthLeaf.end, bytes: encodeIntField(rows.length) },
    { start: sectionsLeaf.fieldStart, end: sectionsLeaf.end, bytes: compressedField(zipped) },
  ]);
}

/**
 * ADD-TO-SET: append `rows` after the project's existing arrangement rows and touch nothing else.
 * Base length comes from the `length` leaf only. The stored Sections payload is inflated, the new rows are written
 * at bytes [length*8, (length+n)*8), the `length` leaf is bumped and the payload re-deflated. Existing rows (and the
 * unused tail) are never decoded or re-encoded. New rows are normally written with BPM 0 (the unit's own form: inherit
 * the project tempo, so the song follows a BPM change; device-tested). A base row that pins another BPM is not touched.
 * Returns { bytes (new inflated ProjectData), baseLength, length }.
 */
export async function appendArrangementRows(input, rows) {
  if (!Array.isArray(rows) || !rows.length) throw new TypeError('appendArrangementRows needs at least one row');
  const bytes = bytesOf(input);
  const root = parseTlv(bytes);
  const arrangements = root.containers.filter((node) => /^ArrangementData\d+$/.test(node.key));
  if (root.key !== 'ProjectData' || arrangements.length !== 1 || arrangements[0].key !== 'ArrangementData0') {
    throw new Error('SP-16 full project must contain exactly one native ArrangementData0');
  }
  const node = arrangements[0];
  const lengthLeaf = node.leafByKey.get('length');
  const sectionsLeaf = node.leafByKey.get('Sections');
  if (lengthLeaf?.type !== MARKER.INT || sectionsLeaf?.type !== MARKER.BINARY) {
    throw new Error('SP-16 ArrangementData0 requires integer length and compressed Sections fields');
  }
  const baseLength = lengthLeaf.value;
  integer(baseLength, 0, SP16_ARRANGEMENT_CAPACITY, 'arrangement length');
  const length = baseLength + rows.length;
  if (length > SP16_ARRANGEMENT_CAPACITY) throw new RangeError(`arrangement would hold ${length} rows; the SP-16 holds ${SP16_ARRANGEMENT_CAPACITY}`);
  const raw = await inflateZlib(bytes.subarray(sectionsLeaf.valueStart, sectionsLeaf.end));
  if (raw.byteLength !== SP16_ARRANGEMENT_BYTES) throw new RangeError(
    `SP-16 Sections must contain exactly ${SP16_ARRANGEMENT_BYTES} bytes, found ${raw.byteLength}`);
  const view = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
  rows.forEach((row, i) => {
    validateRow(row, baseLength + i, 0xffff);
    const offset = (baseLength + i) * SP16_ARRANGEMENT_ROW_BYTES;
    view.setUint8(offset + ROW.scene, row.sceneIndex);
    view.setUint8(offset + ROW.pattern, row.patternIndex);
    view.setUint16(offset + ROW.repeats, row.repeats, true);
    view.setFloat32(offset + ROW.bpm, row.bpm, true);
  });
  const zipped = await deflateZlib(raw);
  return {
    bytes: applyPatches(bytes, [
      { start: lengthLeaf.fieldStart, end: lengthLeaf.end, bytes: encodeIntField(length) },
      { start: sectionsLeaf.fieldStart, end: sectionsLeaf.end, bytes: compressedField(zipped) },
    ]),
    baseLength,
    length,
  };
}
