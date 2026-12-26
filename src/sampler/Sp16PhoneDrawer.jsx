'use client';

// SP-16 preview, phone layout: the SEQUENCE drawer. The handle follows the finger 1:1 (--drawer-p written straight to the root), a release settles it
// by position and flick speed, a tap toggles it. The state hook stays in Sp16Preview's hook list (useSp16Drawer) so the open flag survives a layout switch.
import { useRef, useState } from 'react';
import ViewSwitch from './ember-ui/ViewSwitch';
import { SR_ONLY } from './sp16-lcd-consts';
import { clamp } from './sp16-preview-ui';

export function useSp16Drawer() {
  const drawerRef = useRef(null); // phone SEQUENCE drawer root (--drawer-p is written straight to it while a finger drags: 1:1, no re-render per move)
  const drawerClickGuard = useRef(false); // a drag that ended on the handle must not also fire the toggle click
  const drawerDrag = useRef(null); // { y0, p0, t0, moved }: the active handle drag
  const [drawerOpen, setDrawerOpen] = useState(false);
  return {
    drawerRef, drawerClickGuard, drawerDrag, drawerOpen, setDrawerOpen,
  };
}

// stepKeys / barKeys / transportKeys are the keys Sp16Preview already builds (shared with the desktop step row).
export default function Sp16PhoneDrawer({
  drawer, phoneBoxes, viewMode, setViewMode, stepMode, flow, stepKeys, barKeys, transportKeys,
}) {
  const {
    drawerRef, drawerClickGuard, drawerDrag, drawerOpen, setDrawerOpen,
  } = drawer;
  // SEQUENCE drawer: the handle follows the finger 1:1 (--drawer-p 0 closed .. 1 open), a release settles it by position and flick speed, a tap toggles it.
  const setDrawerP = (p) => drawerRef.current?.style.setProperty('--drawer-p', String(p));
  const onDrawerDown = (e) => {
    if (e.button != null && e.button !== 0) return;
    drawerClickGuard.current = false;
    drawerDrag.current = { y0: e.clientY, p0: drawerOpen ? 1 : 0, t0: e.timeStamp, samples: [{ y: e.clientY, t: e.timeStamp }], moved: false };
    e.currentTarget.setPointerCapture?.(e.pointerId);
  };
  const onDrawerMove = (e) => {
    const drag = drawerDrag.current;
    if (!drag || !phoneBoxes) return;
    const dy = e.clientY - drag.y0;
    if (!drag.moved && Math.abs(dy) < 4) return;
    if (!drag.moved) { drag.moved = true; drawerRef.current?.setAttribute('data-dragging', '1'); }
    drag.samples.push({ y: e.clientY, t: e.timeStamp }); // recent samples for the release speed (one sample alone is too noisy)
    while (drag.samples.length > 2 && e.timeStamp - drag.samples[0].t > 100) drag.samples.shift();
    setDrawerP(clamp(drag.p0 - dy / phoneBoxes.drawer.travel, 0, 1));
  };
  const onDrawerUp = (e) => {
    const drag = drawerDrag.current;
    drawerDrag.current = null;
    if (!drag || !drag.moved) return; // a tap: onClick toggles
    drawerRef.current?.removeAttribute('data-dragging');
    const p = clamp(drag.p0 - (e.clientY - drag.y0) / phoneBoxes.drawer.travel, 0, 1);
    const s0 = drag.samples[0];
    const v = (e.clientY - s0.y) / Math.max(16, e.timeStamp - s0.t); // px per ms over the last ~100 ms, down is positive
    const flick = Math.abs(v) > 0.5 && Math.abs(e.clientY - drag.y0) > 32; // a short nudge never counts as a flick
    const open = flick ? v < 0 : p > 0.5;
    setDrawerP(open ? 1 : 0);
    setDrawerOpen(open);
    drawerClickGuard.current = true;
  };
  const onDrawerClick = () => {
    if (drawerClickGuard.current) { drawerClickGuard.current = false; return; }
    setDrawerP(drawerOpen ? 0 : 1);
    setDrawerOpen((o) => !o);
  };

  const D = phoneBoxes.drawer;
  return (
    <div
      id="sp16-preview-phone-drawer" ref={drawerRef} role="group" aria-label="Sequence" data-open={drawerOpen ? '1' : '0'}
      style={{ '--drawer-p': drawerOpen ? 1 : 0, '--drawer-peek': `${D.peekH}px`, '--drawer-travel': `${D.travel}px`,
        '--drawer-steps-h': `${D.stepsH}px`, '--drawer-step-key-h': `${D.stepKeyH}px`, '--drawer-handle-h': `${D.handleH}px`,
        '--drawer-bar-h': `${D.barH}px`, '--drawer-gap': `${D.gap}px` }}
    >
      <div id="sp16-preview-phone-drawer-handle-zone">
        <button
          id="sp16-preview-phone-drawer-handle" type="button" aria-expanded={drawerOpen} aria-controls="sp16-preview-phone-drawer-steps"
          onPointerDown={onDrawerDown} onPointerMove={onDrawerMove} onPointerUp={onDrawerUp} onPointerCancel={onDrawerUp} onClick={onDrawerClick}
        >
          <span id="sp16-preview-phone-drawer-grab" aria-hidden="true" />
          <span id="sp16-preview-phone-drawer-label" className="sp16-cap">SEQUENCE</span>
          <span style={SR_ONLY}>{drawerOpen ? 'Close sequence drawer' : 'Open sequence drawer'}</span>
        </button>
        <div id="sp16-preview-phone-drawer-extras">
          <ViewSwitch mode={viewMode} onChange={setViewMode} />
        </div>
      </div>
      <div id="sp16-preview-phone-drawer-steps" role="group"
        aria-label={stepMode === 'scene' && flow.phase === 'scene' ? 'Scenes' : stepMode === 'steps' ? 'Steps' : 'Patterns'}>
        <div id="sp16-preview-phone-step-grid">{stepKeys}</div>
      </div>
      <div id="sp16-preview-phone-bar-row" role="group" aria-label="Length and bars">
        <span id="sp16-preview-length-plate" className="sp16-cap">LENGTH</span>
        {barKeys}
      </div>
      <div id="sp16-preview-phone-transport-bar" role="group" aria-label="Transport">
        {transportKeys}
      </div>
    </div>
  );
}
