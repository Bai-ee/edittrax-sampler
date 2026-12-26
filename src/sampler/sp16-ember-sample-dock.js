// SP-16 preview, EMBER BROWSE and SAMPLING/EDIT: the six dock cells (knobs 1-6). Pure: built from the page state (useEmberBrowse /
// useEmberSampling); every `turn(delta)` calls one of their actions, which end in the shared edit list.

const DASH = '--';
const cell = (id, label, short, text, turn = null, ratio = null) => ({
  id, label, short, text, ratio, lockable: false, turn,
});
const blank = (page, i) => cell(`${page}-knob-${i}`, DASH, DASH, DASH);
const ratioOf = (v, lo, hi) => (hi > lo ? Math.min(1, Math.max(0, (v - lo) / (hi - lo))) : null);

/** BROWSE: 1 LIST (the focus, like the selector), 2 AUTO PREVIEW. */
export function browseDock(b) {
  const n = b?.rows?.length || 0;
  return [
    cell('browse-knob-1', 'LIST', 'LIST', n ? `${b.focus + 1}/${n}` : DASH, n ? (d) => b.move(d) : null, n > 1 ? b.focus / (n - 1) : null),
    cell('browse-knob-2', 'AUTO PREVIEW', 'AUTO', b ? (b.auto ? 'ON' : 'OFF') : DASH, b ? () => b.setAuto(!b.auto) : null),
    blank('browse', 3), blank('browse', 4), blank('browse', 5), blank('browse', 6),
  ];
}

/**
 * SAMPLING/EDIT: 1 START, 2 LOOP START, 3 LENGTH (file frames; a detent = 1/256 of the visible span, SHIFT finer), 4 LOOP (the PLAYBACK LOOP switch,
 * `onLoop`), 5 SLICE (selects and plays a slice), 6 ZOOM.
 */
export function samplingDock(s, { onLoop } = {}) {
  const r = s?.region;
  const live = !!s?.canEdit;
  const t = s?.total || 0;
  const loop = s?.pad?.bLoop;
  return [
    cell('sampling-knob-1', 'START', 'START', r ? String(r.start) : DASH, live ? (d) => s.nudge('start', d) : null, r ? ratioOf(r.start, 0, t) : null),
    cell('sampling-knob-2', 'LOOP START', 'LP START', r ? String(r.loopStart) : DASH, live ? (d) => s.nudge('loop', d) : null,
      r ? ratioOf(r.loopStart, r.start, r.end) : null),
    cell('sampling-knob-3', 'LENGTH', 'LENGTH', r ? String(r.length) : DASH, live ? (d) => s.nudge('end', d) : null, r ? ratioOf(r.length, 0, t) : null),
    cell('sampling-knob-4', 'LOOP', 'LOOP', typeof loop === 'boolean' ? (loop ? 'ON' : 'OFF') : DASH,
      typeof loop === 'boolean' && onLoop ? () => onLoop(!loop) : null),
    cell('sampling-knob-5', 'SLICE', 'SLICE', s?.slices ? `${s.sel + 1}/${s.slices}` : DASH, s?.slices ? (d) => s.selectSlice(d) : null,
      s?.slices > 1 ? s.sel / (s.slices - 1) : null),
    cell('sampling-knob-6', 'ZOOM', 'ZOOM', t ? `X${2 ** s.zoom}` : DASH, t ? (d) => s.zoomBy(d) : null, t ? s.zoom / 12 : null),
  ];
}
