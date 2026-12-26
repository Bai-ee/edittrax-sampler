'use client';

// SP-16 preview, EMBER view: MIXER and OUTPUT SETTING. MIXER: a left column (ANALOG FILTER SETTING dim, FX SETTING, OUTPUT SETTING) and one column per track:
// the S control (drag up or down for the track's send, the value never jumps on touch), the pan, a level meter and the number. A tap selects the track and
// the dock follows it. VOLUME and PAN have no edit op in this preview, so they are shown only. FX SETTING shows MODE and TYPE; SHIFT + tap toggles BOTH.
import React, { useRef } from 'react';
import { EmberIcon } from '../ember-icons';
import StepScroll from '../../Sp16StepScroll';
import { mixerColumns, outputRows, pageTracks } from '../../sp16-ember-mixer';
import { busSummary } from '../../sp16-ember-fx';
import { modeText } from '../../sp16-fx';

const DRAG_PX = 8;

function SendDial({ col, onTicks }) {
  const drag = useRef(null);
  const live = col.send !== null;
  const start = (e) => { if (!live) return; e.currentTarget.setPointerCapture?.(e.pointerId); drag.current = { y: e.clientY, acc: 0 }; };
  const move = (e) => {
    const d = drag.current;
    if (!d) return;
    const ticks = Math.trunc((d.y - e.clientY) / DRAG_PX) - d.acc;
    if (ticks) { d.acc += ticks; onTicks(col.track, ticks); }
  };
  return (
    <div
      id={`sp16-ember-mixer-send-${col.no}`} className="sp16-ember-mixer-send" data-live={live ? '1' : '0'} role={live ? 'slider' : 'group'}
      aria-valuenow={live ? col.send : undefined} aria-valuemin={0} aria-valuemax={127} aria-label={`Track ${col.no} send`}
      onPointerDown={start} onPointerMove={move} onPointerUp={() => { drag.current = null; }} onPointerCancel={() => { drag.current = null; }}
    >
      <span className="sp16-ember-mixer-send-lbl">S</span>
      <span className="sp16-ember-mixer-send-bar"><i style={{ height: `${Math.round(col.sendRatio * 100)}%` }} /></span>
      <span className="sp16-ember-mixer-send-val">{live ? col.send : '--'}</span>
    </div>
  );
}

export default function MixerPage({
  scene, fx, phone, mixerPage, setMixerPage, selTrack, onSelect, onTicks, onFxSetting, onOutputPage,
}) {
  const cols = mixerColumns(scene);
  const shown = pageTracks(phone, mixerPage);
  const sum = busSummary(fx);
  return (
    <StepScroll id="sp16-ember-mixer" fill nominal={44} data-phone={phone ? '1' : undefined}>
      <div id="sp16-ember-mixer-side">
        <button id="sp16-ember-mixer-analog-filter" type="button" className="sp16-ember-fx-btn" data-live="0" aria-disabled="true"
          disabled><EmberIcon name="filter-lp" className="sp16-ember-side-ico" />ANALOG FILTER SETTING</button>
        <button id="sp16-ember-mixer-fx-setting" type="button" className="sp16-ember-fx-btn" onClick={onFxSetting}>
          <EmberIcon name="fx" className="sp16-ember-side-ico" />
          <span>FX SETTING</span>
          <span id="sp16-ember-mixer-fx-mode">{`MODE ${sum.mode}`}</span>
          <span id="sp16-ember-mixer-fx-type">{`TYPE ${sum.type}`}</span>
        </button>
        <button id="sp16-ember-mixer-output-setting" type="button" className="sp16-ember-fx-btn"
          onClick={onOutputPage}><EmberIcon name="thru" className="sp16-ember-side-ico" />OUTPUT SETTING</button>
        {phone && (
          <div id="sp16-ember-mixer-pager" role="tablist">
            {['TRACKS 1-8', 'TRACKS 9-16'].map((label, i) => (
              <button key={label} id={`sp16-ember-mixer-page-${i + 1}`} type="button" role="tab" className="sp16-ember-fx-btn"
                aria-selected={mixerPage === i} onClick={() => setMixerPage(i)}>{label}</button>
            ))}
          </div>
        )}
      </div>
      <div id="sp16-ember-mixer-columns">
        {shown.map((t) => {
          const c = cols[t];
          return (
            <div key={t} id={`sp16-ember-mixer-col-${c.no}`} className="sp16-ember-mixer-col" data-sel={selTrack === t ? '1' : undefined}
              data-used={c.used ? '1' : '0'}>
              <SendDial col={c} onTicks={onTicks} />
              <span className="sp16-ember-mixer-pan">{`P ${c.pan}`}</span>
              <button id={`sp16-ember-mixer-select-${c.no}`} type="button" className="sp16-ember-mixer-meter"
                aria-label={`Select track ${c.no}`} aria-pressed={selTrack === t} onClick={() => onSelect(t)}>
                <i style={{ height: `${Math.round(c.level * 100)}%` }} />
                <span className="sp16-ember-mixer-no">{c.no}</span>
              </button>
            </div>
          );
        })}
      </div>
    </StepScroll>
  );
}

export function OutputPage({
  scene, fx, selTrack, onSelect, onStep,
}) {
  const rows = outputRows(scene);
  const cur = rows[selTrack];
  return (
    <StepScroll id="sp16-ember-output" fill nominal={44}>
      <div id="sp16-ember-output-bar">
        <span id="sp16-ember-output-mode">{`ASSIGN MODE ${modeText(fx?.assignMode)}`}</span>
        <button id="sp16-ember-output-prev" type="button" className="sp16-ember-fx-btn" disabled={!cur?.editable}
          onClick={() => onStep(selTrack, -1)}>OUT -</button>
        <span id="sp16-ember-output-value">{`TRACK ${selTrack + 1} OUT ${cur?.text ?? '--'}`}</span>
        <button id="sp16-ember-output-next" type="button" className="sp16-ember-fx-btn" disabled={!cur?.editable}
          onClick={() => onStep(selTrack, 1)}>OUT +</button>
      </div>
      <div id="sp16-ember-output-list">
        {rows.map((r) => (
          <button key={r.no} id={`sp16-ember-output-row-${r.no}`} type="button" className="sp16-ember-fx-btn"
            aria-pressed={selTrack === r.track} onClick={() => onSelect(r.track)}>
            <span>{String(r.no).padStart(2, '0')}</span>
            <span>{r.text}</span>
          </button>
        ))}
      </div>
    </StepScroll>
  );
}
