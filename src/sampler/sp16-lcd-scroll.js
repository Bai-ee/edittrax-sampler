// SP-16 preview, phone LCD: pure helpers of the stepped list scroll (no React, no DOM). The unit's lists move by whole rows like the jog:
// a short swipe lands on the nearest row, a fling moves one page, and the viewport always shows whole rows so the end of the list is on a row too.
// A grid is { pitch, origin }: row i starts at origin + i * pitch inside the scroll content. `max` is the largest scrollTop.

const num = (v, d = 0) => (Number.isFinite(v) ? v : d);
const clampTo = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

export const PHONE_ROW_H = 36; // CSS px: one row of a phone LCD list (classic and EMBER); windowed lists draw their rows at this pitch
const FLING_V = 0.6; // px per ms: a release faster than this moves a page instead of landing on the nearest row
const MIN_THUMB_PX = 14;

/** Whole rows that fit in `availH` when rows repeat every `pitch` and the last row has no trailing gap (`gap` = pitch - row height). At least 1. */
export function visibleRows(availH, pitch, gap = 0) {
  if (!(pitch > 0)) return 1;
  return Math.max(1, Math.floor((num(availH) + gap) / pitch));
}

/** Viewport height that shows exactly `visibleRows` rows. When even one row does not fit, the available height is kept. */
export function viewportHeight(availH, pitch, gap = 0) {
  if (!(pitch > 0) || availH < pitch - gap) return Math.max(0, num(availH));
  return visibleRows(availH, pitch, gap) * pitch - gap;
}

/** Bottom padding that puts the largest scrollTop on the row grid (the last page then ends on a row, not between two). */
export function endPadding({ contentH, viewH, pitch, origin = 0 }) {
  if (!(pitch > 0) || contentH <= viewH) return 0;
  const over = contentH - viewH - origin;
  const rem = ((over % pitch) + pitch) % pitch;
  return rem === 0 ? 0 : Math.ceil(pitch - rem);
}

/**
 * Snap a scrollTop to the row grid. dir 0: nearest row; dir > 0 (moving down): next row at or after; dir < 0 (moving up): row at or before.
 * Always inside [0, max]; the end of the list (`max`) counts as a row start.
 */
export function snapScroll(top, { pitch, origin = 0, max = 0, dir = 0 }) {
  const hi = Math.max(0, num(max));
  if (!(pitch > 0)) return clampTo(num(top), 0, hi);
  const f = (num(top) - origin) / pitch;
  const eps = 1e-6;
  let i;
  if (dir > 0) i = Math.ceil(f - eps);
  else if (dir < 0) i = Math.floor(f + eps);
  else i = Math.round(f);
  const snapped = origin + i * pitch;
  if (snapped <= 0) return 0;
  return snapped >= hi ? hi : Math.round(snapped * 1000) / 1000;
}

/**
 * Where a release lands. `startTop` is scrollTop at touch-down, `top` where the finger left it, `velocity` px per ms in finger direction
 * (negative = finger moved up = list moves down). Slow: nearest row to `top`. Fast: one page from the row the gesture started on.
 */
export function releaseTarget({ startTop, top, velocity = 0, pitch, origin = 0, max, pageRows = 1 }) {
  const grid = { pitch, origin, max };
  if (Math.abs(velocity) >= FLING_V) {
    const dir = velocity < 0 ? 1 : -1;
    const from = snapScroll(startTop, grid);
    return snapScroll(from + dir * Math.max(1, pageRows) * pitch, grid);
  }
  return snapScroll(top, grid);
}

/** Smallest change that brings a row fully into the viewport, landing on the grid. Returns the new scrollTop (unchanged when already inside). */
export function revealRow({ rowTop, rowBottom, scrollTop, viewH, pitch, origin = 0, max }) {
  const grid = { pitch, origin, max };
  if (rowTop < scrollTop) return snapScroll(rowTop, { ...grid, dir: -1 });
  if (rowBottom > scrollTop + viewH) return snapScroll(rowBottom - viewH, { ...grid, dir: 1 });
  return scrollTop;
}

/** { page (1-based), pages } of a list: pages of `visibleRows` rows; the last page is the one at the end of the scroll. */
export function pageInfo({ scrollTop, max, pitch, origin = 0, rows, perPage }) {
  const k = Math.max(1, perPage || 1);
  const pages = Math.max(1, Math.ceil(num(rows) / k));
  if (pages === 1) return { page: 1, pages };
  if (scrollTop >= max - 0.5) return { page: pages, pages };
  const topRow = pitch > 0 ? Math.round((scrollTop - origin) / pitch) : 0;
  return { page: clampTo(Math.floor(Math.max(0, topRow) / k) + 1, 1, pages), pages };
}

/** "3/8", or '' when everything fits on one page. */
export function pageLabel({ page, pages }) {
  return pages > 1 ? `${page}/${pages}` : '';
}

/** Position indicator: thumb size and offset (px) inside a track of `trackH`, sized to the visible fraction. Hidden when the content fits. */
export function thumbGeometry({ scrollTop, viewH, contentH, trackH }) {
  if (!(contentH > viewH + 0.5) || !(trackH > 0)) return { visible: false, size: 0, offset: 0 };
  const size = clampTo((viewH / contentH) * trackH, Math.min(MIN_THUMB_PX, trackH), trackH);
  const max = contentH - viewH;
  const frac = max > 0 ? clampTo(scrollTop / max, 0, 1) : 0;
  return { visible: true, size: Math.round(size * 100) / 100, offset: Math.round(frac * (trackH - size) * 100) / 100 };
}

/** Edge fades: only toward a side that has more content. */
export function fadeState({ scrollTop, max }) {
  return { top: scrollTop > 0.5, bottom: scrollTop < num(max) - 0.5 };
}
