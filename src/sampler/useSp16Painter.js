'use client';

// SP-16 preview: per-step DOM writers (playhead, BAR.BEAT.STEP, page LEDs, pad flashes) and the master meter.
// Nothing here re-renders the unit: a running pattern only touches element refs.
import { useCallback, useEffect, useRef } from 'react';
import { BLOCK_STEPS } from './sp16-lcd-consts';
import { barBeatStep, barBeatStepShort, barLedOfStep, barLedStates, pageOfStep } from './sp16-preview-ui';

export function useSp16Painter({ playingRef, pausedRef, stepTickRef, phoneRef, blockRef, lengthModeRef, patLengthRef, stepModeRef, pageRef }) {
  const stepFieldRef = useRef(null);
  const stepKeyEls = useRef([]);
  const barLedEls = useRef([]);
  const padEls = useRef([]);
  const tileEls = useRef([]);
  const flashTimers = useRef(new Map());
  const barL = useRef(null);
  const barR = useRef(null);
  const overLed = useRef(null);
  const meterWake = useRef(null); // wakes the sleeping meter loop (useSp16Meter): the player calls it on step and trigger events
  const lastHeadKey = useRef(-1);

  // Playhead, BAR.BEAT.STEP and the page LEDs: DOM writes only (a running pattern must not re-render the unit).
  const paintHead = useCallback(() => {
    const tick = playingRef.current || pausedRef.current ? stepTickRef.current : null;
    if (stepFieldRef.current) stepFieldRef.current.textContent = (phoneRef.current ? barBeatStepShort : barBeatStep)(tick ? tick.step : 0);
    // the step keys show one 64-step block
    const playPage = tick && Math.floor(tick.step / BLOCK_STEPS) === blockRef.current ? pageOfStep(tick.step % BLOCK_STEPS) : -1;
    // long patterns: the bar inside its 64-step block
    const leds = barLedStates({ lengthMode: lengthModeRef.current, length: patLengthRef.current, playBar: tick ? barLedOfStep(tick.step) : -1 });
    for (let i = 0; i < 4; i += 1) {
      const el = barLedEls.current[i];
      if (el) { el.dataset.on = leds[i].on ? '1' : '0'; el.dataset.tone = leds[i].tone; }
    }
    const key = tick && stepModeRef.current === 'steps' && playPage === pageRef.current ? tick.step % 16 : -1;
    if (key !== lastHeadKey.current) {
      const prev = stepKeyEls.current[lastHeadKey.current];
      if (prev) prev.dataset.head = '0';
      const next = stepKeyEls.current[key];
      if (next) next.dataset.head = '1';
      lastHeadKey.current = key;
    }
  }, []);

  const flash = useCallback((track) => {
    for (const els of [padEls.current, tileEls.current]) { const el = els[track]; if (el) el.dataset.active = '1'; }
    clearTimeout(flashTimers.current.get(track));
    flashTimers.current.set(track, setTimeout(() => {
      for (const els of [padEls.current, tileEls.current]) { const el = els[track]; if (el) el.dataset.active = '0'; }
    }, 140));
  }, []);
  return { stepFieldRef, stepKeyEls, barLedEls, padEls, tileEls, flashTimers, barL, barR, overLed, meterWake, paintHead, flash };
}

// The meter loop sleeps after this long with the transport stopped, no live voice and both bars at 0: longer than the longest FX delay time (4.1 s),
// so a delay tail with silent gaps between its echoes keeps it awake.
const METER_TAIL_MS = 5000;

export function useSp16Meter({ playerRef, barL, barR, overLed, playingRef, meterWake }) {
  // Master meter: the output analyser, read once per frame, written to the DOM with a short fall-off. The frame loop runs while anything can sound
  // (transport running, a voice or tail ringing) and sleeps when stopped and silent; step and trigger events wake it (meterWake). Asleep, the bars
  // stay at 0 and the OVER LED off, as the last frame wrote them.
  useEffect(() => {
    let raf = 0;
    let quietSince = 0;
    const lv = [0, 0];
    const tick = (now) => {
      const p = playerRef.current;
      const [l, r] = p ? p.getMeter() : [0, 0];
      lv[0] = Math.max(l, lv[0] - 0.025);
      lv[1] = Math.max(r, lv[1] - 0.025);
      if (barL.current) barL.current.style.transform = `scaleY(${lv[0].toFixed(3)})`;
      if (barR.current) barR.current.style.transform = `scaleY(${lv[1].toFixed(3)})`;
      if (overLed.current) overLed.current.dataset.on = Math.max(l, r) >= 0.99 ? '1' : '0';
      if (playingRef.current || lv[0] > 0 || lv[1] > 0 || p?.liveState().voices.length) quietSince = now;
      raf = now - quietSince > METER_TAIL_MS ? 0 : requestAnimationFrame(tick);
    };
    const wake = () => {
      if (raf) return;
      quietSince = performance.now();
      raf = requestAnimationFrame(tick);
    };
    meterWake.current = wake;
    wake();
    return () => {
      cancelAnimationFrame(raf);
      raf = 0;
      if (meterWake.current === wake) meterWake.current = null;
    };
  }, []);
}
