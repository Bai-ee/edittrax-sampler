'use client';

// SP-16 preview: the scale and phone-layout state of the unit, and the effect that measures its layer.
import { useEffect, useRef, useState } from 'react';
import { SHELL_PAD } from './sp16-preview-css';
import { UNIT_H, UNIT_W, clamp, layoutKeyFor } from './sp16-preview-ui';

export function useSp16LayoutState() {
  const [scale, setScale] = useState(0.6);
  // 'desktop' = the 1260x760 unit scaled to the layer; 'phone' = the one-screen unit (phoneLayout), 1:1 CSS px, chosen from the layer size
  const [layoutKey, setLayoutKey] = useState('desktop');
  const [phoneDims, setPhoneDims] = useState({ w: 390, h: 640 }); // CSS px of the phone scroll area (the unit is laid out to fill it)
  const phoneScrollRef = useRef(null);
  const shellRef = useRef(null);
  return { scale, setScale, layoutKey, setLayoutKey, phoneDims, setPhoneDims, phoneScrollRef, shellRef };
}

export function useSp16LayoutMeasure({ shellRef, setLayoutKey, phoneScrollRef, setPhoneDims, setScale, layoutKey }) {
  // Desktop: scale the fixed 1260x760 unit to the layer (width and height). Phone: a narrow portrait layer gets the one-screen unit, drawn 1:1 and sized to
  // the phone scroll area (the layer minus the sticky transport bar), so there is no page scroll unless the phone is too short for the minimum sizes.
  useEffect(() => {
    const el = shellRef.current;
    if (!el) return undefined;
    const measure = () => {
      const key = layoutKeyFor(el.clientWidth, el.clientHeight);
      setLayoutKey(key);
      if (key === 'phone') {
        const sc = phoneScrollRef.current;
        const w = sc ? sc.clientWidth : el.clientWidth;
        const h = sc ? sc.clientHeight : el.clientHeight;
        if (w > 0 && h > 0) setPhoneDims((d) => (d.w === w && d.h === h ? d : { w, h }));
        setScale(1);
        return;
      }
      const w = el.clientWidth - SHELL_PAD * 2;
      const h = el.clientHeight - SHELL_PAD * 2;
      if (w > 0 && h > 0) setScale(clamp(Math.min(w / UNIT_W, h / UNIT_H), 0.1, 1.6));
    };
    measure();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null;
    ro?.observe(el);
    if (phoneScrollRef.current) ro?.observe(phoneScrollRef.current);
    window.addEventListener('resize', measure);
    window.addEventListener('orientationchange', measure);
    return () => { ro?.disconnect(); window.removeEventListener('resize', measure); window.removeEventListener('orientationchange', measure); };
  }, [layoutKey]);
}
