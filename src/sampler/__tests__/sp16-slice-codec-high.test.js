// Device-saved slice steps past 32 s: the start / length frame position is split into a low part (w4/w5/w6) and a
// high part (w19/w20/w21, ids 0x10/0x11/0x12) counting SP16_SLICE_HIGH_UNIT frames. Synthetic records only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { decodeSliceTrigger, encodeSliceTrigger, SP16_SLICE_HIGH_UNIT } from '../sp16-slice-codec.js';
import { decodePatternEvents, SP16_PATTERN_BYTES } from '../sp16-pattern-codec.js';
import { emptyStepWords, stepToBytes, packParam, STEP_BYTES } from '../ember/pattern/step-word.mjs';
import { voiceParams, createSequencer } from '../sp16-preview-player.js';

/** A set step record with a slice window as the unit saves it: low parts in ids 1/2/3, high parts in ids 0x10/0x11/0x12. */
function deviceSliceWords(track, step, { lowStart, lowLength, highStart = 0, highLoopStart = highStart, highLength = 0 }) {
  const w = emptyStepWords();
  w[0] = track; w[1] = step;
  w[4] = ((lowStart << 8) | 1) | 0;
  w[5] = ((lowStart << 8) | 2) | 0;
  w[6] = ((lowLength << 8) | 3) | 0;
  if (highStart) w[19] = packParam(0x10, highStart);
  if (highLoopStart) w[20] = packParam(0x11, highLoopStart);
  if (highLength) w[21] = packParam(0x12, highLength);
  return w;
}
const recordOf = (words) => stepToBytes(words, new Uint8Array(STEP_BYTES));

test('high unit is 32 s at 44.1 kHz', () => {
  assert.equal(SP16_SLICE_HIGH_UNIT, 32 * 44100);
});

test('decodeSliceTrigger adds the high part of start / loop start / length', () => {
  const rec = recordOf(deviceSliceWords(12, 0, { lowStart: 940000, lowLength: 27000, highStart: 1 }));
  assert.deepEqual(decodeSliceTrigger(rec), { startFrame: 940000 + SP16_SLICE_HIGH_UNIT, lengthFrames: 27000 });
  const long = recordOf(deviceSliceWords(2, 0, { lowStart: 100, lowLength: 5000, highStart: 2, highLength: 1 }));
  assert.deepEqual(decodeSliceTrigger(long), { startFrame: 100 + 2 * SP16_SLICE_HIGH_UNIT, lengthFrames: 5000 + SP16_SLICE_HIGH_UNIT });
});

test('records without a high part decode exactly as before (our own encoder, 24-bit low payload)', () => {
  const lowOnly = recordOf(deviceSliceWords(0, 0, { lowStart: 713000, lowLength: 34000 }));
  assert.deepEqual(decodeSliceTrigger(lowOnly), { startFrame: 713000, lengthFrames: 34000 });
  const plain = recordOf(emptyStepWords());
  const big = encodeSliceTrigger(plain, { startFrame: 2350000, lengthFrames: 336000 }, { sliceMode: 'experimental' }); // > 2^21: uses the 24-bit payload
  assert.deepEqual(decodeSliceTrigger(big), { startFrame: 2350000, lengthFrames: 336000 });
  assert.equal(decodeSliceTrigger(plain), null);
});

test('a start whose two copies disagree, or a foreign word in a high slot, is unrecognized', () => {
  assert.equal(decodeSliceTrigger(recordOf(deviceSliceWords(1, 0, { lowStart: 5000, lowLength: 100, highStart: 1, highLoopStart: 0 }))), undefined);
  const w = deviceSliceWords(1, 0, { lowStart: 5000, lowLength: 100, highStart: 1 });
  w[19] = packParam(0x09, 1);
  assert.equal(decodeSliceTrigger(recordOf(w)), undefined);
});

test('pattern decode -> sequencer -> voiceParams plays the slice at its full frame position', () => {
  const steps = new Uint8Array(SP16_PATTERN_BYTES);
  for (let i = 0; i < 16 * 64; i += 1) stepToBytes(emptyStepWords(), steps, i * STEP_BYTES);
  const at = (track, step) => (track * 64 + step) * STEP_BYTES;
  stepToBytes(deviceSliceWords(4, 0, { lowStart: 600000, lowLength: 44100, highStart: 1 }), steps, at(4, 0));
  stepToBytes(deviceSliceWords(4, 8, { lowStart: 644100, lowLength: 44100, highStart: 1 }), steps, at(4, 8));
  const events = decodePatternEvents(steps);
  assert.deepEqual(events.map((e) => [e.trackIndex, e.stepIndex, e.slice.startFrame]), [[4, 0, 2011200], [4, 8, 2055300]]);

  const pad = { sample: { relPath: 'fake/stem.wav' }, lengthSample: 2400000, volume: 100, pan: 0, stretchMode: 'Off' };
  const pattern = { index: 0, length: 16, realLength: 16, events: events.map((e) => ({ trackIndex: e.trackIndex, stepIndex: e.stepIndex, slice: e.slice })), extEvents: [] };
  const seq = createSequencer({ scenes: [{ slot: 0, bpm: 120, tracks: Array.from({ length: 16 }, () => pad), patterns: [pattern] }] });
  seq.start({ sceneSlot: 0, patternIndex: 0 });
  const first = seq.next().events[0];
  const p = voiceParams(pad, first, 44100, 2400000 / 44100);
  assert.equal(Math.round(p.offset * 44100), 600000 + SP16_SLICE_HIGH_UNIT);
  assert.equal(Math.round(p.duration * 44100), 44100);
});
