// Loop Studio — SP-16 PREVIEW sequencer: the pure pattern / arrangement cursor (no DOM, no WebAudio).

import { fires } from './ember/pattern/condition-sim.mjs';
import { makeRng } from './ember/util/rng.mjs';
import { ACT, normalizeRule } from './ember/scene/follow.mjs';
import { RATE_TICKS, DEFAULT_RATE, RESET_BARS } from './ember/scene/track-timing.mjs';
import { TICKS_PER_STEP } from './sp16-voice-model.js';
import { clamp } from './sp16-math.js';
import { STEPS_PER_BEAT, STEPS_PER_BAR, DEFAULT_BPM } from './sp16-timing.js';

export const PREVIEW_STEPS_PER_BEAT = STEPS_PER_BEAT; // 16th steps
export const PREVIEW_STOCK_STEPS = 64; // the stored `Length` cap
export const PREVIEW_MAX_STEPS = 256; // a long pattern (`realLength`)
export const PREVIEW_DEFAULT_STEPS = 16;
export const PREVIEW_DEFAULT_BPM = DEFAULT_BPM;
export const PAD_COUNT = 16;

/** Seconds per 16th step. */
export function stepSeconds(bpm) {
  const b = Number(bpm) > 0 ? Number(bpm) : PREVIEW_DEFAULT_BPM;
  return 60 / b / PREVIEW_STEPS_PER_BEAT;
}

/** Pattern length in steps: the reader's `realLength` (1..256, covers long patterns), else the stored Length (1..64), else 16. */
export function patternSteps(pattern) {
  const real = pattern?.realLength;
  if (Number.isInteger(real) && real > 0) return Math.min(real, PREVIEW_MAX_STEPS);
  const n = pattern?.length;
  return Number.isInteger(n) && n > 0 ? Math.min(n, PREVIEW_STOCK_STEPS) : PREVIEW_DEFAULT_STEPS;
}

/**
 * Which of the 16 tracks sound. A muted track (pattern TrackMutes or pad muteSetting) never sounds and its solo counts for nothing.
 * Any solo left (pattern TrackSolos or pad soloSetting on an unmuted track) -> only those tracks sound; otherwise every unmuted track sounds.
 * A saved pattern mask (`appMutes` / `appSolos`, from sp16appMutes/Solos) replaces the scene's muteSetting / soloSetting, as
 * EMBER16 applies it on pattern hand-over; the stock `TrackMutes` / `TrackSolos` lists still add to it.
 * `muteOverride` (Map track -> bool, the preview's own MUTE mode) replaces that mute state for the tracks it holds.
 */
export function audibleTracks(pattern, pads = [], muteOverride = null) {
  const solo = Array.from({ length: PAD_COUNT }, (_, i) => !!(pattern?.trackSolos?.[i] || (pattern?.appSolos ? pattern.appSolos[i] : pads[i]?.soloSetting)));
  const mute = Array.from({ length: PAD_COUNT }, (_, i) => !!(pattern?.trackMutes?.[i] || (pattern?.appMutes ? pattern.appMutes[i] : pads[i]?.muteSetting)));
  // a preview mute replaces the file's own state
  if (muteOverride) for (const [t, b] of muteOverride) if (t >= 0 && t < PAD_COUNT) mute[t] = !!b;
  const anySolo = solo.some((s, i) => s && !mute[i]);
  return Array.from({ length: PAD_COUNT }, (_, i) => !mute[i] && (!anySolo || solo[i]));
}

/**
 * Arranger row tempos. A row bpm of 0 ("--") means the same as the PREVIOUS row (already resolved), not the scene tempo;
 * only the first row has no previous one and falls back to `fallbackFor(row)`.
 */
export function resolveRowBpms(rows, fallbackFor) {
  const out = [];
  rows.forEach((r, i) => { out.push(r.bpm > 0 ? r.bpm : (i > 0 ? out[i - 1] : fallbackFor(r))); });
  return out;
}

const TICKS_PER_BAR = 384;

/**
 * The target of one follow action over the present items of the current 16-slot bank (NEXT / PREV wrap inside the bank, FIRST / LAST / RANDOM / OTHER
 * likewise, GOTO is any of 64). `present(i)` says whether index i exists; `hasSteps(i)` whether it holds steps (the "slots that have steps" the rule walks).
 * Returns an index, or null = nothing to go to (keep playing). STOP is not a target.
 */
export function followTarget(rule, current, present, hasSteps, rng) {
  const base = current & ~15;
  const slots = [];
  for (let i = base; i < base + 16; i += 1) if (present(i) && (hasSteps(i) || i === current)) slots.push(i);
  const at = slots.indexOf(current);
  const others = slots.filter((i) => i !== current);
  switch (rule.act) {
    case ACT.NEXT: return slots.length > 1 ? slots[(at + 1) % slots.length] : null;
    case ACT.PREV: return slots.length > 1 ? slots[(at - 1 + slots.length) % slots.length] : null;
    case ACT.FIRST: return slots.length ? slots[0] : null;
    case ACT.LAST: return slots.length ? slots[slots.length - 1] : null;
    case ACT.RANDOM: return slots.length ? slots[Math.floor(rng() * slots.length)] : null;
    case ACT.OTHER: return others.length ? others[Math.floor(rng() * others.length)] : null;
    case ACT.GOTO: return present(rule.target) ? rule.target : null;
    default: return null;
  }
}

/** Reset mode (0 FREE, 1 PATTERN, 2..6 every 1, 2, 4, 8, 16 bars) -> grid restart interval in ticks; Infinity = never. */
export function resetSegmentTicks(mode, patternLength) {
  if (mode === 1) return Math.max(1, patternLength) * TICKS_PER_STEP;
  return mode >= 2 && mode <= 6 ? RESET_BARS[mode] * TICKS_PER_BAR : Infinity;
}

/** True when a track does not follow the plain pattern grid (own rate / loop length / loop start, or a bar reset that restarts the grid). */
export function trackIsTimed(timing, track) {
  if (!timing) return false;
  return timing.reset >= 2 || timing.rates[track] !== DEFAULT_RATE || timing.lengths[track] > 0 || timing.starts[track] > 0;
}

/**
 * The grid hits of one timed track inside the tick window [local, local + 24) (ticks since the grid origin, or since the last reset): hit k plays
 * pattern step start + (k mod loopLength) at tick k * rateTicks. Returns [{ step, offset }], offset = fraction of a 16th step into the window.
 * A window never straddles a reset boundary (boundaries are multiples of 24 ticks).
 */
export function timedHits(timing, track, local, patternLength) {
  const ticks = RATE_TICKS[clamp(timing.rates[track], 0, 5)];
  const loop = timing.lengths[track] > 0 ? timing.lengths[track] : patternLength;
  const start = timing.starts[track];
  const out = [];
  for (let k = Math.ceil(local / ticks); k * ticks < local + TICKS_PER_STEP; k += 1) {
    const step = start + (k % loop);
    if (step < patternLength) out.push({ step, offset: (k * ticks - local) / TICKS_PER_STEP });
  }
  return out;
}

/**
 * Pattern / arrangement cursor. next() returns the tick for the current 16th step, then advances:
 *   { sceneSlot, patternIndex, step, length, bpm, events:[audible events at this step], wrapped, arrRow, last }
 * - pattern mode loops the pattern; requestScene/requestPattern switch at the NEXT PATTERN END while running
 *   (immediately while stopped); a new scene starts at pattern 0 unless a pattern was requested with it.
 * - pattern mode applies follow actions at a pass end: the scene rule first (it wins when it moves), then the pattern rule; a queued scene / pattern
 *   request wins over both. `tick.followed` marks the first tick after a follow action moved the scene / pattern. STOP ends the transport (`last`).
 *   Per-track timing: a timed track's hits come from its own grid (`ev.offset` = fraction of the step), see timedHits.
 * - arrangement mode walks rows (scene, pattern, repeats, bpm) once, then `last` is true on its final step and next()
 *   returns null afterwards. Row bpm 0 ("--" on the unit) = the PREVIOUS row's bpm (the first row falls back to its scene's
 *   tempo); see resolveRowBpms. Rows whose scene does not exist are skipped. start({ row }) begins at that row.
 */
export function createSequencer({
  scenes = [], projectBpm: initialProjectBpm = PREVIEW_DEFAULT_BPM, arrangement = null, muteOverride = null, seed = 1,
} = {}) {
  let projectBpm = initialProjectBpm;
  const bySlot = new Map(scenes.map((s) => [s.slot, s]));
  const rows = (arrangement?.rows || []).filter((r) => bySlot.has(r.scene));
  const stepCache = new Map();
  let rowBpms = null; // resolved lazily: sceneBpm is declared below
  let sceneSlot = scenes[0]?.slot ?? 0;
  let patternIndex = 0;
  let step = 0;
  let mode = 'pattern';
  let arrRow = 0;
  let arrRep = 0;
  let ended = true;
  let pendingScene = null;
  let pendingPattern = null;
  let pass = 0; // passes of the current pattern since PLAY or the last pattern change (feeds step conditions)
  let rng = makeRng(seed);
  let gridTicks = 0; // ticks since the pattern grid origin (PLAY / pattern change): a timed track's grid
  let scenePasses = 0; // passes of any pattern since arriving in the scene, and bars of them: the scene follow rule's counters
  let sceneBars = 0;
  let patPasses = 0; // passes of the current pattern since arriving in it: the pattern follow rule's counter
  let followRng = makeRng(seed + 7919);
  let followedFlag = false; // the next tick is the first one after a follow action

  const patternOf = (slot, idx) => bySlot.get(slot)?.patterns?.find((p) => p.index === idx) || null;
  const sceneBpm = (slot) => {
    const s = bySlot.get(slot);
    return s && s.bpm > 0 ? s.bpm : (s && s.effectiveBpm > 0 ? s.effectiveBpm : (projectBpm > 0 ? projectBpm : PREVIEW_DEFAULT_BPM));
  };
  const eventsAt = (slot, idx, st) => {
    const key = `${slot}:${idx}`;
    let map = stepCache.get(key);
    if (!map) {
      map = new Map();
      const pattern = patternOf(slot, idx);
      // legacy 112-byte patterns are unproven: never played
      for (const e of pattern?.legacy ? [] : [...(pattern?.events || []), ...(pattern?.extEvents || [])]) {
        if (!Number.isInteger(e.trackIndex) || !Number.isInteger(e.stepIndex) || e.trackIndex < 0 || e.trackIndex >= PAD_COUNT) continue;
        if (!map.has(e.stepIndex)) map.set(e.stepIndex, []);
        map.get(e.stepIndex).push(e);
      }
      stepCache.set(key, map);
    }
    return map.get(st) || [];
  };
  const resetPass = () => {
    pass = 0;
    rng = makeRng(seed);
    gridTicks = 0;
    patPasses = 0;
  };
  const resetScene = () => { scenePasses = 0; sceneBars = 0; };
  // `continuing`: the walk moved on from a finished row. Same scene + pattern as the row before = the pattern just keeps passing.
  const loadRow = (continuing = false) => {
    const r = rows[arrRow];
    const nextPattern = Number.isInteger(r.pattern) ? r.pattern : 0;
    const same = continuing && r.scene === sceneSlot && nextPattern === patternIndex;
    if (!same && r.scene !== sceneSlot) resetScene();
    sceneSlot = r.scene; patternIndex = nextPattern; step = 0;
    if (same) pass += 1; else resetPass();
  };

  const hasSteps = (pattern) => !!pattern && !pattern.legacy && ((pattern.events || []).length > 0 || (pattern.extEvents || []).length > 0);
  const sceneHasSteps = (slot) => (bySlot.get(slot)?.patterns || []).some(hasSteps);

  /** The audible, probability-passed events of the current step; timed tracks come from their own grid. */
  function stepEvents(pat, length, audible) {
    const timing = pat?.timing;
    const pass1 = (e) => audible[e.trackIndex] && (!e.prob || fires(e.prob, pass, { rng }));
    const plain = (st, only) => eventsAt(sceneSlot, patternIndex, st).filter((e) => (only ? only(e.trackIndex) : true) && pass1(e));
    if (!timing) return step < length ? plain(step) : [];
    const segment = resetSegmentTicks(timing.reset, length);
    const local = Number.isFinite(segment) ? gridTicks % segment : gridTicks;
    const out = step < length ? plain(step, (t) => !trackIsTimed(timing, t)) : [];
    for (let t = 0; t < PAD_COUNT; t += 1) {
      if (!trackIsTimed(timing, t) || !audible[t]) continue;
      for (const hit of timedHits(timing, t, local, length)) {
        for (const e of eventsAt(sceneSlot, patternIndex, hit.step)) {
          if (e.trackIndex !== t || (e.prob && !fires(e.prob, pass, { rng }))) continue;
          out.push(hit.offset > 0 ? { ...e, offset: hit.offset } : e);
        }
      }
    }
    return out;
  }

  /** Follow actions at the end of a pass. Returns true when the transport must stop. A scene rule that moves wins over the pattern rule. */
  function followAtPassEnd(passLength) {
    const sc = bySlot.get(sceneSlot);
    scenePasses += 1; sceneBars += passLength / STEPS_PER_BAR; patPasses += 1;
    const fire = (raw, passes, barsHere, reset) => {
      const rule = normalizeRule(raw);
      if (rule.act === ACT.OFF) return null;
      if (!(rule.bars ? barsHere >= rule.count : passes >= rule.count)) return null;
      if (followRng() * 100 >= rule.chance) { reset(); return null; } // a failed roll plays COUNT more passes, then rolls again
      return rule;
    };
    const sceneRule = sc?.follow ? fire(sc.follow, scenePasses, sceneBars, () => { scenePasses = 0; sceneBars = 0; }) : null;
    if (sceneRule) {
      if (sceneRule.act === ACT.STOP) return true;
      const next = followTarget(sceneRule, sceneSlot, (i) => bySlot.has(i), sceneHasSteps, followRng);
      if (next !== null) {
        if (next === sceneSlot) { scenePasses = 0; sceneBars = 0; return false; } // arrival resets the counters even when it is the same scene
        // the same pattern number, else the scene's first
        const keep = patternOf(next, patternIndex) ? patternIndex : (bySlot.get(next)?.patterns?.[0]?.index ?? patternIndex);
        sceneSlot = next;
        patternIndex = keep;
        resetPass();
        resetScene();
        followedFlag = true;
        return false;
      }
    }
    const pat = patternOf(sceneSlot, patternIndex);
    const patRule = pat?.follow ? fire(pat.follow, patPasses, 0, () => { patPasses = 0; }) : null;
    if (patRule) {
      if (patRule.act === ACT.STOP) return true;
      const scenePatterns = bySlot.get(sceneSlot)?.patterns || [];
      const next = followTarget(patRule, patternIndex, (i) => scenePatterns.some((p) => p.index === i),
        (i) => hasSteps(scenePatterns.find((p) => p.index === i)), followRng);
      if (next !== null) {
        if (next !== patternIndex) { patternIndex = next; followedFlag = true; }
        resetPass();
      }
    }
    return false;
  }

  return {
    /** Begin at scene/pattern (pattern mode) or at the first arrangement row (`arr`). Returns false when nothing can play. */
    start({
      sceneSlot: slot = sceneSlot, patternIndex: idx = 0, arr = false, row = 0,
    } = {}) {
      // one follow walk per PLAY: the same seed repeats it
      pendingScene = null;
      pendingPattern = null;
      step = 0;
      arrRep = 0;
      arrRow = 0;
      resetPass();
      resetScene();
      followedFlag = false;
      followRng = makeRng(seed + 7919);
      if (arr) {
        if (!rows.length) { ended = true; return false; }
        arrRow = clamp(Math.floor(row) || 0, 0, rows.length - 1);
        mode = 'arr'; loadRow(); ended = false; return true;
      }
      if (!bySlot.has(slot)) { ended = true; return false; }
      mode = 'pattern'; sceneSlot = slot; patternIndex = idx; ended = false;
      return true;
    },
    stop() { ended = true; },
    /** Scene change at the next pattern end (running) or now (stopped). `pattern` optionally picks its pattern. */
    requestScene(slot, pattern = null) {
      if (!bySlot.has(slot)) return;
      if (ended) {
        sceneSlot = slot;
        patternIndex = pattern ?? 0;
        step = 0;
        resetPass();
        resetScene();
        pendingScene = null;
        pendingPattern = null;
        return;
      }
      if (mode === 'arr') return;
      pendingScene = slot; pendingPattern = pattern;
    },
    requestPattern(idx) {
      if (ended) {
        patternIndex = idx;
        step = 0;
        resetPass();
        pendingPattern = null;
        return;
      }
      if (mode === 'arr') return;
      pendingPattern = idx;
    },
    getState() { return { sceneSlot, patternIndex, step, mode, arrRow, running: !ended, pendingScene, pendingPattern }; },
    /** Live tempo edit: `scenes` are the project's scenes with their new bpm / effectiveBpm (same slots). The very next tick uses them. */
    setTempo(nextProjectBpm, nextScenes) {
      projectBpm = nextProjectBpm;
      nextScenes.forEach((sc) => bySlot.set(sc.slot, sc));
      rowBpms = null;
      stepCache.clear();
    },
    /**
     * Live pattern edit: `scenes` are the project's scenes with edited patterns; a scene that is new (scene-add) joins. The very next tick plays
     * them; no stop, no reload.
     */
    setScenes(nextScenes) {
      nextScenes.forEach((sc) => bySlot.set(sc.slot, sc));
      stepCache.clear();
    },
    next() {
      if (ended) return null;
      const scene = bySlot.get(sceneSlot);
      const pat = patternOf(sceneSlot, patternIndex);
      const length = patternSteps(pat);
      const row = mode === 'arr' ? rows[arrRow] : null;
      if (!rowBpms) rowBpms = resolveRowBpms(rows, (r) => sceneBpm(r.scene));
      const bpm = row ? rowBpms[arrRow] : sceneBpm(sceneSlot);
      const audible = audibleTracks(pat, scene?.tracks || [], muteOverride);
      const tick = {
        sceneSlot, patternIndex, step, length, bpm, arrRow: mode === 'arr' ? arrRow : null, wrapped: step === 0,
        events: stepEvents(pat, length, audible), last: false,
      };
      if (followedFlag) { tick.followed = true; followedFlag = false; }
      step += 1; gridTicks += TICKS_PER_STEP;
      if (step >= length) {
        step = 0;
        if (mode === 'arr') {
          arrRep += 1;
          if (arrRep >= Math.max(1, row.repeats || 1)) {
            arrRep = 0; arrRow += 1;
            if (arrRow >= rows.length) { ended = true; tick.last = true; } else loadRow(true);
          } else pass += 1;
        } else if (pendingScene !== null) {
          sceneSlot = pendingScene;
          patternIndex = pendingPattern ?? 0;
          pendingScene = null;
          pendingPattern = null;
          resetPass();
          resetScene();
        } else if (pendingPattern !== null) {
          patternIndex = pendingPattern; pendingPattern = null; resetPass();
        } else {
          pass += 1;
          if (followAtPassEnd(length)) { ended = true; tick.last = true; }
        }
      }
      return tick;
    },
  };
}
