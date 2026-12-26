'use client';

// SP-16 preview, phone LCD: a list that moves by whole rows. On desktop this renders exactly the plain <div> it replaced (same id, class, ref,
// handlers); on phone it adds a shell with the position bar and runs the stepped controller (sp16-lcd-step-controller.js). The page count
// ("3/8") of the list on screen is shown by <LcdPageCount /> in the LCD top line.
import React, {
  createContext, useCallback, useContext, useLayoutEffect, useRef, useSyncExternalStore,
} from 'react';
import { createStepController } from './sp16-lcd-step-controller';
import { pageLabel } from './sp16-lcd-scroll';

export const LcdPhoneContext = createContext(false);

// page state of every mounted stepped list, by key; the count shows the first list that has more than one page
const pages = new Map();
const listeners = new Set();
let snapshot = '';
const publishPages = (key, info) => {
  if (info) pages.set(key, info); else pages.delete(key);
  const first = [...pages.values()].find((p) => p.pages > 1);
  const next = first ? pageLabel(first) : '';
  if (next !== snapshot) { snapshot = next; listeners.forEach((l) => l()); }
};
const subscribe = (l) => { listeners.add(l); return () => listeners.delete(l); };

/** "3/8" in the LCD top line while a list on screen has more than one page; nothing otherwise (and nothing on desktop). */
export function LcdPageCount() {
  const phone = useContext(LcdPhoneContext);
  const label = useSyncExternalStore(subscribe, () => snapshot, () => '');
  if (!phone || !label) return null;
  return <span id="sp16-preview-lcd-page-count" data-section="sp16-preview-lcd-page-count">{label}</span>;
}

function PhoneStepScroll({
  id, className = '', scrollRef, rowSelector, pitch, gap, rowCount, nominal, fill, children, ...rest
}) {
  const shellRef = useRef(null);
  const elRef = useRef(null);
  const barRef = useRef(null);
  const thumbRef = useRef(null);
  const ctlRef = useRef(null);
  const key = useRef(`step-${Math.random().toString(36).slice(2)}`).current;
  const optsRef = useRef({});
  optsRef.current = { rowSelector, pitch, gap, rowCount, nominal, fill };
  const setEl = useCallback((el) => { elRef.current = el; if (scrollRef) scrollRef.current = el; }, [scrollRef]);
  useLayoutEffect(() => {
    const ctl = createStepController({
      shell: shellRef.current, scroller: elRef.current, bar: barRef.current, thumb: thumbRef.current, getOpts: () => optsRef.current,
        onPage: (info) => publishPages(key, info),
    });
    ctlRef.current = ctl;
    return () => { ctl.destroy(); ctlRef.current = null; };
  }, [key]);
  useLayoutEffect(() => { ctlRef.current?.update(); }); // every render: rows, selection or size may have changed
  return (
    <div id={id ? `${id}-step-shell` : undefined} className={`sp16-lcd-step-shell${fill ? ' sp16-lcd-step-fill' : ''}`}
      data-section="sp16-lcd-step-shell" ref={shellRef}>
      <div id={id} className={`${className} sp16-lcd-step-scroller`.trim()} ref={setEl} {...rest}>{children}</div>
      <div id={id ? `${id}-scroll-bar` : undefined} className="sp16-lcd-scroll-bar" data-section="sp16-preview-lcd-scroll-bar"
        aria-hidden="true" ref={barRef} hidden>
        <i className="sp16-lcd-scroll-thumb" ref={thumbRef} />
      </div>
    </div>
  );
}

/** `inert`: stay a plain div on phone too (a list that a stepped parent scrolls for it). */
export default function StepScroll(props) {
  const phone = useContext(LcdPhoneContext);
  if (!phone || props.inert) {
    const {
      scrollRef, rowSelector, pitch, gap, rowCount, nominal, fill, inert, children, ...plain
    } = props;
    return <div ref={scrollRef} {...plain}>{children}</div>;
  }
  return <PhoneStepScroll {...props} />;
}
