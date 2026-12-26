'use client';
// SP-16 preview: the probability and block row, shown with REC armed above the pattern edit row: step PROB (probability / condition)
// and the 64-step BLOCK pager of a long pattern with its EMBER tag. Presentation only: Sp16Preview owns the state.
// Uses the preview's `.sp16-soft` button look.
import React from 'react';
import { probText, blockRangeText } from './sp16-prob-block-view';

const ROW_BASE = { position: 'absolute', display: 'flex', alignItems: 'stretch', justifyContent: 'flex-end', gap: 4 };

/**
 * @param {object} p
 * @param {boolean} p.phone phone layout (the row sits above the pattern edit row, 18px high)
 * @param {boolean} p.hasFocus a set step is selected
 * @param {number|undefined} p.prob the selected step's probability / condition value (1..45), undefined = none
 * @param {(delta:number)=>void} p.onProb
 * @param {()=>void} p.onProbOff
 * @param {number} p.block the shown 64-step block (0..3)
 * @param {number} p.blocks blocks the pager can reach (1 = a pattern of 64 steps or fewer: no pager)
 * @param {boolean} p.long the pattern is over 64 steps (EMBER)
 * @param {(delta:number)=>void} p.onBlock
 */
export default function Sp16ProbBlockRow({
  phone, hasFocus, prob, onProb, onProbOff, block, blocks, long, onBlock,
}) {
  const style = phone ? { ...ROW_BASE, left: 6, right: 6, bottom: 62, height: 18 } : { ...ROW_BASE, left: 84, right: 6, top: 231, height: 13 };
  return (
    <div id="sp16-prob-block-row" role="group" aria-label="Step probability and pattern block" style={style}>
      {long && <span id="sp16-prob-block-ember-tag" className="sp16-soft" data-readonly="1">EMBER</span>}
      <button id="sp16-block-pager-minus" type="button" className="sp16-soft" aria-label="Previous 64-step block" disabled={block <= 0} onClick={() => onBlock(-1)}>-</button>
      <span id="sp16-block-pager-value" className="sp16-soft" data-readonly="1">{`BLK ${block + 1}/${blocks} ${blockRangeText(block)}`}</span>
      <button id="sp16-block-pager-plus" type="button" className="sp16-soft" aria-label="Next 64-step block" disabled={block >= blocks - 1} onClick={() => onBlock(1)}>+</button>
      <button id="sp16-step-prob-minus" type="button" className="sp16-soft" aria-label="Probability down" disabled={!hasFocus} onClick={() => onProb(-1)}>-</button>
      <button id="sp16-step-prob-value" type="button" className="sp16-soft" aria-label="Probability off" disabled={!hasFocus} onClick={onProbOff}>{`PROB ${hasFocus ? probText(prob) : '--'}`}</button>
      <button id="sp16-step-prob-plus" type="button" className="sp16-soft" aria-label="Probability up" disabled={!hasFocus} onClick={() => onProb(1)}>+</button>
    </div>
  );
}
