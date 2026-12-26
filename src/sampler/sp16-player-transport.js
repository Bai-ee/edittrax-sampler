// SP-16 PREVIEW player: the transport. The lookahead scheduler (pump), the UI event queue and STOP.
// Shares the player state (sp16-preview-player.js).

import { triggerAction, eventTimeShift } from './sp16-voice-model.js';
import { retrigPlan } from './sp16-retrigger.js';
import { stepSeconds } from './sp16-preview-sequencer.js';
import { resyncNextTime } from './sp16-preview-samples.js';
import { MASTER_GAIN } from './sp16-player-output.js';

const LOOKAHEAD_S = 0.1;
export const TIMER_MS = 25;
const STOP_RAMP_S = 0.01;
const STOP_MASTER_RESTORE_S = 0.005; // after the ramp the master gain is put back this much later (voices are already silent)
const STOP_DUCK_HOLD_S = 0.01; // a new PLAY waits this long after the ramp (state.duckUntil)
const STOP_VOICE_TAIL_S = 0.002; // sounding voices are stopped this long after the ramp

export function createTransport({ state, onEvent, onSchedule, playGen, pin, allVoices, voices, rolls, fire, fadeOut, preloadFollowTargets, resetFx, later }) {
  const flushUi = () => {
    if (!state.ctx || !state.uiQueue.length) return;
    const now = state.ctx.currentTime;
    const due = state.uiQueue.filter((q) => q.at <= now);
    if (!due.length) return;
    state.uiQueue = state.uiQueue.filter((q) => q.at > now);
    due.forEach((q) => onEvent(q.ev));
  };

  const pump = () => {
    if (!state.seq || !state.ctx) return;
    flushUi();
    state.nextTime = resyncNextTime(state.nextTime, state.ctx.currentTime, LOOKAHEAD_S);
    while (state.seq.getState().running && state.nextTime < state.ctx.currentTime + LOOKAHEAD_S) {
      const tick = state.seq.next();
      if (!tick) break;
      const scene = state.project.scenes.find((s) => s.slot === tick.sceneSlot);
      onSchedule?.(tick);
      if (state.lastSlot !== null && tick.sceneSlot !== state.lastSlot) { // scene boundary: the old scene's looping voices end here
        for (const v of voices.all()) if (v.loop) fadeOut(v, state.nextTime);
        rolls.dropWhere((r, track) => !!r.scene?.tracks?.[track]?.bLoop); // a looping pad's roll ends with its loop; other rolls ring on
      }
      if (tick.sceneSlot !== state.lastSlot) preloadFollowTargets(scene);
      state.lastSlot = tick.sceneSlot; pin.playing = tick.sceneSlot;
      for (const ev of tick.events) {
        const sec = stepSeconds(tick.bpm);
        const grid = state.nextTime + (ev.offset > 0 ? ev.offset * sec : 0); // a timed track's hit sits between two 16ths
        // SWING + track / step OFFSET (sp16-voice-model.js eventTimeShift); an early hit never lands in the past
        const at = Math.max(state.ctx.currentTime,
          grid + eventTimeShift(ev, tick, scene?.tracks?.[ev.trackIndex], { swingRate: state.project.swingRate, stepSec: sec }));
        const full = triggerAction(ev) === 'full';
        if (full) rolls.cancel(ev.trackIndex, at); // a new trigger ends the track's running roll
        if (scene && fire(scene, ev.trackIndex, ev, at, { bpm: tick.bpm })) {
          state.uiQueue.push({ at, ev: { type: 'trigger', track: ev.trackIndex } });
          if (full) rolls.add(ev.trackIndex, at, retrigPlan(scene.tracks[ev.trackIndex], ev, tick.bpm), ev, scene, tick.bpm);
        }
      }
      for (const r of rolls.take(state.nextTime + stepSeconds(tick.bpm), state.ctx.currentTime)) { // RETRIGGER repeats up to the next tick
        if (fire(r.scene, r.track, r.ev, r.at, { bpm: r.bpm })) state.uiQueue.push({ at: r.at, ev: { type: 'trigger', track: r.track } });
      }
      // `at`: audio time of the step (SLICE live record quantises against it)
      state.uiQueue.push({ at: state.nextTime, ev: { type: 'step', tick: { ...tick, events: undefined, at: state.nextTime } } });
      state.nextTime += stepSeconds(tick.bpm);
      if (tick.last) { // the arrangement is over: nothing may ring past its end
        for (const v of voices.all()) fadeOut(v, state.nextTime);
        rolls.clear(); // repeats past the end never play (a quick PLAY again must not fire them)
        const gen = playGen.current();
        // the FX tails end with the arrangement
        later(() => { if (playGen.isCurrent(gen)) resetFx(); }, Math.max(0, (state.nextTime - state.ctx.currentTime) * 1000) + 40);
        state.uiQueue.push({ at: state.nextTime, ev: { type: 'ended' } });
      }
    }
    if (!state.seq.getState().running && !state.uiQueue.length) stopTimer();
  };

  const stopTimer = () => { if (state.timer) { clearInterval(state.timer); state.timer = null; } };

  // STOP: ramp the master to 0 over ~10 ms, then stop every voice (cut ones included), then restore the master.
  const silence = () => {
    if (state.ctx && state.master) {
      const t = state.ctx.currentTime;
      try {
        state.master.gain.cancelScheduledValues(t);
        state.master.gain.setValueAtTime(state.master.gain.value, t);
        state.master.gain.linearRampToValueAtTime(0, t + STOP_RAMP_S);
        state.master.gain.setValueAtTime(MASTER_GAIN, t + STOP_RAMP_S + STOP_MASTER_RESTORE_S);
      } catch { /* closed */ }
      state.duckUntil = t + STOP_RAMP_S + STOP_DUCK_HOLD_S;
      for (const v of allVoices) { try { v.node.stop(t + STOP_RAMP_S + STOP_VOICE_TAIL_S); } catch { /* ended */ } }
    }
    allVoices.clear(); voices.clear(); rolls.clear(); state.auditionVoice = null;
    resetFx(); // STOP: nothing rings past it (a delay line with feedback, a reverb tail, a bus unit)
  };
  return { pump, stopTimer, silence };
}
