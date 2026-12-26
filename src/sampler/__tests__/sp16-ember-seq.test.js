import test from 'node:test';
import assert from 'node:assert/strict';
import {
  splitLength, joinLength, lengthSummary, barBoxes, lengthFromStepKey, lengthFromBarKey, trackLoopFromKeys, trackLengthText, modeText, nextLenMode, createRangeLatch,
  LEN_OFF, LEN_PATTERN, LEN_TRACK,
} from '../sp16-ember-seq.js';
import { sequenceDock } from '../sp16-ember-seq-dock.js';

test('length splits into bars and a last bar and joins back', () => {
  assert.deepEqual(splitLength(16), { bars: 1, lastBar: 16 });
  assert.deepEqual(splitLength(140), { bars: 9, lastBar: 12 });
  assert.equal(joinLength(9, 12), 140);
  assert.equal(joinLength(12, 12), 188);
  for (const n of [4, 17, 64, 100, 256]) { const { bars, lastBar } = splitLength(n); assert.equal(joinLength(bars, lastBar), n); }
});

test('join clamps to 16 bars, 16 steps and the shortest length', () => {
  assert.equal(joinLength(99, 99), 256);
  assert.equal(joinLength(1, 1), 4);
  assert.equal(joinLength(0, 0), 4);
  assert.equal(joinLength(NaN, NaN), 4);
});

test('summary line reads like the unit', () => {
  assert.equal(lengthSummary(140), '9 BARS, LAST BAR 12 STEPS');
  assert.equal(lengthSummary(16), '1 BAR, LAST BAR 16 STEPS');
  assert.equal(lengthSummary(17), '2 BARS, LAST BAR 1 STEP');
});

test('bar boxes: full, part and unused', () => {
  const b = barBoxes(40);
  assert.equal(b.length, 16);
  assert.deepEqual(b.slice(0, 3).map((x) => x.fill), [1, 1, 0.5]);
  assert.ok(b.slice(3).every((x) => x.fill === 0));
});

test('step key and bar key lengths', () => {
  assert.equal(lengthFromStepKey(11), 12);
  assert.equal(lengthFromStepKey(0), 4);
  assert.equal(lengthFromStepKey(99), 100);
  assert.equal(lengthFromBarKey(1, 0), 32);
  assert.equal(lengthFromBarKey(3, 1), 128);
});

test('track loop: one key = steps 1..n, two keys = a range either way round', () => {
  assert.deepEqual(trackLoopFromKeys(0, 11), { start: 0, length: 12 });
  assert.deepEqual(trackLoopFromKeys(3, 7), { start: 3, length: 5 });
  assert.deepEqual(trackLoopFromKeys(7, 3), { start: 3, length: 5 });
});

test('top line text', () => {
  const timing = { length: 12, start: 0, rate: 4 };
  assert.match(trackLengthText(0, timing, 16), /^TRACK 1 LENGTH 1-12 \(12\) /);
  assert.equal(trackLengthText(2, { length: 0, start: 4, rate: 4 }, 16).startsWith('TRACK 3 LENGTH 5-20 (16)'), true);
  assert.equal(modeText(LEN_OFF, { patLength: 16, track: 0, timing }), '');
  assert.equal(modeText(LEN_PATTERN, { patLength: 128, track: 0, timing }), 'LENGTH 8 BARS');
  assert.ok(modeText(LEN_TRACK, { patLength: 16, track: 0, timing }).startsWith('TRACK 1 LENGTH'));
});

test('SHIFT + PATTERN cycles off, LENGTH, TRACK LENGTH, off', () => {
  assert.deepEqual([0, 1, 2].map(nextLenMode), [1, 2, 0]);
});

test('SEQUENCE dock: only PROBABILITY is live without SHIFT, and only on a held step', () => {
  const none = sequenceDock({});
  assert.deepEqual(none.map((c) => c.label), ['OFFSET', 'RETRIGGER CNT', 'RETRIGGER SPD', 'SHIFT', 'SHIFT AREA', 'PROBABILITY']);
  assert.ok(none.every((c) => c.turn === null));
  const prob = sequenceDock({ hasStep: true, prob: 20, ops: { prob: () => {} } });
  assert.deepEqual(prob.filter((c) => c.turn).map((c) => c.id), ['probability']);
  assert.equal(prob[5].lockable, true);
});

test('SEQUENCE dock with SHIFT: knobs 4-6 are RESET, RATE, LENGTH', () => {
  const calls = [];
  const cells = sequenceDock({
    shift: true, timing: { length: 0, start: 0, rate: 4 }, reset: 1, ops: { reset: (d) => calls.push(['reset', d]), rate: (d) => calls.push(['rate', d]), length: (d) => calls.push(['length', d]) },
  });
  assert.deepEqual(cells.slice(3).map((c) => c.label), ['RESET', 'RATE', 'LENGTH']);
  assert.equal(cells[3].text, 'PTN');
  assert.equal(cells[5].text, 'PTN');
  cells[3].turn(1); cells[4].turn(-1); cells[5].turn(1);
  assert.deepEqual(calls, [['reset', 1], ['rate', -1], ['length', 1]]);
});

test('TRACK LENGTH latch: one key commits on release as a single key', () => {
  const l = createRangeLatch();
  l.down(5);
  assert.deepEqual(l.up(5), { from: 5, to: 5 });
  assert.equal(l.up(5), null); // a pointerleave after pointerup does nothing
});

test('TRACK LENGTH latch: two held keys make a range, committed when the last is released', () => {
  const l = createRangeLatch();
  l.down(3); l.down(9);
  assert.equal(l.up(3), null); // first finger lifts first: the click-before-release trap
  assert.deepEqual(l.up(9), { from: 3, to: 9 });
  l.down(7); // the latch is clean for the next press
  assert.deepEqual(l.up(7), { from: 7, to: 7 });
});

test('TRACK LENGTH latch: a second press on the same key is not a range; a third key is ignored', () => {
  const l = createRangeLatch();
  l.down(2); l.down(2); l.down(6); l.down(11);
  l.up(2); l.up(6);
  assert.deepEqual(l.up(11), { from: 2, to: 6 });
});
