'use client';
// SP-16 preview: EMBER page TIMING. The selected track's own loop LENGTH / START / RATE inside the shown pattern and the pattern's grid RESET:
// a track can loop a different number of steps at its own speed (polymeter). LEN PTN = the pattern length. RATE: + is faster, - slower (index 0 =
// 1/32 ... 5 = 1/4). Presentation only: Sp16Preview owns the state.
import React from 'react';
import { EmberStrip, EmberPageKey, EmberDoneKey } from './Sp16EmberNav';
import { lengthText, startText, rateText, RESET_TEXT } from './sp16-bank-follow-timing-view';
import { two } from './sp16-lcd-consts';


/**
 * @param {object} p
 * @param {boolean} p.phone
 * @param {number} p.track the selected track 0..15
 * @param {{length:number, start:number, rate:number}} p.value that track's timing
 * @param {number} p.reset the pattern's reset mode 0..6
 * @param {(field:'length'|'start'|'rate'|'reset', delta:number)=>void} p.onStep
 * @param {()=>void} p.onPage
 * @param {()=>void} p.onDone
 */
export default function Sp16TimingRow({
  phone, track, value, reset, onStep, onPage, onDone,
}) {
  return (
    <>
      <EmberStrip id="sp16-timing-row-upper" side="upper" phone={phone} label="Track loop length and start">
        <span id="sp16-timing-track" className="sp16-soft" data-readonly="1">{`TRK ${two(track + 1)}`}</span>
        <button id="sp16-timing-length-minus" type="button" className="sp16-soft" aria-label="Track length down"
          disabled={value.length <= 0} onClick={() => onStep('length', -1)}>-</button>
        <span id="sp16-timing-length-value" className="sp16-soft" data-readonly="1">{`LEN ${lengthText(value.length)}`}</span>
        <button id="sp16-timing-length-plus" type="button" className="sp16-soft" aria-label="Track length up" disabled={value.length >= 256}
          onClick={() => onStep('length', 1)}>+</button>
        <button id="sp16-timing-start-minus" type="button" className="sp16-soft" aria-label="Track start down" disabled={value.start <= 0}
          onClick={() => onStep('start', -1)}>-</button>
        <span id="sp16-timing-start-value" className="sp16-soft" data-readonly="1">{`ST ${startText(value.start)}`}</span>
        <button id="sp16-timing-start-plus" type="button" className="sp16-soft" aria-label="Track start up" disabled={value.start >= 255}
          onClick={() => onStep('start', 1)}>+</button>
      </EmberStrip>
      <EmberStrip id="sp16-timing-row-lower" side="lower" phone={phone} label="Track rate and pattern reset">
        <EmberPageKey page="TIMING" onPage={onPage} />
        <button id="sp16-timing-rate-minus" type="button" className="sp16-soft" aria-label="Track rate slower" disabled={value.rate >= 5}
          onClick={() => onStep('rate', 1)}>-</button>
        <span id="sp16-timing-rate-value" className="sp16-soft" data-readonly="1">{`RATE ${rateText(value.rate)}`}</span>
        <button id="sp16-timing-rate-plus" type="button" className="sp16-soft" aria-label="Track rate faster" disabled={value.rate <= 0}
          onClick={() => onStep('rate', -1)}>+</button>
        <button id="sp16-timing-reset-minus" type="button" className="sp16-soft" aria-label="Pattern reset previous"
          onClick={() => onStep('reset', -1)}>-</button>
        <span id="sp16-timing-reset-value" className="sp16-soft" data-readonly="1">{`RST ${RESET_TEXT[reset] ?? 'FREE'}`}</span>
        <button id="sp16-timing-reset-plus" type="button" className="sp16-soft" aria-label="Pattern reset next" onClick={() => onStep('reset', 1)}>+</button>
        <EmberDoneKey onDone={onDone} />
      </EmberStrip>
    </>
  );
}
