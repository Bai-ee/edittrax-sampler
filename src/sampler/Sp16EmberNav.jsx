'use client';
// SP-16 preview: the shared edge of the EMBER pages BANK / FOLLOW / TIMING. Two stacked strips like the REC edit rows: `upper` sits where the
// arrangement edit strip sits,
// `lower` where the soft keys sit. The lower strip starts with the PAGE key (cycles the pages) and ends with DONE. Presentation only: Sp16Preview
// owns the state.
// Uses the preview's `.sp16-soft` button look; the phone / desktop strip positions mirror Sp16ProbBlockRow and the soft-key row.
import React from 'react';

const BASE = { position: 'absolute', display: 'flex', alignItems: 'stretch', justifyContent: 'flex-end', gap: 4 };
const POS = {
  desktop: { upper: { left: 84, right: 6, top: 231, height: 13 }, lower: { left: 84, right: 6, top: 248, height: 13 } },
  phone: { upper: { left: 6, right: 6, bottom: 62, height: 18 }, lower: { left: 6, right: 6, bottom: 40, height: 18 } },
};

/** A strip of the page (id: `sp16-<page>-row-upper` / `-lower`). `children` are the page's controls. */
export function EmberStrip({
  id, side, phone, label, children,
}) {
  return <div id={id} className="sp16-ember-row" data-side={side} role="group" aria-label={label}
    style={{ ...BASE, ...POS[phone ? 'phone' : 'desktop'][side] }}>{children}</div>;
}

/** PAGE (shows the current page name, a tap goes to the next page) and DONE. `lead` / `tail` place them in a lower strip. */
export function EmberPageKey({ page, onPage }) {
  return <button id="sp16-ember-page-key" type="button" className="sp16-soft" aria-label={`EMBER page ${page}, next page`} onClick={onPage}>{page}</button>;
}

export function EmberDoneKey({ onDone }) {
  return <button id="sp16-ember-done" type="button" className="sp16-soft" onClick={onDone}>DONE</button>;
}
