'use client';
// SP-16 preview: EMBER page FX. Two stacked strips like the other EMBER pages.
//   SLOTS view (sp16-fx-row-*): upper = track, slot (FX1 FX2 FX3 SEND MSTR), type, bypass; lower = parameter, its value, MIX view key.
//   MIX view (sp16-fx-mix-row-*): upper = track, send level, output assignment; lower = bus FX mode (SEND MASTER BOTH) and the scene's assign mode.
// The preview plays a few effects approximately; the page says which ("APPROX OFF" in the message line for a type that passes through). OUT is data
// only: the preview always plays MAIN.
// Presentation only: Sp16Preview owns the state (useSp16FxPage).
import React from 'react';
import { EmberStrip, EmberPageKey, EmberDoneKey } from './Sp16EmberNav';
import {
  typeLabel, slotName, valueText, enumText, outText, modeText, busModeOf,
} from './sp16-fx';
import { two } from './sp16-lcd-consts';

const FX_SLOT_NAME = (key) => slotName(key);

/**
 * @param {object} p
 * @param {boolean} p.phone
 * @param {object} p.page the useSp16FxPage result
 * @param {number} p.track the selected track 0..15
 * @param {()=>void} p.onPage
 * @param {()=>void} p.onDone
 */
export default function Sp16FxRow({
  phone, page, track, onPage, onDone,
}) {
  const {
    view, toggleView, slotKey, slot, kind, param, trackFx, fx, ready, midiTrack,
  } = page;
  const off = !slot || slot.type === 'Off';
  const paramOn = ready && !off && !!param;
  let paramText = '--';
  if (paramOn) {
    if (param.kind === 'pos') paramText = valueText(param, slot.values[param.index]);
    else if (param.kind === 'bool') paramText = slot.sync ? 'ON' : 'OFF';
    else paramText = enumText(param.key === 'bType1' ? slot.t1 : slot.t2);
  }
  const paramName = paramOn ? (param.kind === 'pos' ? param.name : param.label) : 'PARAM';
  const typeText = off ? 'OFF' : typeLabel(slot.type, slot.child ? 'insert' : kind);
  const trackKeys = (
    <>
      <button id="sp16-fx-track-minus" type="button" className="sp16-soft" aria-label="FX track down" disabled={track <= 0}
        onClick={() => page.stepTrack(-1)}>-</button>
      <span id="sp16-fx-track-value" className="sp16-soft" data-readonly="1">{`TRK ${two(track + 1)}`}</span>
      <button id="sp16-fx-track-plus" type="button" className="sp16-soft" aria-label="FX track up" disabled={track >= 15}
        onClick={() => page.stepTrack(1)}>+</button>
    </>
  );
  if (view === 'mix') {
    const send = trackFx ? trackFx.sendAmount || 0 : 0;
    return (
      <>
        <EmberStrip id="sp16-fx-mix-row-upper" side="upper" phone={phone} label="Track send and output">
          {trackKeys}
          <button id="sp16-fx-send-minus" type="button" className="sp16-soft" aria-label="Track send down"
            disabled={!fx || midiTrack || send <= 0} onClick={() => page.stepSend(-1)}>-</button>
          <span id="sp16-fx-send-value" className="sp16-soft" data-readonly="1">{`SND ${fx && !midiTrack ? send : '--'}`}</span>
          <button id="sp16-fx-send-plus" type="button" className="sp16-soft" aria-label="Track send up"
            disabled={!fx || midiTrack || send >= 127} onClick={() => page.stepSend(1)}>+</button>
          <button id="sp16-fx-out-minus" type="button" className="sp16-soft" aria-label="Track output previous" disabled={!fx || midiTrack}
            onClick={() => page.stepOutput(-1)}>-</button>
          <span id="sp16-fx-out-value" className="sp16-soft" data-readonly="1">{`OUT ${fx && !midiTrack ? outText(trackFx?.out) : '--'}`}</span>
          <button id="sp16-fx-out-plus" type="button" className="sp16-soft" aria-label="Track output next" disabled={!fx || midiTrack}
            onClick={() => page.stepOutput(1)}>+</button>
        </EmberStrip>
        <EmberStrip id="sp16-fx-mix-row-lower" side="lower" phone={phone} label="Bus FX mode">
          <EmberPageKey page="FX" onPage={onPage} />
          <button id="sp16-fx-bus-minus" type="button" className="sp16-soft" aria-label="Bus FX mode previous" disabled={!fx}
            onClick={() => page.stepBus(-1)}>-</button>
          <span id="sp16-fx-bus-value" className="sp16-soft" data-readonly="1">{`BUS ${fx ? busModeOf(fx) : '--'}`}</span>
          <button id="sp16-fx-bus-plus" type="button" className="sp16-soft" aria-label="Bus FX mode next" disabled={!fx}
            onClick={() => page.stepBus(1)}>+</button>
          <span id="sp16-fx-assign-mode" className="sp16-soft" data-readonly="1">{modeText(fx?.assignMode)}</span>
          <button id="sp16-fx-view-slots" type="button" className="sp16-soft" aria-label="Show the effect slots" onClick={toggleView}>SLOTS</button>
          <EmberDoneKey onDone={onDone} />
        </EmberStrip>
      </>
    );
  }
  return (
    <>
      <EmberStrip id="sp16-fx-row-upper" side="upper" phone={phone} label="Track effect slot and type">
        {trackKeys}
        <button id="sp16-fx-slot-minus" type="button" className="sp16-soft" aria-label="FX slot previous" onClick={() => page.stepSlot(-1)}>-</button>
        <span id="sp16-fx-slot-value" className="sp16-soft" data-readonly="1">{FX_SLOT_NAME(slotKey)}</span>
        <button id="sp16-fx-slot-plus" type="button" className="sp16-soft" aria-label="FX slot next" onClick={() => page.stepSlot(1)}>+</button>
        <button id="sp16-fx-type-minus" type="button" className="sp16-soft" aria-label="Effect type previous" disabled={!ready}
          onClick={() => page.stepType(-1)}>-</button>
        <span id="sp16-fx-type-value" className="sp16-soft" data-readonly="1" data-off={off ? '1' : undefined}>{ready ? typeText : '--'}</span>
        <button id="sp16-fx-type-plus" type="button" className="sp16-soft" aria-label="Effect type next" disabled={!ready}
          onClick={() => page.stepType(1)}>+</button>
        <button id="sp16-fx-bypass" type="button" className="sp16-soft" aria-pressed={!!slot?.bypass} aria-label="Bypass this effect"
          disabled={!ready || off} onClick={page.toggleBypass}>BYP</button>
      </EmberStrip>
      <EmberStrip id="sp16-fx-row-lower" side="lower" phone={phone} label="Effect parameter and value">
        <EmberPageKey page="FX" onPage={onPage} />
        <button id="sp16-fx-param-minus" type="button" className="sp16-soft" aria-label="Parameter previous" disabled={!paramOn}
          onClick={() => page.stepParam(-1)}>-</button>
        <span id="sp16-fx-param-name" className="sp16-soft" data-readonly="1">{paramName}</span>
        <button id="sp16-fx-param-plus" type="button" className="sp16-soft" aria-label="Parameter next" disabled={!paramOn}
          onClick={() => page.stepParam(1)}>+</button>
        <button id="sp16-fx-value-minus" type="button" className="sp16-soft" aria-label="Parameter value down" disabled={!paramOn}
          onClick={() => page.stepValue(-1)}>-</button>
        <span id="sp16-fx-value-text" className="sp16-soft" data-readonly="1">{paramText}</span>
        <button id="sp16-fx-value-plus" type="button" className="sp16-soft" aria-label="Parameter value up" disabled={!paramOn}
          onClick={() => page.stepValue(1)}>+</button>
        <button id="sp16-fx-view-mix" type="button" className="sp16-soft" aria-label="Show send, output and bus mode" onClick={toggleView}>MIX</button>
        <EmberDoneKey onDone={onDone} />
      </EmberStrip>
    </>
  );
}
