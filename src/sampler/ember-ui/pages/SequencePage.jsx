'use client';

// SP-16 preview, EMBER view: the SEQUENCE page. Track plate, BAR 1-4, the 16 step boxes of the shown bar (tap = toggle the step, hold a set step = select it
// for velocity, no REC needed; in SLICE mode each step shows the slice it plays), the held step's VELOCITY and the buttons EMBER has here that this
// preview has not built yet (drawn dim in place).
import React from 'react';
import StepScroll from '../../Sp16StepScroll';
import { middleEllipsis } from '../../sp16-preview-ui';

const DIM = ['MODE', 'FULL', 'HALF', 'PARAM', 'QUANTIZE'];

export default function SequencePage({
  face, track, seq, onDim, phone,
}) {
  const {
    keys, evSteps, page, setPage, canEdit, pressStep, holdStep, releaseStep, editFocusOk, focusStep, editVelocity, nudgeVelocity,
      defaultVelocity, lenMode, sliceSteps,
  } = seq;
  return (
    <StepScroll id="sp16-ember-sequence-page" style={{ '--track': face.hasSample ? face.base : '#8d9099' }} data-len={lenMode || undefined} fill nominal={44}>
      <div id="sp16-ember-sequence-top-row">
        <div id="sp16-ember-sequence-plate">
          <span id="sp16-ember-sequence-plate-no">{track + 1}</span>
          <span id="sp16-ember-sequence-plate-name">{face.hasSample ? middleEllipsis(face.label, phone ? 14 : 26) : '--'}</span>
        </div>
        <div id="sp16-ember-sequence-bars" role="group" aria-label="Bar">
          {[0, 1, 2, 3].map((i) => (
            <button key={i} id={`sp16-ember-sequence-bar-${i + 1}`} type="button" className="sp16-ember-seq-btn" aria-pressed={page === i}
              onClick={() => setPage(i)}>
              {`BAR${i + 1}`}
            </button>
          ))}
        </div>
      </div>
      <div id="sp16-ember-sequence-steps" role="group" aria-label="Steps">
        {keys.map((k) => {
          const isOn = evSteps.has(k.step);
          const sliceNo = isOn && sliceSteps?.has(k.step) ? sliceSteps.get(k.step) + 1 : null; // SLICE mode: the slice the step plays
          const common = {
            id: `sp16-ember-sequence-step-${k.step + 1}`, className: 'sp16-ember-seq-step', 'data-ev': isOn ? '1' : undefined,
            'data-out': k.inRange ? undefined : '1', 'data-focus': editFocusOk && focusStep === k.step ? '1' : undefined, 'data-slice': sliceNo ?? undefined,
          };
          const face = (<><span>{k.step + 1}</span>{sliceNo !== null && <b id={`sp16-ember-sequence-step-${k.step + 1}-slice`}
            className="sp16-ember-seq-slice">{`S${sliceNo}`}</b>}<i /></>);
          return (
            <button
              key={k.step} {...common} type="button" aria-pressed={isOn} disabled={!canEdit}
              onPointerDown={() => holdStep(k.step, isOn)} onPointerUp={() => releaseStep(k.step)}
                onPointerLeave={() => releaseStep(k.step)} onPointerCancel={() => releaseStep(k.step)}
              onClick={() => pressStep(k.step, isOn)}
            >
              {face}
            </button>
          );
        })}
      </div>
      <div id="sp16-ember-sequence-vel-row">
        <span id="sp16-ember-sequence-vel-lbl">VELOCITY</span>
        <button id="sp16-ember-sequence-vel-minus" type="button" className="sp16-ember-seq-btn" disabled={!editFocusOk}
          aria-label="Velocity down" onClick={() => nudgeVelocity(-1)}>-</button>
        <span id="sp16-ember-sequence-vel-value">{editFocusOk ? (Number.isFinite(editVelocity) ? editVelocity : 'DEFAULT') : 'HOLD A STEP'}</span>
        <button id="sp16-ember-sequence-vel-plus" type="button" className="sp16-ember-seq-btn" disabled={!editFocusOk}
          aria-label="Velocity up" onClick={() => nudgeVelocity(1)}>+</button>
        <button id="sp16-ember-sequence-vel-default" type="button" className="sp16-ember-seq-btn" disabled={!editFocusOk}
          onClick={defaultVelocity}>DEFAULT</button>
      </div>
      <div id="sp16-ember-sequence-dim-row">
        <button id="sp16-ember-sequence-clear-triggers" type="button" className="sp16-ember-seq-btn" disabled={!canEdit}
          onClick={seq.clearTrackSteps}>CLEAR TRIGGERS</button>
        {DIM.map((label) => (
          <button
            key={label} id={`sp16-ember-sequence-${label.toLowerCase().replace(/ /g, '-')}`} type="button" className="sp16-ember-seq-btn"
              data-live="0" aria-disabled="true"
            onClick={() => onDim(label)}
          >
            {label}
          </button>
        ))}
      </div>
    </StepScroll>
  );
}
