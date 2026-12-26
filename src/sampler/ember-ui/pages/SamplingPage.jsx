'use client';

// SP-16 preview, EMBER view: SAMPLING/EDIT (TRACK MENU > SAMPLING/EDIT). The pad's sample as a waveform with its play region (START, LOOP START,
// END = START + LENGTH) and its slice grid. REGION mode drags the three markers, SLICE mode drags the slice points; a tap on the wave plays the
// slice under it; dragging the background pans a zoomed view. Under the wave: one cell per slice (tap = select and play) and the tools.
// State and actions: useEmberSampling (`s`); every change is one op of the shared edit list.
import React, {
  useCallback, useEffect, useRef, useState,
} from 'react';
import { EmberIcon } from '../ember-icons';
import { peaksFor, bufIndex, framesText } from '../../sp16-slice-edit';
import { middleEllipsis } from '../../sp16-preview-ui';
import useElementSize from '../../useElementSize';
import { FONT } from '../../sp16-css-tokens';

const PAGE = 16; // slice cells per row page
const STATUS_TEXT = { none: 'NO SAMPLE ON THIS TRACK', idle: 'LOADING SAMPLE', loading: 'LOADING SAMPLE', missing: 'SAMPLE NOT FOUND',
  failed: 'SAMPLE DOES NOT DECODE' };

/** The waveform with its draggable markers. `id` lets the CLASSIC TRACK EDIT page draw the same canvas under its own id. */
export function WaveCanvas({
  sampling, phone, color, id = 'sp16-ember-sampling-wave',
}) {
  const ref = useRef(null);
  const size = useElementSize(ref);
  const [draft, setDraft] = useState(null); // { kind: 'start' | 'loop' | 'end' | 'point', i, frame } while a marker is dragged
  const gesture = useRef(null);
  const { v0, v1 } = sampling.view;
  const span = Math.max(1, v1 - v0);
  const xOf = useCallback((f) => ((f - v0) / span) * size.w, [v0, span, size.w]);
  const frameOf = useCallback((x) => v0 + (x / Math.max(1, size.w)) * span, [v0, span, size.w]);

  // markers as drawn (a drag shows its draft position)
  const r = sampling.region;
  const at = (kind, base, i) => (draft && draft.kind === kind && (kind !== 'point' || draft.i === i) ? draft.frame : base);
  const marks = r ? { start: at('start', r.start), loop: at('loop', r.loopStart), end: at('end', r.end) } : null;
  const points = sampling.grid.points.map((p, i) => at('point', p, i));

  useEffect(() => {
    const cv = ref.current;
    if (!cv || !size.w || !size.h) return;
    const dpr = typeof window !== 'undefined' ? Math.min(2, window.devicePixelRatio || 1) : 1;
    cv.width = Math.round(size.w * dpr); cv.height = Math.round(size.h * dpr);
    const g = cv.getContext('2d');
    if (!g) return;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.fillStyle = '#0e0f11'; g.fillRect(0, 0, size.w, size.h);
    const mid = size.h / 2;
    if (marks) { // the play region
      g.fillStyle = 'rgba(233,234,238,.07)';
      g.fillRect(xOf(marks.start), 0, xOf(marks.end) - xOf(marks.start), size.h);
    }
    if (points.length >= 2 && sampling.sel < points.length - 1) { // the selected slice
      g.fillStyle = 'rgba(255,210,74,.16)';
      g.fillRect(xOf(points[sampling.sel]), 0, xOf(points[sampling.sel + 1]) - xOf(points[sampling.sel]), size.h);
    }
    if (sampling.pcm) {
      const cols = Math.max(1, Math.round(size.w));
      const i0 = bufIndex(v0, sampling.pcm.fileRate, sampling.pcm.sampleRate);
      const i1 = bufIndex(v1, sampling.pcm.fileRate, sampling.pcm.sampleRate);
      const pk = peaksFor(sampling.pcm.channels[0], i0, i1, cols);
      for (let x = 0; x < cols; x += 1) {
        const f = v0 + ((x + 0.5) / cols) * span;
        const inside = marks && f >= marks.start && f < marks.end;
        g.fillStyle = inside ? '#e9eaee' : '#5c5f67';
        const top = mid - pk.max[x] * (mid - 2);
        const bot = mid - pk.min[x] * (mid - 2);
        g.fillRect(x, top, 1, Math.max(1, bot - top));
      }
    }
    g.font = `700 ${phone ? 10 : 8}px ${FONT}`;
    g.textBaseline = 'bottom';
    points.forEach((p, i) => { // slice lines, numbered
      const x = Math.round(xOf(p)) + 0.5;
      if (x < -1 || x > size.w + 1) return;
      g.strokeStyle = sampling.mode === 'slice' ? color : 'rgba(141,144,153,.8)'; g.lineWidth = 1;
      g.beginPath(); g.moveTo(x, 0); g.lineTo(x, size.h); g.stroke();
      if (i < points.length - 1) { g.fillStyle = '#b8bbc3'; g.fillText(String(i + 1), x + 3, size.h - 2); }
      if (sampling.mode === 'slice') { g.fillStyle = color; g.fillRect(x - 3, 0, 6, phone ? 12 : 8); }
    });
    if (marks) { // START and END (white tabs), LOOP START (yellow)
      const line = (f, col, label, top) => {
        const x = Math.round(xOf(f)) + 0.5;
        if (x < -1 || x > size.w + 1) return;
        g.strokeStyle = col; g.lineWidth = sampling.mode === 'region' ? 2 : 1;
        g.beginPath(); g.moveTo(x, 0); g.lineTo(x, size.h); g.stroke();
        if (sampling.mode !== 'region') return;
        const tw = phone ? 14 : 10;
        const th = phone ? 14 : 10;
        const tx = label === 'E' ? x - tw : x;
        g.fillStyle = col; g.fillRect(tx, top, tw, th);
        g.fillStyle = '#0e0f11'; g.textBaseline = 'middle'; g.fillText(label, tx + (phone ? 3 : 2), top + th / 2 + 1); g.textBaseline = 'bottom';
      };
      line(marks.start, '#ffffff', 'S', 0);
      line(marks.end, '#ffffff', 'E', 0);
      line(marks.loop, '#ffd24a', 'L', phone ? 16 : 12);
    }
  });

  const tol = phone ? 16 : 8;
  const onDown = (e) => {
    if (!sampling.canEdit || !size.w) return;
    const box = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - box.left;
    const y = e.clientY - box.top;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    let hit = null;
    if (sampling.mode === 'region' && marks) {
      // START / END win a tie; LOOP START is taken on its own tab row (it often sits on START)
      const loopRow = y >= (phone ? 16 : 12) && y <= (phone ? 30 : 22);
      for (const kind of loopRow ? ['loop', 'start', 'end'] : ['start', 'end',
        'loop']) { const d = Math.abs(xOf(marks[kind]) - x); if (d <= tol && (!hit || d < hit.d)) hit = { kind, d }; }
    } else if (sampling.mode === 'slice') {
      points.forEach((p, i) => { const d = Math.abs(xOf(p) - x); if (d <= tol && (!hit || d < hit.d)) hit = { kind: 'point', i, d }; });
    }
    if (hit) { gesture.current = { kind: hit.kind, i: hit.i }; setDraft({ kind: hit.kind, i: hit.i, frame: frameOf(x) }); return; }
    gesture.current = { kind: 'tap', x0: x, moved: false, c0: (v0 + v1) / 2 };
  };
  const onMove = (e) => {
    const gst = gesture.current;
    if (!gst) return;
    const x = e.clientX - e.currentTarget.getBoundingClientRect().left;
    if (gst.kind === 'tap') {
      if (Math.abs(x - gst.x0) > 4) gst.moved = true;
      if (gst.moved && sampling.zoom > 0) sampling.pan(gst.c0 - ((x - gst.x0) / size.w) * span);
      return;
    }
    setDraft({ kind: gst.kind, i: gst.i, frame: Math.round(Math.min(sampling.total, Math.max(0, frameOf(x)))) });
  };
  const onUp = (e) => {
    const gst = gesture.current;
    gesture.current = null;
    if (!gst) return;
    const x = e.clientX - e.currentTarget.getBoundingClientRect().left;
    if (gst.kind === 'tap') { if (!gst.moved) sampling.tapFrame(frameOf(x)); return; }
    const frame = Math.round(Math.min(sampling.total, Math.max(0, frameOf(x))));
    setDraft(null);
    if (gst.kind === 'point') sampling.movePointTo(gst.i, frame); else sampling.setMarker(gst.kind, frame);
  };
  return (
    <canvas
      id={id} ref={ref} data-mode={sampling.mode} data-start={r ? r.start : ''} data-loop={r ? r.loopStart : ''} data-end={r ? r.end : ''}
      data-slices={sampling.slices} data-total={sampling.total} data-sample-status={sampling.sampleStatus} data-sample-key={sampling.key || ''}
      onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={() => { gesture.current = null; setDraft(null); }}
    />
  );
}

export default function SamplingPage({
  sampling, tools, track, face, phone, auditionState, onStop,
}) {
  const color = face?.hasSample ? face.base : '#8d9099';
  const page = Math.floor(sampling.sel / PAGE);
  const cells = Array.from({ length: Math.min(PAGE, Math.max(0, sampling.slices - page * PAGE)) }, (_, k) => page * PAGE + k);
  const playing = auditionState.status === 'playing' ? auditionState.key : null;
  const rate = sampling.pcm?.fileRate;
  const statusText = sampling.pcm ? '' : STATUS_TEXT[sampling.sampleStatus] || 'LOADING SAMPLE';
  const tool = (id, label, onClick, o = {}) => (
    <button key={id} id={`sp16-ember-sampling-${id}`} type="button" className="sp16-ember-sample-btn" disabled={o.disabled ?? !sampling.canEdit}
      aria-pressed={o.pressed} onClick={onClick}>{label}</button>
  );
  return (
    <div id="sp16-ember-sampling" className="sp16-ember-sample-page" style={{ '--track': color }}>
      <div id="sp16-ember-sampling-head">
        <EmberIcon name="sampling-edit" className="sp16-ember-sample-head-ico" />
        <span id="sp16-ember-sampling-title">{`TRACK ${track + 1}`}</span>
        <span id="sp16-ember-sampling-name">{sampling.name ? middleEllipsis(sampling.name, phone ? 22 : 34) : '--'}</span>
        <span id="sp16-ember-sampling-len">{sampling.region && rate ? framesText(sampling.region.length, rate) : ''}</span>
        <span id="sp16-ember-sampling-head-tools">
          {tools && tool('copy', 'COPY', tools.copy, { disabled: !sampling.name })}
          {tools && tool('paste', tools.clip ? `PASTE T${tools.clip.from + 1}` : 'PASTE', tools.paste, { disabled: !tools.clip })}
        </span>
      </div>
      <div id="sp16-ember-sampling-wave-shell">
        <WaveCanvas sampling={sampling} phone={phone} color={color} />
        {statusText && <div id="sp16-ember-sampling-status">{statusText}</div>}
      </div>
      <div id="sp16-ember-sampling-slices" data-count={sampling.slices}>
        {sampling.slices ? cells.map((k) => (
          <button
            key={k} id={`sp16-ember-sampling-slice-${k + 1}`} type="button" className="sp16-ember-sampling-slice"
              data-sel={k === sampling.sel ? '1' : undefined}
            data-playing={playing === `slice-${k}` ? '1' : undefined} onClick={() => sampling.playSlice(k)}
          >
            {k + 1}
          </button>
        )) : <span id="sp16-ember-sampling-noslices">{sampling.canEdit ? 'NO SLICES: ONE REGION' : ''}</span>}
      </div>
      <div id="sp16-ember-sampling-tools">
        <span id="sp16-ember-sampling-mode" role="group">
          {tool('mode-region', 'REGION', () => sampling.setMode('region'), { pressed: sampling.mode === 'region' ? 'true' : 'false', disabled: false })}
          {tool('mode-slice', 'SLICE', () => sampling.setMode('slice'), { pressed: sampling.mode === 'slice' ? 'true' : 'false', disabled: false })}
        </span>
        {tool('add', 'ADD', sampling.addSlice)}
        {tool('delete', 'DELETE', sampling.removeSlice, { disabled: !sampling.canEdit || !sampling.slices })}
        {tool('divide', `DIVIDE ${sampling.divide}`, () => sampling.cycleDivide(1), { disabled: false })}
        {tool('equal', 'EQUAL', sampling.equal)}
        {tool('transient', 'TRANSIENT', sampling.transient)}
        {tool('clear', 'CLEAR', sampling.clearSlices, { disabled: !sampling.canEdit || !sampling.slices })}
        {tools && tool('chop', 'CHOP', tools.chop, { disabled: !sampling.canEdit || sampling.slices < 2 })}
        {tools && tool('normalize', 'NORM', tools.normalize, { disabled: !sampling.pcm })}
        <span id="sp16-ember-sampling-zoom" role="group">
          {tool('zoom-out', 'ZOOM -', () => sampling.zoomBy(-1), { disabled: !sampling.total || sampling.zoom === 0 })}
          {tool('zoom-in', 'ZOOM +', () => sampling.zoomBy(1), { disabled: !sampling.total || sampling.zoom >= 12 })}
        </span>
        {tool('play', playing ? 'STOP' : 'PLAY', () => (playing ? onStop() : sampling.playSlice()), { disabled: !sampling.pcm })}
      </div>
    </div>
  );
}
