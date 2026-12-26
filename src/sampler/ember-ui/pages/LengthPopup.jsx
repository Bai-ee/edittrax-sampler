'use client';

// SP-16 preview, EMBER view: the PATTERN LENGTH pop-up. A summary line, 16 bar boxes (whole bars filled, the last one part filled), BARS and LAST BAR
// value boxes and OK. The draft stays in the pop-up; OK hands one length to `onApply` (the preview's own length op), X or a tap outside drops it.
import React, { useState } from 'react';
import EmberPopup from '../EmberPopup';
import {
  splitLength, joinLength, lengthSummary, barBoxes, MAX_BARS, STEPS_PER_BAR,
} from '../../sp16-ember-seq';

function Stepper({ id, label, value, onStep }) {
  return (
    <div id={id} className="sp16-ember-len-stepper">
      <span className="sp16-ember-len-stepper-lbl">{label}</span>
      <button id={`${id}-minus`} type="button" className="sp16-ember-len-btn" aria-label={`${label} down`} onClick={() => onStep(-1)}>-</button>
      <span id={`${id}-value`} className="sp16-ember-len-stepper-val">{value}</span>
      <button id={`${id}-plus`} type="button" className="sp16-ember-len-btn" aria-label={`${label} up`} onClick={() => onStep(1)}>+</button>
    </div>
  );
}

export default function LengthPopup({
  length, phone, onApply, onClose,
}) {
  const [draft, setDraft] = useState(length);
  const { bars, lastBar } = splitLength(draft);
  return (
    <EmberPopup id="sp16-ember-length-popup" title="PATTERN LENGTH" onClose={onClose}>
      <span id="sp16-ember-length-summary">{lengthSummary(draft)}</span>
      <div id="sp16-ember-length-bars-row" role="group" aria-label="Bars">
        {barBoxes(draft).map((b) => {
          const props = {
            id: `sp16-ember-length-bar-${b.bar}`, className: 'sp16-ember-length-bar',
              'data-fill': b.fill === 1 ? 'full' : b.fill > 0 ? 'part' : 'none', style: { '--fill': `${Math.round(b.fill * 100)}%` },
          };
          if (phone) return <span key={b.bar} {...props}><span>{b.bar}</span></span>; // phone: a meter; the steppers below are the touch targets
          return (
            <button key={b.bar} {...props} type="button" aria-pressed={b.fill > 0}
              onClick={() => setDraft(joinLength(b.bar, b.bar === bars ? lastBar : STEPS_PER_BAR))}>
              <span>{b.bar}</span>
            </button>
          );
        })}
      </div>
      <div id="sp16-ember-length-values-row">
        <Stepper id="sp16-ember-length-bars" label="BARS" value={bars}
          onStep={(n) => setDraft(joinLength(Math.min(MAX_BARS, Math.max(1, bars + n)), lastBar))} />
        <Stepper id="sp16-ember-length-last" label="LAST BAR" value={lastBar} onStep={(n) => setDraft(joinLength(bars, lastBar + n))} />
      </div>
      <button id="sp16-ember-length-ok" type="button" className="sp16-ember-len-ok" onClick={() => onApply(draft)}>OK</button>
    </EmberPopup>
  );
}
