// Loop Studio: the legacy (112-byte step record) pattern layout the reader still understands, coordinates only.
// Older firmware projects (the factory demos) use it; unproven against a device specimen.

import { LEGACY_STEP_RECORD_BYTES, STEPS_PER_PATTERN } from './sp16-format/constants.js';
import { SP16_PATTERN_TRACKS } from './sp16-pattern-codec.js';

const LEGACY_RECORD_BYTES = LEGACY_STEP_RECORD_BYTES;
export const LEGACY_STEPS_BYTES = SP16_PATTERN_TRACKS * STEPS_PER_PATTERN * LEGACY_RECORD_BYTES;

export function decodeLegacyCoordinates(raw) {
  const view = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
  const events = [];
  for (let slot = 0; slot < SP16_PATTERN_TRACKS * STEPS_PER_PATTERN; slot += 1) {
    const track = view.getInt32(slot * LEGACY_RECORD_BYTES, true);
    const step = view.getInt32(slot * LEGACY_RECORD_BYTES + 4, true);
    // An empty legacy record may be zero-filled, which reads as (track 0, step 0): slot 0 is only a hit when the record
    // carries any non-zero byte past the coordinate pair. Still unproven against a device specimen -> `legacy` patterns.
    if (track === Math.floor(slot / STEPS_PER_PATTERN) && step === slot % STEPS_PER_PATTERN) {
      const body = raw.subarray(slot * LEGACY_RECORD_BYTES + 8, (slot + 1) * LEGACY_RECORD_BYTES);
      if (slot !== 0 || body.some((b) => b !== 0)) events.push({ trackIndex: track, stepIndex: step });
    }
  }
  return events;
}
