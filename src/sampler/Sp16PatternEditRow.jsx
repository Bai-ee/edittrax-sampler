'use client';
// SP-16 preview: the pattern edit strip shown while REC is armed (step programming). Presentation only: Sp16Preview owns the state
// (useSp16PatternEdit) and passes values + handlers. Uses the preview's `.sp16-soft` button look so it sits in the same LCD strip as the BPM edit row.
import React from 'react';
import { MIN_LENGTH, MAX_STEPS } from './sp16-pattern-edit';
import useArmedConfirm from './useArmedConfirm';

const CLEAR_ARM_MS = 2500;

/**
 * @param {object} p
 * @param {boolean} p.hasFocus a set step is selected (hold a step key, or switch a step on)
 * @param {number|null|undefined} p.velocity the selected step's velocity lock (number), or null/undefined = default
 * @param {number} p.length the pattern length in steps (MIN_LENGTH..256; over 64 = a long EMBER pattern)
 * @param {(delta:number)=>void} p.onVelocity
 * @param {()=>void} p.onVelocityDefault
 * @param {(delta:number)=>void} p.onLength
 * @param {()=>void} p.onClear
 * @param {()=>void} p.onDone
 */
export default function Sp16PatternEditRow({
  hasFocus, velocity, length, onVelocity, onVelocityDefault, onLength, onClear, onDone,
}) {
  const [armed, setArmed] = useArmedConfirm(CLEAR_ARM_MS);
  const velText = !hasFocus ? '--' : Number.isFinite(velocity) ? String(velocity) : 'DEF';
  return (
    <div id="sp16-pattern-edit-row" role="group" aria-label="Pattern edit">
      <button id="sp16-pattern-edit-vel-minus" type="button" className="sp16-soft" aria-label="Velocity down" disabled={!hasFocus}
        onClick={() => onVelocity(-1)}>-</button>
      <button id="sp16-pattern-edit-vel-value" type="button" className="sp16-soft" disabled={!hasFocus} onClick={onVelocityDefault}>{`VEL ${velText}`}</button>
      <button id="sp16-pattern-edit-vel-plus" type="button" className="sp16-soft" aria-label="Velocity up" disabled={!hasFocus}
        onClick={() => onVelocity(1)}>+</button>
      <button id="sp16-pattern-edit-len-minus" type="button" className="sp16-soft" aria-label="Pattern length down"
        disabled={length <= MIN_LENGTH} onClick={() => onLength(-1)}>-</button>
      <span id="sp16-pattern-edit-len-value" className="sp16-soft" data-readonly="1">{`LEN ${length}`}</span>
      <button id="sp16-pattern-edit-len-plus" type="button" className="sp16-soft" aria-label="Pattern length up"
        disabled={length >= MAX_STEPS} onClick={() => onLength(1)}>+</button>
      <button
        id="sp16-pattern-edit-clear" type="button" className="sp16-soft" aria-pressed={armed}
        onClick={() => { if (armed) { setArmed(false); onClear(); } else setArmed(true); }}
      >{armed ? 'SURE' : 'CLEAR'}</button>
      <button id="sp16-pattern-edit-done" type="button" className="sp16-soft" onClick={onDone}>DONE</button>
    </div>
  );
}
