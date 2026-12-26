'use client';

// SP-16 preview, EMBER view: an effect page (FX1-FX3 from the TRACK MENU, and the MASTER/SEND FX page with its mode row). A name plate opens the two-page
// picker, BYPASS toggles the effect, six rings mirror the dock knobs, option chips cycle SYNC and the type lists. Every change is an FX op (useEmberSound).
import React from 'react';
import StepScroll from '../../Sp16StepScroll';
import EmberPopup from '../EmberPopup';
import FxProjectRow from './FxProjectRow';
import { EmberIcon, fxIconName } from '../ember-icons';
import { typeLabel, slotName, approxText } from '../../sp16-fx';
import {
  specOfSlot, optionChips, fxNotes, pickerPages, busSummary, kindOfKey,
} from '../../sp16-ember-fx';

const RING_R = 10;
const RING_LEN = 2 * Math.PI * RING_R;

export function Ring({ cell, index, idPrefix = 'sp16-ember-fx-ring' }) {
  const live = !!cell.turn;
  const empty = !live && cell.label === '--';
  const ratio = cell.ratio === null || Number.isNaN(cell.ratio) ? 0 : Math.min(1, Math.max(0, cell.ratio));
  return (
    <div id={`${idPrefix}-${index + 1}`} className="sp16-ember-fx-ring" data-live={live ? '1' : '0'}>
      <svg viewBox="0 0 28 28" aria-hidden="true">
        <circle cx="14" cy="14" r={RING_R} className="sp16-ember-ring-track" />
        {live && <path d="M14 14h6" className="sp16-ember-ring-pointer" transform={`rotate(${Math.round(-90 + 360 * ratio)} 14 14)`} />}
        {live && <circle cx="14" cy="14" r={RING_R} className="sp16-ember-ring-fill"
          strokeDasharray={`${(RING_LEN * ratio).toFixed(1)} ${RING_LEN.toFixed(1)}`} transform="rotate(-90 14 14)" />}
      </svg>
      <span className="sp16-ember-fx-ring-lbl">{empty ? `KNOB ${index + 1}` : cell.label}</span>
      <span className="sp16-ember-fx-ring-val" data-empty={empty ? '1' : undefined}>{cell.text}</span>
    </div>
  );
}

function FxPicker({
  slotKey, slot, pickerPage, setPickerPage, onPick, onClose,
}) {
  const kind = kindOfKey(slotKey);
  const pages = pickerPages(kind);
  const cur = slot?.type ?? 'Off';
  return (
    <EmberPopup id="sp16-ember-fx-picker" title="SELECT FX" onClose={onClose}>
      <div id="sp16-ember-fx-picker-tabs" role="tablist">
        {['1 STOCK', '2 EMBER16 +'].map((label, i) => (
          <button key={label} id={`sp16-ember-fx-picker-page-${i + 1}`} type="button" role="tab" className="sp16-ember-fx-btn"
            aria-selected={pickerPage === i} onClick={() => setPickerPage(i)}>{label}</button>
        ))}
      </div>
      <div id="sp16-ember-fx-picker-grid">
        {pages[pickerPage].map((e) => {
          // an EMBER16 effect the preview cannot play is not offered (stock types are the unit's own list)
          const played = !e.plus || approxText(e.id, kind) === 'APPROX';
          return (
            <button
              key={e.id} id={`sp16-ember-fx-pick-${e.id.replace(/^FxType_/, '').toLowerCase()}`} type="button"
                className="sp16-ember-fx-btn sp16-ember-fx-pick" aria-pressed={cur === e.id}
              disabled={!played && cur !== e.id} data-played={played ? '1' : '0'} onClick={() => onPick(e.id)}
            >
              <EmberIcon name={fxIconName(e.id)} className="sp16-ember-fx-pick-ico" />
              <span className="sp16-ember-fx-pick-name">{e.plus ? `+ ${e.label}` : e.label}</span>
            </button>
          );
        })}
      </div>
      {pickerPage === 1 && <span id="sp16-ember-fx-picker-note">PAGE 2 EFFECTS ARE EMBER16 ONLY. STOCK FIRMWARE SHOWS THEM AS NONE. DIMMED: NOT PLAYED BY THE PREVIEW YET.</span>}
    </EmberPopup>
  );
}

/**
 * p: { page, slotKey, track, slot, cells, sound, popup, onPicker (open), onClosePopup, midi }
 * The bus page (`page` busfx) also shows the SEND / MASTER tabs and the MODE key.
 */
export default function FxPage({
  page, slotKey, track, slot, cells, sound, popup, onPicker, onClosePopup, midi,
}) {
  const kind = kindOfKey(slotKey);
  const off = !slot || slot.type === 'Off';
  const spec = specOfSlot(slot, slotKey);
  const fx = sound.fx;
  const bus = page === 'busfx';
  const sum = busSummary(fx);
  const name = off ? 'OFF' : typeLabel(slot.type, slot.child ? 'insert' : kind);
  const chips = spec && slot ? optionChips(spec, slot) : [];
  const params = sound.optionParams(slotKey);
  const notes = fxNotes(slot, slotKey);
  const blocked = !fx || midi;
  return (
    <StepScroll id={bus ? 'sp16-ember-busfx' : `sp16-ember-${page}`} className="sp16-ember-fx-page" data-page={page} fill nominal={44}>
      {bus && (
        <div id="sp16-ember-busfx-mode-row">
          <button id="sp16-ember-busfx-mode" type="button" className="sp16-ember-fx-btn" disabled={!fx}
            onClick={() => sound.cycleBusMode(1)}>{`MODE ${sum.mode}`}</button>
          {['send', 'master'].map((k) => (
            <button key={k} id={`sp16-ember-busfx-tab-${k}`} type="button" className="sp16-ember-fx-btn" aria-pressed={sound.busKey === k}
              onClick={() => sound.setBusKey(k)}>{slotName(k)}</button>
          ))}
          <span id="sp16-ember-busfx-type">{`TYPE ${sum.type}`}</span>
        </div>
      )}
      {bus && <FxProjectRow sound={sound} />}
      <div id="sp16-ember-fx-head-row">
        <button id="sp16-ember-fx-name-plate" type="button" className="sp16-ember-fx-btn" disabled={blocked} onClick={onPicker}>
          <EmberIcon name={off || blocked ? 'off' : fxIconName(slot.type)} className="sp16-ember-fx-name-ico" />
          <span id="sp16-ember-fx-name-slot">{typeof slotKey === 'number' ? `TRACK ${track + 1} ${slotName(slotKey)}` : slotName(slotKey)}</span>
          <span id="sp16-ember-fx-name-type" data-off={off ? '1' : undefined}>{blocked ? '--' : name}</span>
          <span id="sp16-ember-fx-name-hint">SELECT FX</span>
        </button>
        <button id="sp16-ember-fx-bypass" type="button" className="sp16-ember-fx-btn" aria-pressed={!!slot?.bypass}
          disabled={blocked || off} onClick={() => sound.toggleBypass(slotKey)}><EmberIcon name="bypass" />BYPASS</button>
      </div>
      <div id="sp16-ember-fx-rings">{cells.map((c, i) => <Ring key={c.id} cell={c} index={i} />)}</div>
      <div id="sp16-ember-fx-options">
        {chips.map((c, i) => (
          <button key={c.key} id={`sp16-ember-fx-option-${c.key.toLowerCase()}`} type="button" className="sp16-ember-fx-btn"
            onClick={() => sound.turnParam(slotKey, params[i], 1)}>{`${c.label} ${c.text}`}</button>
        ))}
        {spec && spec.pos.length > 6 && <span id="sp16-ember-fx-more">SHIFT FOR PARAMETERS 7 TO 12</span>}
      </div>
      <div id="sp16-ember-fx-notes">
        {midi ? 'MIDI TRACK: NO FX HERE' : !fx ? 'NO FX DATA IN THIS SCENE' : bus && sum.mode === 'BOTH' ? `BOTH: ${sum.type}. PROJECT SETTING, EMBER16 ONLY` : notes.join('. ')}
      </div>
      {popup === 'fx-picker' && !blocked && (
        <FxPicker
          slotKey={slotKey} slot={slot} pickerPage={sound.pickerPage} setPickerPage={sound.setPickerPage}
          onPick={(type) => { sound.setType(slotKey, type); onClosePopup(); }} onClose={onClosePopup}
        />
      )}
    </StepScroll>
  );
}
