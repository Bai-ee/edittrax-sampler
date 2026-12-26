'use client';

// SP-16 preview, EMBER view: the project master row of the MASTER/SEND FX page: send RETURN level, MASTER volume (stored only, the unit's knob
// sets the level) and SOFT LIMIT. Each key is one fx-project op (useEmberSound.stepProject); values are the project's, not the scene's.
import React from 'react';
import { projectText } from '../../sp16-fx-project';

function Stepper({ leaf, label, fx, disabled, onStep }) {
  const base = `sp16-ember-busfx-${leaf === 'sendTrackVolume' ? 'return' : 'master'}`;
  return (
    <div id={`${base}-stepper`} className="sp16-ember-busfx-stepper">
      <button id={`${base}-down`} type="button" className="sp16-ember-fx-btn" aria-label={`${label} down`} disabled={disabled}
        onClick={() => onStep(leaf, -1)}>-</button>
      <span id={`${base}-value`} className="sp16-ember-busfx-stepper-value">{`${label} ${projectText(fx, leaf)}`}</span>
      <button id={`${base}-up`} type="button" className="sp16-ember-fx-btn" aria-label={`${label} up`} disabled={disabled}
        onClick={() => onStep(leaf, 1)}>+</button>
    </div>
  );
}

export default function FxProjectRow({ sound }) {
  const { fx } = sound;
  const off = !fx;
  return (
    <div id="sp16-ember-busfx-project-row">
      <Stepper leaf="sendTrackVolume" label="RETURN" fx={fx} disabled={off} onStep={sound.stepProject} />
      <Stepper leaf="masterVolume" label="MASTER" fx={fx} disabled={off} onStep={sound.stepProject} />
      <button id="sp16-ember-busfx-softlimit" type="button" className="sp16-ember-fx-btn"
        aria-pressed={projectText(fx, 'bSoftLimitter') === 'ON'} disabled={off} onClick={() => sound.stepProject('bSoftLimitter', 1)}>
        {`SOFT LIMIT ${projectText(fx, 'bSoftLimitter')}`}
      </button>
    </div>
  );
}
