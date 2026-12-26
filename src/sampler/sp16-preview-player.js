// Loop Studio — SP-16 PREVIEW player. APPROXIMATE: it plays what the project reader decodes, it is not the unit.
//
// This file is the WebAudio driver, createPreviewPlayer: it owns the shared state and the public API, and wires the driver parts:
//  - sp16-player-output.js: AudioContext and master chain; sp16-player-fx-rack.js: track strips and bus FX
//  - sp16-player-sample-cache.js: fetch, decode, byte budget, preloads; sp16-player-voice.js: fire, envelope, live edits
//  - sp16-player-transport.js: lookahead scheduler (pump), UI event queue, STOP
// Maps and sets are created here and handed to the parts: cache / status / ready / pin belong to the sample cache, fxState to the FX rack,
// allVoices / voices / rolls to the voice and transport parts; muteOv / gainOv stay here (the sequencer and gainDbFor read them).
// It is also the facade for the pure layers it plays (unit-tested in __tests__/sp16-preview-player.test.js):
//  - sp16-preview-sequencer.js: stepSeconds, audibleTracks, createSequencer (pattern loop, scene/pattern switch at pattern end, arrangement row walk)
//  - sp16-preview-voice-params.js: voiceParams, stretch tempo and pitch, lfoWindow, chokeGroupOf
//  - sp16-voice-book.js: createVoiceTracks (mono-per-track cut + choke groups)
//  - sp16-preview-samples.js: sniffSampleRate, sampleSourceFor, createGuard, eviction plan
//
// Units: scene/pattern/track/arrangement indices are ZERO-BASED, as the reader returns them. Sample positions
// (startSample, lengthSample, loopStartSample, slice frames) are frames of the SAMPLE FILE'S OWN rate (sniffed from the
// WAV/AIFF header), converted to seconds, so they stay right whatever rate the AudioBuffer was decoded at.
// `volume` is the unit's raw int (0..127), played as volume/100 (raw, NOT dB). `pan` is the raw int, approximated as pan/64.
// Applied approximately: per-step velocity and the AMP VELOCITY level (sp16-voice-model.js levelOf), step probability /
// conditions (word 25, seeded RNG, per-pattern pass counter), pad pitchCent (playback rate, stretch Off only), the amp
// amp envelope ATTACK / HOLD / RELEASE (sp16-voice-model.js envelopePlan, times ASSUMED), saved sp16appMutes/Solos, patterns up to 256 steps.
// EMBER (APPROXIMATE, not proven on hardware): banks B-D scenes play like any scene; follow actions (scene / pattern rule) advance the
// scene or pattern at a pass end while the arrangement is OFF (an arrangement ignores them; per-track follow rules are not played); per-track loop
// length / start / rate and the pattern reset place each timed track's hits on its own grid (`offset` = fraction of a step into the tick).
// FX (APPROXIMATE): a small set of insert / bus effects and the track sends play (sp16-fx-play.js, the rest pass through); OUT routing is data only
// (always MAIN).
// Stretch (RSMPL / M.TMP): the voice plays at rate = BPM / the sample's source tempo, so a loop or slice of N beats lasts N beats at the
// playing BPM (see stretchSourceBpm for how the source tempo is found without the unit's .wav.dat sidecar). RSMPL resamples (pitch moves
// with the tempo, as on the unit); M.TMP keeps pitch through the WSOLA worklet (sp16-stretch.js), and its pad / step PITCH (+-12 st)
// shifts pitch without changing speed. Until the worklet is ready (or without AudioWorklet) M.TMP falls back to resampling.
// Step locks (sp16-voice-model.js lockedPad): PITCH (cents, stretch Off pads only, like the pad pitch), VOLUME and PAN replace the pad's values.
// Trigger types (sp16-voice-model.js triggerAction): FULL starts a voice; HALF re-runs the envelope and applies the locks on the sounding voice;
// PARAM only applies the locks (word-2 flags 8 = PARAM, INFERRED). Gate pads play as One Shot in the sequence: the manual says TRIGGER MODE
// acts on pad performance only, and sample steps hold no note length.
// Groove (sp16-voice-model.js eventTimeShift): project SWING delays odd 16ths; track OFFSET + step OFFSET lock shift a hit by 1/24-step units
// (units ASSUMED). A negative shift is clamped to "now" when it would land before the scheduler's clock.
// Retrigger (sp16-retrigger.js, decode INFERRED): a FULL step with RETRIGGER CNT > 1 (step lock or track default) repeats at 1/d beat;
// the track's next FULL trigger or STOP ends the roll (a scene change only ends a looping pad's roll).
// Track LFO (sp16-lfo.js): pitch / volume / pan / FX1 targets run on the strip; START / LENGTH are sampled per hit (lfoWindow);
// Trigger mode restarts on FULL steps (and HALF with triggerOn FullAndHalf). Unmapped destination codes play nothing.
// Not applied: send locks, FX locks.

import { dropStretchBuffers } from './sp16-stretch.js';
import { createRetrigQueue } from './sp16-retrigger.js';
import { peakToMeterFrac, blockPeak } from './sp16-audio-helpers.js';
import { clamp } from './sp16-math.js';
import { voiceSnapshot } from './sp16-live-voice.js';
import { PREVIEW_DEFAULT_BPM, createSequencer } from './sp16-preview-sequencer.js';
import { createVoiceTracks } from './sp16-voice-book.js';
import { createGuard } from './sp16-preview-samples.js';
import { createFxRack } from './sp16-player-fx-rack.js';
import { createOutput } from './sp16-player-output.js';
import { createSampleCache } from './sp16-player-sample-cache.js';
import { createVoice } from './sp16-player-voice.js';
import { createTransport, TIMER_MS } from './sp16-player-transport.js';

export { PREVIEW_STEPS_PER_BEAT, PREVIEW_STOCK_STEPS, PREVIEW_MAX_STEPS, PREVIEW_DEFAULT_STEPS, PREVIEW_DEFAULT_BPM, PAD_COUNT, stepSeconds,
  patternSteps, audibleTracks, resolveRowBpms, followTarget, resetSegmentTicks, trackIsTimed, timedHits,
  createSequencer } from './sp16-preview-sequencer.js';
export { sceneStretchBpm, stretchSourceBpm, stretchRate, voiceParams, lfoWindow, chokeGroupOf } from './sp16-preview-voice-params.js';
export { createVoiceTracks } from './sp16-voice-book.js';
export { sniffSampleRate, sampleSourceFor, padPlays, padSampleName, createGuard, resyncNextTime, pcmBytes, planEviction,
  decodableBuffer } from './sp16-preview-samples.js';

// ── WebAudio driver ────────────────────────────────────────────────────────

const MEMORY_BUDGET_BYTES = 300 * 1024 * 1024; // decoded PCM, Float32 terms
const PLAY_START_LEAD_S = 0.06; // PLAY schedules its first step this far ahead of the context clock
const LOOP_FADE_LEAD_S = 0.01; // looping voices are faded out this far after the call when the transport stops or pauses
const AUDITION_START_LEAD_S = 0.005; // a pad tap starts this far ahead of the context clock

/**
 * @param {object} cfg
 * @param {(source:{kind,rel?,ref?}, key:string, meta:{rootId:string,fileKey:string,pkgPath?:string}) => Promise<Uint8Array|null>} cfg.loadBytes 
 * fetches / extracts a sample's file bytes (meta = the project the request belongs to)
 * @param {number} [cfg.memoryBudgetBytes] decoded-PCM cap (default 300 MB; the PEEK player uses a small one)
 * @param {(tick:object) => void} [cfg.onSchedule] dev / test hook: every tick as it is scheduled (events included), before audio time
 * @param {(ev:object) => void} [cfg.onEvent] UI events at audio time: {type:'step', tick}, {type:'trigger', track}, {type:'ended'}, {type:'sample',
 * key, status}
 *
 * Staleness: projGen (bumped by setProject / dispose) guards sample results; playGen (bumped by setProject / stop /
 * dispose) guards play(). Both are the same createGuard mechanism.
 * Sample status: 'loading' | 'ok' | 'missing' (no bytes / fetch failed) | 'failed' (bytes did not decode, e.g. AIFF).
 */
export function createPreviewPlayer({ loadBytes, onEvent = () => {}, memoryBudgetBytes = MEMORY_BUDGET_BYTES, onSchedule = null }) {
  // Every closure value that is reassigned lives on `state`, so the driver parts can share it.
  const state = {
    ctx: null,
    master: null,
    hp: null,
    lp: null,
    shaper: null,
    outGain: null,
    limiter: null,
    clip: null,
    meterL: null,
    meterR: null,
    meterBuf: null,
    mainOut: 0.8, // MAIN OUT knob 0..1
    fxKnobs: { active: false, lpCut: 1, lpRes: 0, hpCut: 0, drive: 0 },
    shaperK: -1,
    arrOverride: null, // preview arrangement rows (AUTO ARR), replacing the file's own; null = the file's rows
    disposed: false,
    // { scenes, samples, members, pkgPath, rootId, fileKey, bpm, swingRate, arrangement } (members + pkgPath: package samples fetched per member)
    project: null,
    seq: null,
    timer: null,
    nextTime: 0,
    paused: false, // PLAY pressed while playing: scheduler halted, sequence position kept
    duckUntil: 0, // master is ramping to 0 / muted until this audio time (STOP)
    lastSlot: null,
    auditionVoice: null, // separate slot: an audition never cuts a sequenced hit
    lastAudition: null, // { track, slice, offset, duration } of the last audition (SLICE mode e2e reads it through liveState)
    uiQueue: [],
    clock: 0, // LRU stamp
    lfoEpoch: 0, // audio time the transport started: a Free-mode LFO's START / LENGTH clock
  };
  // FX approximation (sp16-fx-play.js): per-track strips (insert FX + send tap), the shared SEND bus unit, the MASTER bus unit between master and the
  // filter section.
  // keys: `${slot}:${track}` -> Ducker sidechain bus
  const fxState = { strips: new Map(), sendUnit: null, masterUnit: null, softUnit: null, returnNode: null, sendIn: null, sig: '', gen: 0, ref: null,
    keys: new Map() };
  const muteOv = new Map(); // preview MUTE overrides: track -> bool
  const gainOv = new Map(); // preview gain overrides (AUTO TWEAK): `${sceneSlot}:${track}` or `*:${track}` -> dB, replaces the pad volume
  const projGen = createGuard();
  const playGen = createGuard();
  const cache = new Map(); // key -> Promise<{buffer,fileRate}|null>
  const status = new Map();
  const ready = new Map(); // key -> { buffer, fileRate, rev?, revBytes, bytes, lastUsed } (read synchronously by the scheduler)
  const allVoices = new Set(); // every started, not yet ended voice (live and cut) for STOP
  const pin = { displayed: null, queued: null, playing: null, arr: new Set() }; // scenes eviction must keep
  const voices = createVoiceTracks();
  const rolls = createRetrigQueue(); // RETRIGGER repeats waiting for the scheduler

  const arrangementNow = () => (state.arrOverride ? { rows: state.arrOverride } : state.project?.arrangement || null);
  const gainDbFor = (scene, track) => (gainOv.has(`${scene.slot}:${track}`) ? gainOv.get(`${scene.slot}:${track}`) : gainOv.get(`*:${track}`));
  const { later, resetFx, stripFor } = createFxRack({ state, fxState });
  const { applyOut, makeCtx, ensureCtx } = createOutput({ state, resetFx });
  const { keyFor, sourceOf, enforceBudget, failedAt, loadReady, preload, preloadFollowTargets } = createSampleCache({
    state, loadBytes, onEvent, memoryBudgetBytes, projGen, cache, status, ready, pin, ensureCtx,
  });
  const { fadeOut, fire, applyLive } = createVoice({
    state, fxState, ready, allVoices, voices, gainDbFor, keyFor, sourceOf, loadReady, enforceBudget, stripFor,
  });
  const { pump, stopTimer, silence } = createTransport({
    state, onEvent, onSchedule, playGen, pin, allVoices, voices, rolls, fire, fadeOut, preloadFollowTargets, resetFx, later,
  });

  return {
    /** Sets the loaded file. Invalidates in-flight loads and plays, clears the sample cache (the key space changes with the file). */
    setProject(p) {
      this.stop();
      projGen.bump();
      state.project = p;
      if (state.ctx) dropStretchBuffers(state.ctx);
      cache.clear(); ready.clear(); status.clear(); failedAt.clear();
      pin.displayed = null; pin.queued = null; pin.playing = null; pin.arr = new Set();
      muteOv.clear(); gainOv.clear(); state.arrOverride = null;
      state.seq = p ? createSequencer({ scenes: p.scenes, projectBpm: p.bpm, arrangement: p.arrangement, muteOverride: muteOv }) : null;
    },
    /** Creates + resumes the AudioContext synchronously (call inside the tap handler: iOS needs the gesture). Resolves true when it is running. */
    prime() {
      const c = makeCtx();
      if (!c) return Promise.resolve(false);
      if (c.state === 'running') return Promise.resolve(true);
      let p;
      try { p = Promise.resolve(c.resume()); } catch { return Promise.resolve(false); }
      return p.then(() => !state.disposed && state.ctx === c && c.state === 'running', () => false);
    },
    /**
     * Loads the scene's samples. `{ wait: true }` resolves once they are decoded (or after `timeoutMs`, default 6 s);
     * `{ tracks: [i, ...] }` loads only those pads.
     */
    preloadScene(slot, opts = {}) {
      const scene = state.project?.scenes.find((x) => x.slot === slot);
      if (!scene) return Promise.resolve();
      pin.displayed = slot;
      return preload(scene, opts);
    },
    /**
     * Decoded PCM of a pad's sample for analysis: { channels: Float32Array[], sampleRate, fileRate (the file's own rate: pad frames are in it) }, or
     * null until it is decoded.
     */
    getDecoded(sceneSlot, track) {
      const scene = state.project?.scenes.find((x) => x.slot === sceneSlot);
      const src = scene && sourceOf(scene, track);
      const entry = src && ready.get(keyFor(src));
      if (!entry) return null;
      const b = entry.buffer;
      return { channels: Array.from({ length: b.numberOfChannels }, (_, c) => b.getChannelData(c)), sampleRate: b.sampleRate, fileRate: entry.fileRate };
    },
    sampleKeyFor(scene, track) { const src = sourceOf(scene, track); return src && state.project ? keyFor(src) : null; },
    getSampleStatus(key) { return status.get(key); },
    /** true started, false could not start, null cancelled (stop / setProject / a newer play) while waiting. */
    async play({
      sceneSlot, patternIndex = 0, arr = false, row = 0, preload: preloadScenes = true,
    }) {
      if (state.disposed || !state.project || !state.seq) return false;
      const token = playGen.bump();
      const stale = () => !playGen.isCurrent(token);
      if (!(await ensureCtx())) return stale() ? null : false;
      if (stale()) return null;
      const exists = (slot) => state.project.scenes.some((s) => s.slot === slot);
      let first = state.project.scenes.find((s) => s.slot === sceneSlot);
      let rest = [];
      if (arr) {
        const rowSlots = (arrangementNow()?.rows || []).map((r) => r.scene).filter(exists);
        const slots = [...new Set(rowSlots)];
        pin.arr = new Set(slots);
        const startSlot = rowSlots[clamp(row, 0, Math.max(0, rowSlots.length - 1))];
        if (slots.length) first = state.project.scenes.find((s) => s.slot === startSlot);
        rest = slots.filter((slot) => slot !== startSlot).map((slot) => state.project.scenes.find((s) => s.slot === slot));
      } else pin.arr = new Set();
      // PLAY always starts, as on the unit: samples load in the background (the opening scene first, so it wins the fetch limiter)
      // and a pad whose sample is not decoded yet stays silent for that hit (fire() requests it) and joins once it arrives.
      if (preloadScenes) {
        if (first) preload(first);
        for (const sc of rest) preload(sc);
      } // every other row's scene loads in the background, bounded by the fetch limiter
      if (stale()) return null;
      if (!state.seq.start({
        sceneSlot, patternIndex, arr, row,
      })) return false;
      stopTimer(); state.uiQueue = []; rolls.clear(); state.lastSlot = null; state.paused = false;
      state.nextTime = Math.max(state.ctx.currentTime + PLAY_START_LEAD_S, state.duckUntil);
      state.lfoEpoch = state.nextTime;
      state.timer = setInterval(pump, TIMER_MS);
      pump();
      return true;
    },
    stop() {
      playGen.bump();
      state.paused = false;
      stopTimer();
      state.uiQueue = [];
      state.lastSlot = null;
      pin.playing = null;
      pin.arr = new Set();
      if (state.seq) state.seq.stop();
      silence();
    },
    /** First STOP on the unit: the sequence ends, tails keep ringing (looping voices fade); a second STOP calls stop(). */
    stopSoft() {
      const endAt = state.uiQueue.find((q) => q.ev.type === 'ended')?.at; // STOP while the arrangement is ending (isEnding)
      const gen = playGen.bump();
      if (endAt !== undefined && state.ctx) { // the FX tails still end with the arrangement (this bump cancelled the transport's own reset)
        later(() => { if (playGen.isCurrent(gen)) resetFx(); }, Math.max(0, (endAt - state.ctx.currentTime) * 1000) + 40);
      }
      state.paused = false;
      stopTimer();
      state.uiQueue = [];
      state.lastSlot = null;
      pin.playing = null;
      pin.arr = new Set();
      if (state.seq) state.seq.stop();
      rolls.clear();
      if (state.ctx) for (const v of voices.all()) if (v.loop) fadeOut(v, state.ctx.currentTime + LOOP_FADE_LEAD_S);
    },
    /** PLAY while playing: halt the scheduler, keep the position. false when nothing is running yet. */
    pause() {
      if (!state.seq || !state.seq.getState().running || state.paused) return false;
      state.paused = true;
      stopTimer(); state.uiQueue = []; rolls.clear();
      if (state.ctx) for (const v of voices.all()) if (v.loop) fadeOut(v, state.ctx.currentTime + LOOP_FADE_LEAD_S);
      return true;
    },
    /** PLAY while paused: carry on from the kept position. false when there is nothing to resume. */
    async resume() {
      if (!state.paused || !state.seq || !state.seq.getState().running) return false;
      if (!(await ensureCtx()) || !state.paused) return false;
      state.paused = false;
      state.nextTime = Math.max(state.ctx.currentTime + PLAY_START_LEAD_S, state.duckUntil);
      stopTimer(); state.timer = setInterval(pump, TIMER_MS);
      pump();
      return true;
    },
    isPaused() { return state.paused; },
    isPlaying() { return !!state.seq && state.seq.getState().running; },
    /** The arrangement's last step is scheduled and its 'ended' event has not arrived yet (the song still sounds to the user). */
    isEnding() { return !!state.seq && !state.seq.getState().running && state.uiQueue.some((q) => q.ev.type === 'ended'); },
    requestScene(slot, pattern = null) {
      if (state.seq) state.seq.requestScene(slot, pattern);
      pin.queued = slot;
      this.preloadScene(slot);
    },
    requestPattern(idx) { if (state.seq) state.seq.requestPattern(idx); },
    /** The queued scene / pattern (switch at the pattern end), or null for each. */
    getPending() { const st = state.seq?.getState(); return { scene: st?.pendingScene ?? null, pattern: st?.pendingPattern ?? null }; },
    /**
     * Tap-to-hear: the pad's region once (or `ev.slice` = { startFrame, lengthFrames }: that window, SLICE mode), cutting the previous audition
     * (never a sequenced hit).
     */
    async audition(sceneSlot, track, ev = null) {
      if (!state.project) return false;
      const scene = state.project.scenes.find((s) => s.slot === sceneSlot);
      const src = scene && sourceOf(scene, track);
      if (!src) return false;
      const gen = projGen.current();
      if (!(await ensureCtx())) return false;
      await loadReady(src, { force: true }); // an explicit pad press always retries a load that failed earlier
      if (state.disposed || !projGen.isCurrent(gen) || !state.ctx) return false;
      // a stretched pad sounds at the scene tempo, as in the pattern
      const bpm = scene.bpm > 0 ? scene.bpm : (scene.effectiveBpm > 0 ? scene.effectiveBpm : (state.project.bpm > 0 ? state.project.bpm : PREVIEW_DEFAULT_BPM));
      const ok = fire(scene, track, ev?.slice ? { slice: ev.slice } : null, Math.max(state.ctx.currentTime + AUDITION_START_LEAD_S, state.duckUntil), { audition: true, bpm });
      if (ok) onEvent({ type: 'trigger', track });
      return ok;
    },
    /** The audio clock (seconds), 0 before audio starts: the step events' `at` is on it. */
    now() { return state.ctx ? state.ctx.currentTime : 0; },
    /** MAIN OUT knob, 0..1 (0.8 is unity). */
    setMainOut(v) { state.mainOut = clamp(v, 0, 1); applyOut(); },
    /** Filter section: { active, lpCut, lpRes, hpCut, drive }, all knob values 0..1. */
    setFx(k) { state.fxKnobs = { ...state.fxKnobs, ...k }; applyOut(); },
    /**
     * Preview mute for one track (replaces the file's own mute for it); takes effect at the next step. Muting also ends the track's running
     * roll: its queued repeats all fall at or after the next step (the ones before it are already scheduled, like the track's own hits).
     */
    setPreviewMute(track, on) {
      if (on === null || on === undefined) muteOv.delete(track); else muteOv.set(track, !!on);
      if (on) rolls.cancel(track);
    },
    /**
     * Preview gain for one track, in dB, REPLACING the pad's volume (AUTO TWEAK: the tweak's target level). `sceneSlot` scopes it to
     * one scene (omit for every scene); `db` null / undefined removes it. Applies to triggers from the next step on.
     */
    setTrackGainDb(track, db, sceneSlot = null) {
      const key = `${sceneSlot === null || sceneSlot === undefined ? '*' : sceneSlot}:${track}`;
      if (db === null || db === undefined || !Number.isFinite(db)) gainOv.delete(key); else gainOv.set(key, db);
    },
    /**
     * Preview arrangement (AUTO ARR): `rows` replace the file's arrangement, null restores it. The file's own rows are never touched.
     * Call while stopped; the scene / pattern cursor is kept.
     */
    setArrangement(rows) {
      const next = rows && rows.length ? rows : null;
      if (next === state.arrOverride || !state.project) { if (!state.project) state.arrOverride = null; return; }
      this.stop();
      const st = state.seq ? state.seq.getState() : null;
      state.arrOverride = next;
      state.seq = createSequencer({ scenes: state.project.scenes, projectBpm: state.project.bpm, arrangement: arrangementNow(), muteOverride: muteOv });
      if (st) state.seq.requestScene(st.sceneSlot, st.patternIndex);
    },
    getArrangementOverride() { return state.arrOverride; },
    /**
     * Live arrangement edit: the file's own rows are replaced by `arrangement` ({ rows }); an AUTO ARR override keeps winning while it is on.
     * Stops the sequence (the walk is built from the rows) and keeps the scene / pattern cursor. The next PLAY in arrangement mode walks the edited rows.
     */
    setProjectArrangement(arrangement) {
      if (!state.project) return;
      state.project = { ...state.project, arrangement };
      if (state.arrOverride) return;
      this.stop();
      const st = state.seq ? state.seq.getState() : null;
      state.seq = createSequencer({ scenes: state.project.scenes, projectBpm: state.project.bpm, arrangement: arrangementNow(), muteOverride: muteOv });
      if (st) state.seq.requestScene(st.sceneSlot, st.patternIndex);
    },
    /** Live tempo edit (no stop, no reload): `scenes` carry the new bpm / effectiveBpm. Later sequencers use them too. */
    setTempo(projectBpm, scenes) {
      if (!state.project) return;
      state.project = { ...state.project, bpm: projectBpm, scenes };
      state.seq?.setTempo(projectBpm, scenes);
    },
    /**
     * Live pattern edit (no stop, no reload): `scenes` carry the edited patterns. Later sequencers use them too. Sounding voices take the new track /
     * FX values at once (applyLive).
     */
    setScenes(scenes) {
      if (!state.project) return;
      state.project = { ...state.project, scenes };
      state.seq?.setScenes(scenes);
      applyLive(scenes);
    },
    /** What the live voices and strips hold now (tests and the e2e read it): { voices: [voiceSnapshot + stripSig] }. */
    liveState() {
      return { audition: state.lastAudition,
        voices: [...allVoices].map((v) => ({ ...voiceSnapshot(v),
          stripSig: [...fxState.strips.entries()].find(([, e]) => e.strip && e.strip === v.strip)?.[1].sig ?? null })) };
    },
    /** [left, right] output level, 0..1 along the meter scale; [0, 0] before audio starts. */
    getMeter() {
      if (!state.meterL || !state.meterR) return [0, 0];
      state.meterL.getFloatTimeDomainData(state.meterBuf);
      const l = peakToMeterFrac(blockPeak(state.meterBuf));
      state.meterR.getFloatTimeDomainData(state.meterBuf);
      return [l, peakToMeterFrac(blockPeak(state.meterBuf))];
    },
    /** Re-arms a disposed player (React strict mode runs unmount cleanup, then mounts again). */
    revive() { state.disposed = false; },
    dispose() {
      state.disposed = true;
      projGen.bump();
      this.stop();
      cache.clear(); ready.clear(); status.clear(); failedAt.clear();
      state.duckUntil = 0; // STOP's duck was on this context's clock: a revived player's new context starts at 0
      if (state.ctx) {
        try { state.ctx.close(); } catch { /* closed */ }
        state.ctx = null;
        state.master = null;
        state.hp = null;
        state.lp = null;
        state.shaper = null;
        state.outGain = null;
        state.meterL = null;
        state.meterR = null;
        state.shaperK = -1;
        resetFx();
      }
    },
  };
}
