'use client';
// SP-16 preview: the arrangement edit strip, shown under the ARRANGER list while its EDIT switch is on. The selected row's SCENE,
// PATTERN, REPEAT and BPM (row tempo, -- keeps the tempo) step with - / +; INSERT adds a row after it, DELETE removes it, UP / DOWN move it; ARR sets
// the project's arrangement
// flag (bPlayArrangement). Presentation only: Sp16Preview owns the state (useSp16PatternEdit holds the edit list).
// Uses the preview's `.sp16-soft` button look.
import React, { useEffect } from 'react';
import { ARRANGEMENT_MAX_REPEATS, ARRANGEMENT_MAX_ROWS } from './sp16-arrangement-edit';
import { two } from './sp16-lcd-consts';
import useArmedConfirm from './useArmedConfirm';

const DELETE_ARM_MS = 2500;
const LINE = { display: 'flex', alignItems: 'center', gap: 4, flexWrap: 'wrap' };


/**
 * @param {object} p
 * @param {{scene:number, pattern:number, repeats:number}|null} p.row the selected row (zero-based as stored, bpm 0 = keep the tempo), null = none selected
 * @param {number} p.rowNo its one-based number
 * @param {number} p.rowCount rows in the arrangement
 * @param {boolean} p.arrOn the project's arrangement flag
 * @param {(field:'scene'|'pattern'|'repeats'|'bpm', delta:number)=>void} p.onStep
 * @param {()=>void} p.onInsert
 * @param {()=>void} p.onDelete
 * @param {(delta:number)=>void} p.onMove
 * @param {()=>void} p.onArr
 */
export default function Sp16ArrangementEditRow({
  row, rowNo, rowCount, arrOn, onStep, onInsert, onDelete, onMove, onArr,
}) {
  const [armed, setArmed] = useArmedConfirm(DELETE_ARM_MS);
  useEffect(() => { setArmed(false); }, [rowNo]);
  const has = !!row;
  return (
    <div id="sp16-arr-edit-row" role="group" aria-label="Arrangement edit"
      style={{ flex: 'none', display: 'flex', flexDirection: 'column', gap: 4, paddingTop: 4 }}>
      <div id="sp16-arr-edit-fields-row" style={LINE}>
        <span id="sp16-arr-edit-row-no" className="sp16-soft" data-readonly="1">{has ? `ROW ${two(rowNo)}` : 'ROW --'}</span>
        <button id="sp16-arr-edit-scene-minus" type="button" className="sp16-soft" aria-label="Scene down" disabled={!has}
          onClick={() => onStep('scene', -1)}>-</button>
        <span id="sp16-arr-edit-scene-value" className="sp16-soft" data-readonly="1">{has ? `SC ${two(row.scene + 1)}` : 'SC --'}</span>
        <button id="sp16-arr-edit-scene-plus" type="button" className="sp16-soft" aria-label="Scene up" disabled={!has}
          onClick={() => onStep('scene', 1)}>+</button>
        <button id="sp16-arr-edit-pattern-minus" type="button" className="sp16-soft" aria-label="Pattern down" disabled={!has}
          onClick={() => onStep('pattern', -1)}>-</button>
        <span id="sp16-arr-edit-pattern-value" className="sp16-soft" data-readonly="1">{has ? `PT ${two(row.pattern + 1)}` : 'PT --'}</span>
        <button id="sp16-arr-edit-pattern-plus" type="button" className="sp16-soft" aria-label="Pattern up" disabled={!has}
          onClick={() => onStep('pattern', 1)}>+</button>
        <button id="sp16-arr-edit-repeats-minus" type="button" className="sp16-soft" aria-label="Repeats down"
          disabled={!has || row.repeats <= 1} onClick={() => onStep('repeats', -1)}>-</button>
        <span id="sp16-arr-edit-repeats-value" className="sp16-soft" data-readonly="1">{has ? `RP ${row.repeats}` : 'RP --'}</span>
        <button id="sp16-arr-edit-repeats-plus" type="button" className="sp16-soft" aria-label="Repeats up"
          disabled={!has || row.repeats >= ARRANGEMENT_MAX_REPEATS} onClick={() => onStep('repeats', 1)}>+</button>
      </div>
      <div id="sp16-arr-edit-rows-row" style={LINE}>
        <button id="sp16-arr-edit-insert" type="button" className="sp16-soft" disabled={rowCount >= ARRANGEMENT_MAX_ROWS} onClick={onInsert}>INSERT</button>
        <button
          id="sp16-arr-edit-delete" type="button" className="sp16-soft" aria-pressed={armed} disabled={!has}
          onClick={() => { if (armed) { setArmed(false); onDelete(); } else setArmed(true); }}
        >{armed ? 'SURE' : 'DELETE'}</button>
        <button id="sp16-arr-edit-up" type="button" className="sp16-soft" aria-label="Move row up" disabled={!has || rowNo <= 1}
          onClick={() => onMove(-1)}>UP</button>
        <button id="sp16-arr-edit-down" type="button" className="sp16-soft" aria-label="Move row down" disabled={!has || rowNo >= rowCount}
          onClick={() => onMove(1)}>DOWN</button>
        <button id="sp16-arr-edit-bpm-minus" type="button" className="sp16-soft" aria-label="Row tempo down"
          disabled={!has || !(row.bpm > 0)} onClick={() => onStep('bpm', -1)}>-</button>
        <span id="sp16-arr-edit-bpm-value" className="sp16-soft" data-readonly="1">{has && row.bpm > 0 ? `BPM ${Number(row.bpm).toFixed(1)}` : 'BPM --'}</span>
        <button id="sp16-arr-edit-bpm-plus" type="button" className="sp16-soft" aria-label="Row tempo up" disabled={!has}
          onClick={() => onStep('bpm', 1)}>+</button>
        <button id="sp16-arr-edit-flag" type="button" className="sp16-soft" aria-pressed={arrOn} onClick={onArr}>{`ARR ${arrOn ? 'ON' : 'OFF'}`}</button>
      </div>
    </div>
  );
}
