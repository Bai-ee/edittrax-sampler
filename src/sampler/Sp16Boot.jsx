'use client';

// SP-16 boot (loading) sequence. Mounted once inside the LCD (#sp16-preview-lcd). While the project loads it shows the EditTrax loading
// screen on the LCD, keeps the unit dark, and lights every pad / key in a bottom-left to top-right sweep. At READY the unit settles to
// its live look and the overlay leaves the DOM. Plays once per page session; a tap skips; reduced motion = no sweep, a simple fade; a failed
// or absent load never plays it (the unit's own error state shows). Timing and state rules live in sp16-boot.js (unit-tested).
import React, { memo, useLayoutEffect, useRef, useState } from 'react';
import { BOOT_CSS, CASCADE_TARGETS } from './sp16-boot-css';
import {
  FADE_MS, ABORT_FADE_MS, READY_HOLD_MS, SWEEP_MS, shouldPlayBoot, markBootPlayed, parseSampleProgress, realProgress, bootDecision,
  barValue, canShowReady, cascadeDelays, buildDateLabel,
} from './sp16-boot';

const TICK_MS = 80;
const BUILD_DATE = process.env.NEXT_PUBLIC_BUILD_DATE || buildDateLabel(); // no build stamp in the repo: falls back to the day the page was served
const MIN_TEXT_PX = 11;

// One run per page session, kept outside the component: the unit remounts when the layout flips between desktop and phone (the stage moves
// parent), and the sequence must carry on, not restart or end.
const run = { t0: 0, over: false, prev: 0, readyAt: 0 };

const reducedMotion = () => { try { return !!globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches; } catch { return false; } };
const session = () => { try { return globalThis.sessionStorage; } catch { return null; } };

// props: the unit's own load state (lock: checking|open|locked|off, listBusy, loadMsg, loaded: project parsed, sampleText: "SAMPLES d/t" or null)
function Sp16Boot({ lock, listBusy, loadMsg, loaded, sampleText }) {
  const [phase, setPhase] = useState('init'); // init (undecided) | on | gone
  const rootRef = useRef(null);
  const barRef = useRef(null);
  const inRef = useRef(null);
  inRef.current = { lock, listBusy, loadMsg, loaded, samples: parseSampleProgress(sampleText) };

  // Decide before the first paint whether the sequence plays at all.
  useLayoutEffect(() => { setPhase(!run.over && shouldPlayBoot(session()) ? 'on' : 'gone'); }, []);

  useLayoutEffect(() => {
    if (phase !== 'on') return undefined;
    const root = rootRef.current;
    const shell = root?.closest('#sp16-preview-shell');
    const unit = root?.closest('#sp16-preview-unit');
    const lcd = root?.parentElement;
    if (!root || !shell || !unit || !lcd) { setPhase('gone'); return undefined; }
    const reduced = reducedMotion();
    root.dataset.reduced = reduced ? '1' : '0';
    shell.setAttribute('data-boot', 'on');

    // Layout: desktop = the 800x480 design scaled to the LCD (text kept at 11 CSS px or more on screen); phone = native.
    const measure = () => {
      const phone = unit.dataset.layout === 'phone';
      root.dataset.layout = phone ? 'phone' : 'desktop';
      if (phone) return;
      const s = Math.min(root.offsetWidth / 800, root.offsetHeight / 480) || 0.55;
      const eff = s * (parseFloat(unit.dataset.scale) || 1); // design px -> screen px
      root.style.setProperty('--boot-s', s.toFixed(4));
      root.style.setProperty('--boot-k', String(Math.min(2.4, Math.max(1, MIN_TEXT_PX / (18 * eff))).toFixed(3)));
    };
    measure();
    const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(measure) : null;
    ro?.observe(lcd);
    ro?.observe(unit);

    // Cascade: stamp every target once, ordered bottom-left to top-right.
    const stamped = [];
    if (!reduced) {
      const els = [...shell.querySelectorAll(CASCADE_TARGETS)];
      const rects = els.map((el) => { const r = el.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; });
      const delays = cascadeDelays(rects, SWEEP_MS);
      const late = run.t0 ? performance.now() - run.t0 : 0; // a remount joins the sweep where it is
      els.forEach((el, i) => { el.style.setProperty('--boot-delay', `${delays[i] - late}ms`); el.setAttribute('data-boot-fx', ''); stamped.push(el); });
    }

    if (!run.t0) run.t0 = performance.now();
    const t0 = run.t0;
    let over = false;
    let sig = '';
    let sigAt = performance.now(); // when the load state last changed (the idle rule counts from here, not from the boot start)
    const timers = [];
    const unstamp = () => stamped.forEach((el) => { el.removeAttribute('data-boot-fx'); el.style.removeProperty('--boot-delay'); });
    const hide = (ms, played) => {
      if (over) return;
      over = true;
      run.over = true;
      clearInterval(iv);
      window.removeEventListener('pointerdown', onTap, true);
      if (played) markBootPlayed(session());
      root.dataset.fade = ms === ABORT_FADE_MS ? 'fast' : 'normal';
      shell.setAttribute('data-boot', 'ready');
      root.dataset.phase = 'fade';
      timers.push(setTimeout(() => {
        shell.removeAttribute('data-boot');
        unstamp();
        setPhase('gone');
      }, ms + 60));
    };
    const showReady = () => {
      if (run.readyAt) return;
      run.readyAt = performance.now();
      root.dataset.status = 'ready';
      if (barRef.current) barRef.current.style.transform = 'scaleX(1)';
    };
    function onTap() { // any tap skips straight to ready
      if (over) return;
      showReady();
      hide(FADE_MS, true);
    }
    window.addEventListener('pointerdown', onTap, true);

    const tick = () => {
      if (over) return;
      const now = performance.now();
      const elapsed = now - t0;
      const inp = inRef.current;
      const nowSig = `${inp.lock}|${inp.listBusy}|${inp.loadMsg}|${inp.loaded}`;
      if (nowSig !== sig) { sig = nowSig; sigAt = now; }
      const decision = bootDecision({ ...inp, elapsedMs: elapsed, quietMs: now - sigAt });
      if (decision === 'abort') { hide(ABORT_FADE_MS, false); return; }
      if (run.readyAt) { if (now - run.readyAt >= READY_HOLD_MS) hide(FADE_MS, true); return; }
      const done = canShowReady(decision, elapsed);
      run.prev = barValue({ real: realProgress(inp), elapsedMs: elapsed, prev: run.prev, finished: done });
      if (barRef.current) barRef.current.style.transform = `scaleX(${run.prev.toFixed(3)})`;
      if (done) showReady();
    };
    if (run.readyAt) { root.dataset.status = 'ready'; if (barRef.current) barRef.current.style.transform = 'scaleX(1)'; } else if (barRef.current) barRef.current.style.transform = `scaleX(${run.prev.toFixed(3)})`;
    const iv = setInterval(tick, TICK_MS);
    tick();

    return () => {
      over = true;
      clearInterval(iv);
      timers.forEach(clearTimeout);
      window.removeEventListener('pointerdown', onTap, true);
      ro?.disconnect();
      shell.removeAttribute('data-boot');
      unstamp();
    };
  }, [phase]);

  if (phase !== 'on') return null;
  return (
    <div id="sp16-boot-overlay" ref={rootRef} data-section="sp16-boot" data-status="loading" role="status" aria-label="Loading project">
      <style id="sp16-boot-styles">{BOOT_CSS}</style>
      <div id="sp16-boot-stage">
        <div id="sp16-boot-brand-row">
        </div>
        <div id="sp16-boot-sub">EDITION FOR THE SP-16</div>
        <div id="sp16-boot-small-print">Virtual edition. Close to the real unit, not exact.</div>
        <div id="sp16-boot-status"><span id="sp16-boot-status-loading">LOADING PROJECT</span><span id="sp16-boot-status-ready">READY</span></div>
        <div id="sp16-boot-bar"><div id="sp16-boot-bar-fill" ref={barRef} /></div>
        <div id="sp16-boot-footer">
          <span id="sp16-boot-footer-legal">Unofficial. Not made by Pioneer DJ / AlphaTheta.</span>
          <span id="sp16-boot-footer-build">{`EditTrax build ${BUILD_DATE}`}</span>
        </div>
      </div>
    </div>
  );
}

// memo: the props are plain values
export default memo(Sp16Boot);
