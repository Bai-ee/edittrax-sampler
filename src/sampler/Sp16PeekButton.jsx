'use client';

import React from 'react';

/**
 * The play / stop preview button of a list row (songs, favorites, folder slots, vocals). `state` is the peek state
 * (idle | loading | playing | error), `pressed` is true while it plays or loads, `errors[error]` is the tooltip of a failed preview.
 * `noun` completes "Preview this ...". `labelled` adds the aria-label (the vocal list has none).
 */
export default function Sp16PeekButton({
  id, className = 'sp16-row-cell', state, pressed, error, errors, noun = 'song', labelled = true, disabled, onClick, onPointerDown,
}) {
  const verb = pressed ? 'Stop preview' : `Preview this ${noun}`;
  return (
    <button
      id={id} type="button" className={className} data-state={state} disabled={disabled}
      aria-pressed={pressed} aria-label={labelled ? verb : undefined}
      title={state === 'error' ? errors[error] || 'PREVIEW FAILED' : verb}
      onPointerDown={onPointerDown} onClick={onClick}
    >
      {state === 'loading' ? <span className="sp16-peek-dots"><i /><i /><i /></span> : state === 'playing' ? '■' : state === 'error' ? '!' : '▶︎'}
    </button>
  );
}
