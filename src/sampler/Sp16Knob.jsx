'use client';

// SP-16 preview: the drag knob and the knurled encoder drawn on the unit's front panel.
import { useRef, useState } from 'react';
import {
  boxStyle, fmtPercent, knobAngle, knobDrag, knobWheel,
} from './sp16-preview-ui';

export const KNOB_DEFAULTS = {
  mainOut: 0.8, drive: 0, lpCut: 1, lpRes: 0, hpCut: 0,
};

// A drag / wheel knob, value 0..1. Vertical drag (or the wheel) turns it; a quick second tap resets it. Touch-safe (touch-action:none).
export function Knob({
  id, box, label, value, def, ring = false, labelAbove = false, fmt, onChange, onOsd,
}) {
  const [v, setV] = useState(value);
  const vRef = useRef(value);
  const drag = useRef(null);
  const lastTap = useRef(0);
  const apply = (nv) => {
    vRef.current = nv; setV(nv); onChange(nv); onOsd?.(fmt ? fmt(nv) : fmtPercent(nv));
  };
  return (
    <div
      id={id} className="sp16-knob" data-ring={ring ? '1' : undefined} data-label={labelAbove ? 'above' : undefined} role="slider" tabIndex={0}
      aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(v * 100)}
      style={boxStyle(box)}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture?.(e.pointerId);
        drag.current = { y: e.clientY, v: vRef.current, moved: false };
      }}
      onPointerMove={(e) => {
        const gesture = drag.current;
        if (!gesture) return;
        const dy = gesture.y - e.clientY;
        if (Math.abs(dy) > 2) gesture.moved = true;
        if (gesture.moved) apply(knobDrag(gesture.v, dy));
      }}
      onPointerUp={() => {
        const gesture = drag.current;
        drag.current = null;
        if (!gesture || gesture.moved) return;
        const now = Date.now();
        if (now - lastTap.current < 320) { lastTap.current = 0; apply(def); } else lastTap.current = now;
      }}
      onPointerCancel={() => { drag.current = null; }}
      onWheel={(e) => apply(knobWheel(vRef.current, e.deltaY))}
      onKeyDown={(e) => {
        if (e.key === 'ArrowUp' || e.key === 'ArrowRight') { e.preventDefault(); apply(knobWheel(vRef.current, -1)); }
        if (e.key === 'ArrowDown' || e.key === 'ArrowLeft') { e.preventDefault(); apply(knobWheel(vRef.current, 1)); }
      }}
    >
      <div className="sp16-knob-dial" style={{ transform: `rotate(${knobAngle(v)}deg)` }}><i className="sp16-knob-notch" /></div>
      <span className="sp16-cap sp16-knob-label">{label}</span>
    </div>
  );
}

// A knurled encoder: turning (vertical drag, wheel) emits whole steps; a tap without turning is a press.
export function Encoder({
  id, box, onDelta, onPress,
}) {
  const [angle, setAngle] = useState(0);
  const drag = useRef(null);
  const turn = (steps) => { setAngle((a) => a + steps * 28); onDelta?.(steps); };
  return (
    <div
      id={id} className="sp16-encoder" role="button" tabIndex={0} style={boxStyle(box)}
      onPointerDown={(e) => { e.currentTarget.setPointerCapture?.(e.pointerId); drag.current = { y: e.clientY, acc: 0, moved: false }; }}
      onPointerMove={(e) => {
        const gesture = drag.current;
        if (!gesture) return;
        const total = gesture.y - e.clientY;
        const steps = Math.trunc(total / 14) - gesture.acc;
        if (Math.abs(total) > 3) gesture.moved = true;
        if (steps) { gesture.acc += steps; turn(-steps); }
      }}
      onPointerUp={() => { const gesture = drag.current; drag.current = null; if (gesture && !gesture.moved) onPress?.(); }}
      onPointerCancel={() => { drag.current = null; }}
      onWheel={(e) => turn(Math.sign(e.deltaY))}
      onKeyDown={(e) => {
        if (e.altKey) return; // Alt+Arrow reorders the selected FOLDERS slot (window handler)
        if (e.key === 'ArrowDown' || e.key === 'ArrowRight') { e.preventDefault(); turn(1); }
        if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') { e.preventDefault(); turn(-1); }
        if (e.key === 'Enter') { e.preventDefault(); onPress?.(); }
      }}
    >
      <div className="sp16-encoder-cap" style={{ transform: `rotate(${angle}deg)` }}><i className="sp16-encoder-dot" /></div>
    </div>
  );
}
