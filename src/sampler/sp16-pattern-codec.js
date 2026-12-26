// Template-preserving coordinate codec for native SP-16 PatternData.Steps.
//
// Observed: 16 tracks x 64 steps x 152-byte records, track-major. Active
// records begin with their two int32 coordinates; the empty pair is -127/-126.
// No interpretation of the remaining bytes is attempted. In particular an
// active record is NOT established to be a FULL trigger, and its velocity,
// gate, timing and automation may be inherited from the supplied template.
// Production song export must obtain a controlled, verified event/blank record
// fixture first. This module alone does not establish playable song semantics.

import {
  applyPatches, deflateZlib, encodeIntField, parseTlv,
} from './sp16-scn-writer.js';
import { decodeSliceTrigger, encodeSliceTrigger } from './sp16-slice-codec.js';
import { EMPTY_STEP, EMPTY_TRACK, PADS_PER_SCENE, STEPS_PER_PATTERN, STEP_RECORD_BYTES } from './sp16-format/constants.js';
import { MARKER } from './sp16-format/enums.js';

export const SP16_PATTERN_TRACKS = PADS_PER_SCENE;
export const SP16_PATTERN_STEPS = STEPS_PER_PATTERN;
export const SP16_PATTERN_RECORD_BYTES = STEP_RECORD_BYTES;
export const SP16_PATTERN_BYTES = SP16_PATTERN_TRACKS * SP16_PATTERN_STEPS * SP16_PATTERN_RECORD_BYTES;
export const SP16_PATTERN_EMPTY_TRACK = EMPTY_TRACK;
export const SP16_PATTERN_EMPTY_STEP = EMPTY_STEP;

function bytesOf(input, expected, label) {
  let bytes;
  if (input instanceof Uint8Array) bytes = input;
  else if (input instanceof ArrayBuffer) bytes = new Uint8Array(input);
  else throw new TypeError(`${label} must be a Uint8Array or ArrayBuffer`);
  if (expected !== undefined && bytes.byteLength !== expected) {
    throw new RangeError(`${label} must contain exactly ${expected} bytes`);
  }
  return bytes;
}

function integer(value, min, max, label) {
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new RangeError(`${label} must be an integer from ${min} to ${max}`);
  }
}

function coordinates(event, label) {
  if (!event || typeof event !== 'object' || Array.isArray(event)) throw new TypeError(`${label} must be an object`);
  integer(event.trackIndex, 0, SP16_PATTERN_TRACKS - 1, `${label} trackIndex`);
  integer(event.stepIndex, 0, SP16_PATTERN_STEPS - 1, `${label} stepIndex`);
}

function position(trackIndex, stepIndex) {
  return (trackIndex * SP16_PATTERN_STEPS + stepIndex) * SP16_PATTERN_RECORD_BYTES;
}

function recordPair(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return { trackIndex: view.getInt32(0, true), stepIndex: view.getInt32(4, true) };
}

/** Return active coordinate records; unknown trigger/parameter bytes stay opaque. */
export function decodePatternCoordinates(input) {
  const bytes = bytesOf(input, SP16_PATTERN_BYTES, 'SP-16 decoded Steps');
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const events = [];
  for (let trackIndex = 0; trackIndex < SP16_PATTERN_TRACKS; trackIndex += 1) {
    for (let stepIndex = 0; stepIndex < SP16_PATTERN_STEPS; stepIndex += 1) {
      const offset = position(trackIndex, stepIndex);
      const track = view.getInt32(offset, true);
      const step = view.getInt32(offset + 4, true);
      if (track === SP16_PATTERN_EMPTY_TRACK && step === SP16_PATTERN_EMPTY_STEP) continue;
      if (track !== trackIndex || step !== stepIndex) {
        throw new Error(`SP-16 record at track ${trackIndex}, step ${stepIndex} has unrecognized coordinates ${track}/${step}`);
      }
      events.push({ trackIndex, stepIndex });
    }
  }
  return events;
}

/**
 * Copy one native active and one native empty record. Optional coordinates
 * choose the active record; otherwise the first active record is selected.
 * Extraction is byte evidence, not confirmation that either record is free of
 * automation or that its event type is appropriate for a song exporter.
 */
export function extractPatternRecordTemplates(input, { trackIndex, stepIndex } = {}) {
  const bytes = bytesOf(input, SP16_PATTERN_BYTES, 'SP-16 decoded Steps');
  const events = decodePatternCoordinates(bytes);
  const explicit = trackIndex !== undefined || stepIndex !== undefined;
  if (explicit) coordinates({ trackIndex, stepIndex }, 'selected template');
  const active = explicit ? events.find((event) => event.trackIndex === trackIndex && event.stepIndex === stepIndex) : events[0];
  if (!active) throw new Error('SP-16 template requires an existing active coordinate record');
  const occupied = new Set(events.map((event) => position(event.trackIndex, event.stepIndex)));
  let emptyOffset = -1;
  for (let offset = 0; offset < bytes.length; offset += SP16_PATTERN_RECORD_BYTES) {
    if (!occupied.has(offset)) { emptyOffset = offset; break; }
  }
  if (emptyOffset < 0) throw new Error('SP-16 template requires an existing empty coordinate record');
  const activeOffset = position(active.trackIndex, active.stepIndex);
  // Construct new Uint8Arrays: Buffer.slice() would otherwise retain a mutable
  // view into a Node fixture instead of returning owned template bytes.
  return {
    activeRecord: new Uint8Array(bytes.subarray(activeOffset, activeOffset + SP16_PATTERN_RECORD_BYTES)),
    emptyRecord: new Uint8Array(bytes.subarray(emptyOffset, emptyOffset + SP16_PATTERN_RECORD_BYTES)),
  };
}

/**
 * Fill every storage slot with an owned copy of emptyRecord, then copy
 * activeRecord into requested events, changing ONLY its first two coordinates.
 * Callers must establish the templates' event/parameter semantics separately.
 */
export function encodePatternCoordinates(events, { activeRecord, emptyRecord } = {}) {
  if (!Array.isArray(events)) throw new TypeError('SP-16 coordinate events must be an array');
  if (events.length > SP16_PATTERN_TRACKS * SP16_PATTERN_STEPS) throw new RangeError('SP-16 pattern has at most 1024 coordinate slots');
  const active = bytesOf(activeRecord, SP16_PATTERN_RECORD_BYTES, 'activeRecord');
  const empty = bytesOf(emptyRecord, SP16_PATTERN_RECORD_BYTES, 'emptyRecord');
  coordinates(recordPair(active), 'activeRecord');
  const blank = recordPair(empty);
  if (blank.trackIndex !== SP16_PATTERN_EMPTY_TRACK || blank.stepIndex !== SP16_PATTERN_EMPTY_STEP) {
    throw new Error('emptyRecord must retain the native -127/-126 coordinate pair');
  }
  const offsets = new Set();
  for (let index = 0; index < events.length; index += 1) {
    coordinates(events[index], `event ${index}`);
    const offset = position(events[index].trackIndex, events[index].stepIndex);
    if (offsets.has(offset)) throw new Error(`duplicate SP-16 coordinate at event ${index}`);
    offsets.add(offset);
  }
  const bytes = new Uint8Array(SP16_PATTERN_BYTES);
  for (let offset = 0; offset < bytes.length; offset += SP16_PATTERN_RECORD_BYTES) bytes.set(empty, offset);
  const view = new DataView(bytes.buffer);
  for (const event of events) {
    const offset = position(event.trackIndex, event.stepIndex);
    bytes.set(active, offset);
    view.setInt32(offset, event.trackIndex, true);
    view.setInt32(offset + 4, event.stepIndex, true);
  }
  return bytes;
}

/**
 * Multi-event pattern writer (many triggers per track and pattern). Events are
 * {trackIndex, stepIndex} plain triggers, or additionally {startFrame,
 * lengthFrames} slice triggers (needs sliceMode: 'experimental'; see
 * sp16-slice-codec.js). Unused events stay the native empty record.
 */
export function encodePatternEvents(events, template, { sliceMode } = {}) {
  if (!Array.isArray(events)) throw new TypeError('SP-16 pattern events must be an array');
  const bytes = encodePatternCoordinates(events, template);
  events.forEach((event) => {
    const sliced = event.startFrame !== undefined || event.lengthFrames !== undefined;
    if (!sliced) return;
    const offset = position(event.trackIndex, event.stepIndex);
    const record = encodeSliceTrigger(bytes.subarray(offset, offset + SP16_PATTERN_RECORD_BYTES), event, { sliceMode });
    bytes.set(record, offset);
  });
  return bytes;
}

/** Decode events with their slice window (null for plain triggers). */
export function decodePatternEvents(input) {
  const bytes = bytesOf(input, SP16_PATTERN_BYTES, 'SP-16 decoded Steps');
  return decodePatternCoordinates(bytes).map((event) => {
    const offset = position(event.trackIndex, event.stepIndex);
    return { ...event, slice: decodeSliceTrigger(bytes.subarray(offset, offset + SP16_PATTERN_RECORD_BYTES)) };
  });
}

function compressedField(payload) {
  const length = payload.byteLength + 1;
  if (length > 0xffff) throw new RangeError('SP-16 compressed Steps field exceeds uint16 length');
  const bytes = new Uint8Array(payload.byteLength + 4);
  bytes[0] = 0x02;
  new DataView(bytes.buffer).setUint16(1, length, true);
  bytes[3] = MARKER.BINARY;
  bytes.set(payload, 4);
  return bytes;
}

function falseFlagsField(bytes, leaf, label) {
  if (leaf.type !== MARKER.ARRAY) throw new Error(`${label} must be a native inline boolean list`);
  const payload = bytes.subarray(leaf.valueStart, leaf.end);
  if (payload.length !== 50 || payload[0] !== 1 || payload[1] !== SP16_PATTERN_TRACKS) {
    throw new Error(`${label} must contain exactly 16 native boolean entries`);
  }
  const encoded = new Uint8Array(53);
  encoded.set([0x01, 51, MARKER.ARRAY, 0x01, SP16_PATTERN_TRACKS]);
  for (let index = 0; index < SP16_PATTERN_TRACKS; index += 1) {
    const offset = 2 + index * 3;
    if (payload[offset] !== 1 || payload[offset + 1] !== 1 || ![0x02, 0x03].includes(payload[offset + 2])) {
      throw new Error(`${label} has an unrecognized boolean entry`);
    }
    encoded.set([0x01, 0x01, 0x03], 5 + index * 3);
  }
  return encoded;
}

/**
 * Patch one EXISTING PatternData in an inflated native ProjectData blob.
 * A scene export also uses ProjectData, containing its original SceneDataN.
 * Scene/pattern indices match exact stored suffixes: no implicit re-slotting.
 * This never adds containers, writes guessed FULL flags, or enables song mode.
 */
export async function patchExistingPattern(input, {
  sceneIndex, patternIndex, lengthSteps, events, template,
} = {}) {
  integer(sceneIndex, 0, 15, 'sceneIndex');
  integer(patternIndex, 0, 15, 'patternIndex');
  integer(lengthSteps, 4, 64, 'lengthSteps');
  const steps = encodePatternCoordinates(events, template);
  if (events.some((event) => event.stepIndex >= lengthSteps)) throw new Error('SP-16 event must be inside the pattern length');
  const bytes = bytesOf(input, undefined, 'inflated SP-16 project');
  const root = parseTlv(bytes);
  if (root.key !== 'ProjectData') throw new Error('SP-16 pattern patch requires native ProjectData');
  const scenes = root.containers.filter((node) => node.key === `SceneData${sceneIndex}`);
  if (scenes.length !== 1) throw new Error(`expected exactly one existing SceneData${sceneIndex}`);
  const patterns = scenes[0].containers.filter((node) => node.key === `PatternData${patternIndex}`);
  if (patterns.length !== 1) throw new Error(`expected exactly one existing PatternData${patternIndex}`);
  const pattern = patterns[0];
  const stepsLeaf = pattern.leafByKey.get('Steps');
  const lengthLeaf = pattern.leafByKey.get('Length');
  if (stepsLeaf?.type !== MARKER.BINARY || lengthLeaf?.type !== MARKER.INT) {
    throw new Error('SP-16 existing pattern requires compressed Steps and integer Length fields');
  }
  const patches = [];
  for (const key of ['TrackMutes', 'TrackSolos']) {
    const leaf = pattern.leafByKey.get(key);
    if (leaf) patches.push({ start: leaf.fieldStart, end: leaf.end, bytes: falseFlagsField(bytes, leaf, key) });
  }
  const zipped = await deflateZlib(steps);
  patches.push(
    { start: stepsLeaf.fieldStart, end: stepsLeaf.end, bytes: compressedField(zipped) },
    { start: lengthLeaf.fieldStart, end: lengthLeaf.end, bytes: encodeIntField(lengthSteps) },
  );
  return applyPatches(bytes, patches);
}
