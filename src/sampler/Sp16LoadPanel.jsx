'use client';

// SP-16 busy screen: the ONE loading screen of the virtual unit. It fills the LCD body (below the LCD top bar) whenever the unit waits on
// something after the boot sequence: a project, scene or favorite opening (loadMsg starts with LOADING), samples still decoding (sampleText
// "SAMPLES d/t"), or a library wait named by busyLabel (LOADING, BUILD i/t SAMPLES n, SAVING nn%). The turning EditTrax head sits above a
// progress bar (real when the progress is known, otherwise indeterminate) and the status text. The head is as tall as the boot screen's ET logo
// (desktop: 200 design px at the boot scale; phone: 120px), shrunk only when the body is too short for it. Never shown while the boot sequence
// runs (CSS hides it under #sp16-preview-shell[data-boot]); it leaves when the wait ends or fails (the unit's own error state shows instead).
// Pure presentation: it never takes taps.
import React, { memo, useLayoutEffect, useRef } from 'react';
import { parseSampleProgress } from './sp16-boot';
import { LOAD_PANEL_CSS } from './sp16-load-panel-css';

const isLoading = (loadMsg) => /^LOADING/.test(String(loadMsg || ''));
const HEAD_ASPECT = 81 / 100; // sprite frame: 162 x 200
const MIN_HEAD_H = 72;
const STACK_H = 40; // bar + status + gaps under the head

/**
 * Head height in layout px: the boot logo's height (desktop 200 * min(w/800, h/480) over the LCD minus its 8px bezel pad, phone 120), shrunk to fit
 * `bodyH`.
 */
function headHeightFor({ phone, lcdW, lcdH, bodyH }) {
  const boot = phone ? 120 : 200 * Math.min((lcdW - 16) / 800, (lcdH - 16) / 480);
  const fit = Math.max(MIN_HEAD_H, bodyH - STACK_H);
  return Math.round(Math.min(boot, fit) * 100) / 100;
}

function Sp16LoadPanel({ loadMsg, sampleText, busyLabel = '', busyFrac = null }) {
  const rootRef = useRef(null);
  const samples = parseSampleProgress(sampleText);
  const loading = isLoading(loadMsg);
  const shown = loading || !!samples || !!busyLabel;

  useLayoutEffect(() => {
    const root = rootRef.current;
    const lcd = root?.parentElement;
    const unit = root?.closest('#sp16-preview-unit');
    if (!root || !lcd || !unit) return undefined;
    const measure = () => {
      const phone = unit.dataset.layout === 'phone';
      const h = headHeightFor({ phone, lcdW: lcd.clientWidth, lcdH: lcd.clientHeight, bodyH: root.clientHeight });
      if (h > 0) { root.style.setProperty('--lh-h', `${h}px`); root.style.setProperty('--lh-w', `${(h * HEAD_ASPECT).toFixed(2)}px`); }
    };
    measure();
    const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(measure) : null;
    ro?.observe(lcd);
    ro?.observe(unit);
    return () => ro?.disconnect();
  }, [shown]);

  if (!shown) return null;
  const ratio = samples ? samples.done / samples.total : null;
  const pct = loading ? ratio : busyLabel ? busyFrac : ratio; // null = unknown: the bar slides
  const known = pct !== null && pct !== undefined;
  const main = loading ? loadMsg : busyLabel;
  return (
    <div id="sp16-load-panel" ref={rootRef} data-section="sp16-load" role="status" aria-live="polite" data-mode={known ? 'known' : 'unknown'}>
      <style id="sp16-load-panel-styles">{LOAD_PANEL_CSS}</style>
      <div id="sp16-load-stack">
        <div id="sp16-load-head" role="img" aria-label="EditTrax head turning" />
        <div id="sp16-load-bar"><div id="sp16-load-bar-fill"
          style={known ? { transform: `scaleX(${Math.min(1, Math.max(0, pct)).toFixed(3)})` } : undefined} /></div>
        <div id="sp16-load-status">
          {main && <span id="sp16-load-status-main">{main}</span>}
          {samples && <span id="sp16-load-status-samples">{`SAMPLES ${samples.done}/${samples.total}`}</span>}
        </div>
      </div>
    </div>
  );
}

// memo: the props are plain values
export default memo(Sp16LoadPanel);
