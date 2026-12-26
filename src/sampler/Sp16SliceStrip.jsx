'use client';

// SP-16 preview: the SLICE mode strip on the LCD (EMBER: above the dock; CLASSIC: in place of the track parameter row). The current slice number,
// the pad page and the slices of the selected track drawn over its waveform (the player's own decode), the current slice lit, the page's 16 framed.
import React, { useEffect, useRef } from 'react';
import { peaksFor, bufIndex } from './sp16-slice-edit';
import { SLICES_PER_PAGE } from './sp16-slice-mode';
import useElementSize from './useElementSize';
import { SLICE_STRIP_CSS } from './sp16-slice-strip-css.js';
export { SLICE_STRIP_CSS };

export default function Sp16SliceStrip({ v, color = '#e9eaee', phone = false }) {
  const ref = useRef(null);
  const size = useElementSize(ref);
  const { slices, pcm, cur, page } = v;
  useEffect(() => {
    const cv = ref.current;
    if (!cv || !size.w || !size.h) return;
    const dpr = typeof window !== 'undefined' ? Math.min(2, window.devicePixelRatio || 1) : 1;
    cv.width = Math.round(size.w * dpr); cv.height = Math.round(size.h * dpr);
    const g = cv.getContext('2d');
    if (!g) return;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.fillStyle = '#0e0f11'; g.fillRect(0, 0, size.w, size.h);
    if (!slices?.length) return;
    const f0 = slices[0].start;
    const f1 = slices[slices.length - 1].start + slices[slices.length - 1].length;
    const span = Math.max(1, f1 - f0);
    const x = (f) => ((f - f0) / span) * size.w;
    const p0 = page * SLICES_PER_PAGE;
    const p1 = Math.min(slices.length, p0 + SLICES_PER_PAGE) - 1;
    g.fillStyle = 'rgba(233,234,238,.07)'; // the 16 slices on the pads now
    g.fillRect(x(slices[p0].start), 0, x(slices[p1].start + slices[p1].length) - x(slices[p0].start), size.h);
    if (cur >= 0 && slices[cur]) { g.fillStyle = 'rgba(255,210,74,.28)'; g.fillRect(x(slices[cur].start), 0,
      Math.max(1, x(slices[cur].start + slices[cur].length) - x(slices[cur].start)), size.h); }
    if (pcm) {
      const cols = Math.max(1, size.w);
      const { min, max } = peaksFor(pcm.channels[0], bufIndex(f0, pcm.fileRate, pcm.sampleRate), bufIndex(f1, pcm.fileRate, pcm.sampleRate), cols);
      const mid = size.h / 2;
      g.fillStyle = color;
      for (let i = 0; i < cols; i += 1) { const top = mid - max[i] * mid; g.fillRect(i, top, 1, Math.max(1, (max[i] - min[i]) * mid)); }
    }
    g.fillStyle = 'rgba(255,255,255,.5)';
    for (const s of slices) g.fillRect(Math.round(x(s.start)), 0, 1, size.h);
  }, [size, slices, pcm, cur, page, color]);
  return (
    <div id="sp16-slice-strip" data-layout={phone ? 'phone' : 'desktop'}>
      <div id="sp16-slice-strip-readout">
        <span id="sp16-slice-strip-label">SLICE</span>
        <span id="sp16-slice-strip-number">{v.text}</span>
        <span id="sp16-slice-strip-page">{v.pageText}</span>
      </div>
      <div id="sp16-slice-strip-wave-box"><canvas id="sp16-slice-strip-wave" ref={ref} aria-label={`Track ${v.track + 1} slices, slice ${v.text}`} /></div>
    </div>
  );
}

