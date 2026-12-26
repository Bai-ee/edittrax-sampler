// SP-16 preview, EMBER view: the SEQUENCE dock. Knobs 1-6 are OFFSET, RETRIGGER CNT, RETRIGGER SPD, SHIFT, SHIFT AREA and PROBABILITY;
// while SHIFT is on, knobs 4-6 become RESET, RATE and LENGTH. Only PROBABILITY, RESET, RATE and LENGTH are built: they end in the `ops` handed in
// (the preview's own edit functions). The other cells are drawn dim in place. This module never writes project data.
import { probText } from './sp16-prob-block-view.js';
import { RESET_TEXT, rateText, lengthText } from './sp16-bank-follow-timing-view.js';

const DASH = '--';
const cell = (id, label, short, text, turn = null, lockable = false) => ({
  id, label, short, text, ratio: null, lockable, turn,
});

/**
 * @param {object} o
 * @param {boolean} o.shift SHIFT is on
 * @param {boolean} o.hasStep a step with a trigger is held (the unit's probability is per step)
 * @param {number|undefined} o.prob that step's probability value
 * @param {{length:number,start:number,rate:number}} o.timing the selected track's timing
 * @param {number} o.reset the pattern's reset mode 0..6
 * @param {{prob?:(d:number)=>void, reset?:(d:number)=>void, rate?:(d:number)=>void, length?:(d:number)=>void}} o.ops
 */
export function sequenceDock({
  shift = false, hasStep = false, prob, timing = { length: 0, start: 0, rate: 0 }, reset = 0, ops = {},
} = {}) {
  const first = [
    cell('offset', 'OFFSET', 'OFFSET', DASH),
    cell('retrigger-cnt', 'RETRIGGER CNT', 'RTRG CNT', DASH),
    cell('retrigger-spd', 'RETRIGGER SPD', 'RTRG SPD', DASH),
  ];
  if (shift) {
    return [
      ...first,
      cell('reset', 'RESET', 'RESET', RESET_TEXT[reset] ?? DASH, ops.reset || null),
      cell('rate', 'RATE', 'RATE', rateText(timing.rate), ops.rate || null),
      cell('length', 'LENGTH', 'LENGTH', lengthText(timing.length), ops.length || null),
    ];
  }
  return [
    ...first,
    cell('shift', 'SHIFT', 'SHIFT', DASH),
    cell('shift-area', 'SHIFT AREA', 'SH AREA', DASH),
    cell('probability', 'PROBABILITY', 'PROB', hasStep ? probText(prob) : DASH, hasStep && ops.prob ? ops.prob : null, true),
  ];
}
