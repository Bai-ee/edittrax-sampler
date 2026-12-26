'use client';

// SP-16 preview, EMBER view: the dock, six cells under the screen (knobs 1-6). A cell with a turn is a control: drag it up or down (or use the wheel);
// the encoder under the cell does the same. The value never jumps on touch. A cell without a turn is drawn dim.
import React, { useRef } from 'react';
import { EmberIcon } from './ember-icons';

const DRAG_PX = 14;
const STRETCH_ICONS = { OFF: 'stretch-off', RSMPL: 'stretch-rsmpl', 'M.TMP': 'stretch-mtmp', GRN: 'stretch-grain', GRAIN: 'stretch-grain',
  WAVE: 'stretch-wave' };

// Choice cells (no range) show the icon of the chosen value instead of an arc: time stretch mode, loop on or off, trigger mode.
function choiceIcon(cell) {
  if (cell.id === 'time-stretch') return STRETCH_ICONS[cell.text] || null;
  if (cell.id === 'loop') return 'loop';
  if (cell.id === 'trigger-mode') return /gate/i.test(cell.text) ? 'trig-gate' : cell.text === '--' ? null : 'trig-oneshot';
  return null;
}
const ARC_R = 9;
const ARC_LEN = 2 * Math.PI * ARC_R * 0.75; // the encoder arc spans 270 degrees

// The value arc of an encoder: a dim track and a bright fill. A cell with no range draws the track only.
function EncoderArc({ ratio, live }) {
  const r = ratio === null || Number.isNaN(ratio) ? null : Math.min(1, Math.max(0, ratio));
  const circ = 2 * Math.PI * ARC_R;
  return (
    <svg className="sp16-ember-dock-arc" viewBox="0 0 24 24" aria-hidden="true" data-live={live ? '1' : '0'}>
      <circle cx="12" cy="12" r={ARC_R} className="sp16-ember-arc-track" strokeDasharray={`${ARC_LEN.toFixed(1)} ${circ.toFixed(1)}`}
        transform="rotate(135 12 12)" />
      {r !== null && r > 0 && <circle cx="12" cy="12" r={ARC_R} className="sp16-ember-arc-fill"
        strokeDasharray={`${(ARC_LEN * r).toFixed(1)} ${circ.toFixed(1)}`} transform="rotate(135 12 12)" />}
      {r !== null && <path d="M12 12h5" className="sp16-ember-arc-pointer" transform={`rotate(${Math.round(135 + 270 * r)} 12 12)`} />}
    </svg>
  );
}

function DockCell({
  cell, index, phone, onTurn,
}) {
  const drag = useRef(null);
  const live = !!cell.turn;
  const icon = choiceIcon(cell);
  const empty = cell.label === '--';
  const start = (e) => { if (!live) return; e.currentTarget.setPointerCapture?.(e.pointerId); drag.current = { y: e.clientY, acc: 0 }; };
  const move = (e) => {
    const d = drag.current;
    if (!d) return;
    const steps = Math.trunc((d.y - e.clientY) / DRAG_PX) - d.acc;
    if (steps) { d.acc += steps; onTurn(index, steps); }
  };
  return (
    <div
      id={`sp16-ember-dock-cell-${index + 1}`} className="sp16-ember-dock-cell" data-live={live ? '1' : '0'} role={live ? 'slider' : 'group'}
      aria-valuetext={cell.text}
      onPointerDown={start} onPointerMove={move} onPointerUp={() => { drag.current = null; }} onPointerCancel={() => { drag.current = null; }}
      onWheel={live ? (e) => onTurn(index, e.deltaY < 0 ? 1 : -1) : undefined}
    >
      <span className="sp16-ember-dock-txt">
        <span className="sp16-ember-dock-lbl" data-lock={cell.lockable ? '1' : undefined}
          data-empty={empty ? '1' : undefined}>{empty ? `KNOB ${index + 1}` : phone ? cell.short : cell.label}</span>
        <span className="sp16-ember-dock-val" data-empty={cell.text === '--' ? '1' : undefined}><span>{cell.text}</span></span>
      </span>
      {icon ? <EmberIcon name={icon} className="sp16-ember-dock-ico" /> : <EncoderArc ratio={cell.ratio} live={live} />}
    </div>
  );
}

// `middle`: content drawn over knobs 2-4 instead of their cells (SLICE mode: the slice strip, those knobs are unused there).
export default function EmberDock({
  tab, cells, phone, onTurn, middle = null,
}) {
  if (!cells.length) return null;
  return (
    <>
      <div id="sp16-ember-dock-tab"><span id="sp16-ember-dock-tab-label">{tab}</span></div>
      <div id="sp16-ember-dock" role="group">
        {cells.map((c, i) => {
          if (middle && i >= 1 && i <= 3) return i === 1 ? <div key="middle" id="sp16-ember-dock-middle">{middle}</div> : null;
          return <DockCell key={c.id} cell={c} index={i} phone={phone} onTurn={onTurn} />;
        })}
      </div>
    </>
  );
}
