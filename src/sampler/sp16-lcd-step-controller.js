// SP-16 preview, phone LCD: the DOM side of the stepped list scroll (see sp16-lcd-scroll.js for the math). One controller per scroll container:
// it sizes the viewport to whole rows, pads the end onto the row grid, drives the position bar and the edge fades, turns a finger drag into
// "follow the finger, then land on a row (short swipe) or a page (fling)", snaps any other scroll (keys, jog, wheel) onto the grid, and keeps the
// selected row in view by whole rows. No React in here; Sp16StepScroll.jsx owns the lifetime.
import {
  endPadding, fadeState, pageInfo, releaseTarget, revealRow, snapScroll, thumbGeometry, viewportHeight, visibleRows,
} from './sp16-lcd-scroll';

const SELECTED = '[data-cursor="1"],[data-focus="1"],[data-sel="1"],[aria-current="true"]';
const SETTLE_MS = 90;
const SLOP_PX = 8;
const GLIDE_MS = 190;
const BAR_W = 3;

const reduceMotion = () => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/**
 * opts (read on every update, so props may change): rowSelector (rows are the matches; default the direct children), pitch + rowCount (lists whose
 * rows are drawn by a window, not as children), nominal (panel pages: no rows, step by this many px), fill (the scroller keeps its own box).
 */
export function createStepController({ shell, scroller, bar, thumb, getOpts, onPage }) {
  let destroyed = false;
  let grid = { pitch: 0, origin: 0, gap: 0, rows: 0 };
  let natural = 0; // content height without the end padding
  let padded = 0; // content height with it
  let drag = null;
  let anim = 0;
  let settleTimer = 0;
  let lastTop = scroller.scrollTop;
  let blockClickUntil = 0;
  let selKey = null;

  const maxTop = () => Math.max(0, scroller.scrollHeight - scroller.clientHeight);
  const scaleY = () => { const h = scroller.offsetHeight; return h > 0 ? scroller.getBoundingClientRect().height / h : 1; };

  function readGrid() {
    const o = getOpts();
    if (o.pitch > 0) return { pitch: o.pitch, origin: 0, gap: o.gap || 0, rows: o.rowCount || 0 };
    if (o.nominal > 0) return { pitch: o.nominal, origin: 0, gap: 0, rows: 0 };
    const rows = o.rowSelector ? [...scroller.querySelectorAll(o.rowSelector)] : [...scroller.children].filter((c) => !c.hasAttribute('data-step-skip'));
    if (!rows.length) return { pitch: 0, origin: 0, gap: 0, rows: 0 };
    const first = rows[0];
    const pitch = rows.length > 1 ? rows[1].offsetTop - first.offsetTop : first.offsetHeight + (parseFloat(getComputedStyle(scroller).rowGap) || 0);
    return { pitch: pitch > 0 ? pitch : first.offsetHeight, origin: first.offsetTop, gap: Math.max(0, pitch - first.offsetHeight), rows: rows.length };
  }

  function paintBar(viewH, contentH) {
    const th = thumbGeometry({ scrollTop: scroller.scrollTop, viewH, contentH, trackH: viewH });
    bar.hidden = !th.visible;
    if (!th.visible) return;
    bar.style.top = `${scroller.offsetTop + scroller.clientTop}px`;
    bar.style.height = `${viewH}px`;
    bar.style.left = `${scroller.offsetLeft + scroller.clientLeft + scroller.clientWidth - BAR_W}px`;
    thumb.style.height = `${th.size}px`;
    thumb.style.transform = `translateY(${th.offset}px)`;
  }

  function paintFade() {
    const f = fadeState({ scrollTop: scroller.scrollTop, max: maxTop() });
    scroller.toggleAttribute('data-fade-top', f.top);
    scroller.toggleAttribute('data-fade-bottom', f.bottom);
  }

  function publish() {
    const viewH = scroller.clientHeight;
    const perPage = visibleRows(viewH, grid.pitch, grid.gap);
    const rows = grid.rows || (grid.pitch > 0 ? Math.round((natural - grid.origin + grid.gap) / grid.pitch) : 0);
    onPage?.(pageInfo({ scrollTop: scroller.scrollTop, max: maxTop(), pitch: grid.pitch, origin: grid.origin, rows, perPage }));
  }

  function selectedRow() {
    const el = scroller.querySelector(SELECTED);
    if (!el) return null;
    const o = getOpts();
    return (o.rowSelector && el.closest(o.rowSelector)) || el;
  }

  function reveal(instant) {
    const row = selectedRow();
    if (!row || !(grid.pitch > 0)) return;
    const s = scaleY();
    const sr = scroller.getBoundingClientRect();
    const rr = row.getBoundingClientRect();
    const rowTop = (rr.top - sr.top) / s + scroller.scrollTop - scroller.clientTop;
    const next = revealRow({
      rowTop, rowBottom: rowTop + rr.height / s, scrollTop: scroller.scrollTop, viewH: scroller.clientHeight, pitch: grid.pitch,
        origin: grid.origin, max: maxTop(),
    });
    if (Math.abs(next - scroller.scrollTop) > 0.5) { if (instant) scroller.scrollTop = next; else glide(next); }
  }

  function update() {
    if (destroyed || !shell.isConnected) return;
    const o = getOpts();
    grid = readGrid();
    if (!o.fill && grid.pitch > 0) scroller.style.height = `${viewportHeight(shell.clientHeight, grid.pitch, grid.gap)}px`;
    else if (!o.fill) scroller.style.height = '';
    scroller.dataset.stepPitch = String(grid.pitch);
    scroller.dataset.stepOrigin = String(grid.origin);
    scroller.style.paddingBottom = '';
    const basePad = parseFloat(getComputedStyle(scroller).paddingBottom) || 0;
    natural = scroller.scrollHeight;
    const pad = grid.pitch > 0 ? endPadding({ contentH: natural, viewH: scroller.clientHeight, pitch: grid.pitch, origin: grid.origin }) : 0;
    if (pad > 0) scroller.style.paddingBottom = `${basePad + pad}px`;
    if (scroller.scrollTop > maxTop()) scroller.scrollTop = maxTop();
    padded = natural + pad;
    paintBar(scroller.clientHeight, padded);
    paintFade();
    publish();
    const row = selectedRow();
    const key = row ? row.id || `row-${[...scroller.children].indexOf(row)}` : null;
    if (key !== selKey) {
      selKey = key;
      if (key) reveal(true);
      paintBar(scroller.clientHeight, padded);
      paintFade();
      publish();
    }
  }

  function settle() {
    settleTimer = 0;
    if (destroyed || drag?.active || anim || !(grid.pitch > 0)) return;
    const top = scroller.scrollTop;
    const dir = Math.sign(top - lastTop);
    const target = snapScroll(top, { pitch: grid.pitch, origin: grid.origin, max: maxTop(), dir });
    if (Math.abs(target - top) > 0.5) scroller.scrollTop = target;
    lastTop = scroller.scrollTop;
  }

  function onScroll() {
    paintBar(scroller.clientHeight, padded);
    paintFade();
    publish();
    if (drag?.active || anim) return;
    clearTimeout(settleTimer);
    settleTimer = setTimeout(settle, SETTLE_MS);
  }

  function cancelAnim() { if (anim) { cancelAnimationFrame(anim); anim = 0; } }

  function glide(target) {
    cancelAnim();
    const from = scroller.scrollTop;
    if (reduceMotion() || Math.abs(target - from) < 1) { scroller.scrollTop = target; lastTop = scroller.scrollTop; return; }
    const t0 = performance.now();
    const step = (now) => {
      const k = Math.min(1, (now - t0) / GLIDE_MS);
      scroller.scrollTop = from + (target - from) * (1 - (1 - k) ** 3);
      if (k < 1) anim = requestAnimationFrame(step);
      else { anim = 0; scroller.scrollTop = target; lastTop = target; }
    };
    anim = requestAnimationFrame(step);
  }

  function onDown(e) {
    if (e.pointerType === 'mouse' || !e.isPrimary) return;
    cancelAnim();
    drag = { id: e.pointerId, y0: e.clientY, top0: scroller.scrollTop, active: false, s: [[e.timeStamp, e.clientY]] };
  }

  function onMove(e) {
    if (!drag || e.pointerId !== drag.id) return;
    const dy = (e.clientY - drag.y0) / scaleY();
    drag.s.push([e.timeStamp, e.clientY]);
    if (drag.s.length > 8) drag.s.shift();
    if (!drag.active) {
      if (Math.abs(dy) < SLOP_PX) return;
      drag.active = true;
      scroller.setAttribute('data-stepping', '1');
    }
    scroller.scrollTop = Math.min(maxTop(), Math.max(0, drag.top0 - dy));
  }

  function onUp(e) {
    if (!drag || e.pointerId !== drag.id) return;
    const d = drag;
    drag = null;
    scroller.removeAttribute('data-stepping');
    if (!d.active) return;
    blockClickUntil = Date.now() + 350;
    const last = d.s[d.s.length - 1];
    const ref = d.s.find((p) => last[0] - p[0] <= 110) || d.s[0];
    const dt = last[0] - ref[0];
    const velocity = dt > 0 ? ((last[1] - ref[1]) / scaleY()) / dt : 0;
    const perPage = visibleRows(scroller.clientHeight, grid.pitch, grid.gap);
    glide(releaseTarget({
      startTop: d.top0, top: scroller.scrollTop, velocity, pitch: grid.pitch, origin: grid.origin, max: maxTop(), pageRows: perPage,
    }));
  }

  function onClickCapture(e) {
    if (Date.now() < blockClickUntil) { e.stopPropagation(); e.preventDefault(); }
  }

  scroller.addEventListener('scroll', onScroll, { passive: true });
  scroller.addEventListener('pointerdown', onDown);
  scroller.addEventListener('pointermove', onMove);
  scroller.addEventListener('pointerup', onUp);
  scroller.addEventListener('pointercancel', onUp);
  scroller.addEventListener('click', onClickCapture, true);
  const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(() => update()) : null;
  ro?.observe(shell);

  return {
    update,
    destroy() {
      destroyed = true;
      clearTimeout(settleTimer);
      cancelAnim();
      ro?.disconnect();
      scroller.removeEventListener('scroll', onScroll);
      scroller.removeEventListener('pointerdown', onDown);
      scroller.removeEventListener('pointermove', onMove);
      scroller.removeEventListener('pointerup', onUp);
      scroller.removeEventListener('pointercancel', onUp);
      scroller.removeEventListener('click', onClickCapture, true);
      onPage?.(null);
    },
  };
}
