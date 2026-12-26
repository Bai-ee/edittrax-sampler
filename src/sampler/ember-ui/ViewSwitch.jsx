'use client';

// SP-16 preview: the CLASSIC / EMBER switch on the unit chrome (next to the model badge; at the end of the key row on a phone).
// Presentation only: the choice is kept by useViewMode (localStorage). Switching never touches the project, the edits or the playback.
import React from 'react';
import { VIEW_MODES, VIEW_LABELS } from '../sp16-ember-pages';

export default function ViewSwitch({ mode, onChange }) {
  return (
    <div id="sp16-preview-view-switch" role="group" aria-label="View">
      {VIEW_MODES.map((m) => (
        <button key={m} id={`sp16-preview-view-${m}`} type="button" aria-pressed={mode === m} onClick={() => onChange(m)}>{VIEW_LABELS[m]}</button>
      ))}
    </div>
  );
}
