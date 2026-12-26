'use client';
// SP-16 preview: EMBER page BANK. Bank letters A-D (a bank without scenes is disabled), NEW COPY / NEW EMPTY create the next scene in the next free
// slot of banks B-D (contiguous; bank A must hold all 16 scenes first). Presentation only: Sp16Preview owns the state.
import React from 'react';
import { EmberStrip, EmberPageKey, EmberDoneKey } from './Sp16EmberNav';
import { BANK_NAMES, sceneLabel } from './sp16-bank-follow-timing-view';

/**
 * @param {object} p
 * @param {boolean} p.phone
 * @param {number} p.bank the shown bank 0..3
 * @param {boolean[]} p.has per bank: it holds a scene
 * @param {number|null} p.next index of the next free scene, null when all 64 exist
 * @param {string} p.blocker why NEW is unavailable, '' when it is available
 * @param {number} p.sceneCount scenes in the project
 * @param {(bank:number)=>void} p.onBank
 * @param {(empty:boolean)=>void} p.onNew
 * @param {()=>void} p.onPage
 * @param {()=>void} p.onDone
 */
export default function Sp16BankRow({
  phone, bank, has, next, blocker, sceneCount, onBank, onNew, onPage, onDone,
}) {
  return (
    <>
      <EmberStrip id="sp16-bank-row-upper" side="upper" phone={phone} label="Scene bank">
        {BANK_NAMES.map((letter, b) => (
          <button
            key={letter} id={`sp16-bank-key-${letter.toLowerCase()}`} type="button" className="sp16-soft" aria-label={`Bank ${letter}`}
              aria-pressed={b === bank} disabled={!has[b]}
            onClick={() => onBank(b)}
          >{letter}</button>
        ))}
        <button id="sp16-bank-new-copy" type="button" className="sp16-soft" aria-label="New scene, copy of the shown scene"
          disabled={!!blocker} onClick={() => onNew(false)}>NEW COPY</button>
        <button id="sp16-bank-new-empty" type="button" className="sp16-soft" aria-label="New empty scene" disabled={!!blocker}
          onClick={() => onNew(true)}>NEW EMPTY</button>
      </EmberStrip>
      <EmberStrip id="sp16-bank-row-lower" side="lower" phone={phone} label="Scene bank status">
        <EmberPageKey page="BANK" onPage={onPage} />
        <span id="sp16-bank-note" className="sp16-soft" data-readonly="1">{blocker || `${sceneCount} SCENES, NEXT ${sceneLabel(next, true)}`}</span>
        <EmberDoneKey onDone={onDone} />
      </EmberStrip>
    </>
  );
}
