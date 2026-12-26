// SP-16 track LFO playback. The LfoData is read by sp16-lfo-read.js (`scene.tracks[t].lfo` first, else the project value tree, `TrackData<t> > LfoData`);
// this file plays it with Web Audio built-ins: one looping one-cycle buffer per track as the LFO, scaled into the target AudioParam. No libraries.
//
// LfoData leaves (stock): speed (double 0..1), depth (int), phaseOffset (int), destination (int code), type (Sine / Triangle / Saw / ...), triggerMode
// (Trigger / Free / ...), triggerOn (Full / Half), sync (bool), randStartNum (int), bypass (bool).
//
// MAPPINGS (all UNVERIFIED on the unit; musical defaults, change LFO_DEST / the constants below once measured):
//   speed     SYNC: LFO_SYNC_STEPS, the cycle in 16th steps (EMBER manual, STOCK tag: "SPEED in steps (1/2 to 128)"; unit data sits on k/11
//             = 12 positions; the ends are documented, the ten between are ASSUMED; higher = slower, as FREE). FREE (STOCK tag): "a higher
//             SPEED is slower: 16 Hz at 0 down to one cycle in 16 s at 127" -> 16 Hz x 256^-speed (log law ASSUMED between the ends)
//   depth     /63 (largest seen 63); a negative depth inverts
//   phase     phaseOffset / 128 of a cycle; randStartNum != 0 adds a seeded random start phase (Free mode)
//   shape     Sine, Triangle, Saw (ramp down), Square, Random (16 held steps per cycle); unknown = Sine
//   trigger   Trigger = restart at every FULL hit of the track (and HALF steps with triggerOn FullAndHalf); anything else (Free, SampleHold) =
//             free-running from the strip build
//   destination code -> target: see LFO_DEST. Hypothesis: 1x = sample lanes in step-lock id order (10 PITCH, 11 START, 13 LENGTH), 20 VOLUME, 30 PAN,
//             110 = FX1 first parameter. START / LENGTH are per-hit (lfoHitMod -> voiceParams `lfoHit`). Other codes (123, 127, 1020 ...) play nothing.
//   amounts   VOLUME: gain dips to 1 - depth at the LFO low point; PAN: +-depth; PITCH: +-depth x 1200 cents; FX: +-depth x 50 % of the parameter's value

import { ladderPick, bpmOr } from './sp16-fx-sync.js';
import { fxSpec } from './sp16-fx.js';
import { clamp } from './sp16-math.js';
import { rateOf } from './sp16-audio-helpers.js';

export { readLfoNode, readTreeLfos, readProjectLfos, attachLfos, lfoFromLeaves, lfoOf } from './sp16-lfo-read.js';

// Codes = page x 10 + knob, in the manual's knob order: PLAYBACK page (1x) PITCH 10, START 11, LOOP START 12, LENGTH 13, LOOP 14;
// AMP ENVELOPE page (2x) VELOCITY 20 (played as a level), ATTACK 21, HOLD 22, RELEASE 23; 30 PAN. 110 = FX1 first parameter.
// Not mapped (evidence too thin): 12, 14, 21-23 (per-hit envelope times, no unit range), 31, 117, 118,
// 122, 123, 125, 127, 217, 221, 1001, 1020. The 1xx / 2xx codes are NOT tied to the slot's effect type (123 sits on Delay, Phaser and
// Chorus tracks alike), so they cannot be FX-slot parameters by type; 10xx is a group of its own. They play nothing until measured.
export const LFO_DEST = Object.freeze({
  10: { kind: 'pitch' }, 11: { kind: 'start' }, 13: { kind: 'length' }, 20: { kind: 'volume' }, 30: { kind: 'pan' }, 110: { kind: 'fx', slot: 0, index: 0 },
});
const LFO_DEPTH_MAX = 63;
/** Synced cycle lengths in 16th steps, stored position 0..11 (k / 11). Ends documented (1/2 and 128 steps), interior ASSUMED. */
export const LFO_SYNC_STEPS = Object.freeze([1 / 2, 1, 2, 3, 4, 6, 8, 12, 16, 32, 64, 128]);
const LFO_FREE_MAX_HZ = 16;
const LFO_FREE_MIN_HZ = 1 / 16;
const PITCH_CENTS = 1200;

// ── timing and shape (pure) ─────────────────────────────────────────────────

export const lfoTarget = (lfo) => (lfo && !lfo.bypass && lfo.dest ? LFO_DEST[lfo.dest] || null : null);
const lfoDepth = (lfo) => clamp((lfo?.depth ?? 0) / LFO_DEPTH_MAX, -1, 1);
/** Hz of the LFO at `bpm`: SYNC = one cycle per LFO_SYNC_STEPS[pos] 16ths; FREE = 16 Hz at speed 0 down to 1/16 Hz at 1. */
export const lfoRateHz = (lfo, bpm) => (lfo.sync
  ? bpmOr(bpm) / (15 * ladderPick(LFO_SYNC_STEPS, lfo.speed))
  : LFO_FREE_MAX_HZ * ((LFO_FREE_MIN_HZ / LFO_FREE_MAX_HZ) ** clamp(lfo.speed, 0, 1)));
/** Start phase in cycles (0..1). */
export function lfoPhase(lfo) {
  let p = (lfo.phase || 0) / 128;
  if (lfo.randStart && !/^trig/i.test(lfo.triggerMode)) p += ((Math.imul(lfo.randStart, 2654435761) >>> 0) % 1000) / 1000;
  return p - Math.floor(p);
}

const randomStep = (seed, i) => (((Math.imul((seed + 1) * 31 + i, 2246822519) >>> 0) % 2001) / 1000) - 1;
/** Shape value in -1..1 at phase `p` (cycles). */
export function lfoShape(type, p, seed = 0) {
  const x = p - Math.floor(p);
  switch (String(type)) {
    case 'Triangle': return x < 0.25 ? 4 * x : x < 0.75 ? 2 - 4 * x : 4 * x - 4;
    case 'Saw': return 1 - 2 * x;
    case 'Square': return x < 0.5 ? 1 : -1;
    case 'Random': return randomStep(seed, Math.floor(x * 16));
    default: return Math.sin(2 * Math.PI * x);
  }
}

/** LFO value (-1..1, before depth) `seconds` after its start (a hit in Trigger mode, the strip build in Free mode). */
export const lfoValueAt = (lfo, seconds, bpm) => lfoShape(lfo.type, lfoPhase(lfo) + seconds * lfoRateHz(lfo, bpm), lfo.randStart);
/** Per-hit modulation for START / LENGTH targets: depth-scaled value at the hit, or 0 for any other target. */
export const lfoHitValue = (lfo, seconds, bpm) => (['start', 'length'].includes(lfoTarget(lfo)?.kind) ? lfoValueAt(lfo, seconds, bpm) * lfoDepth(lfo) : 0);

/** True when the LFO restarts at every trigger (Trigger mode); Free / SampleHold run on from the transport start. */
const lfoRestarts = (lfo) => /^trig/i.test(String(lfo?.triggerMode ?? ''));
/** Whether a step of this kind ('full' | 'half' | 'param') restarts a Trigger-mode LFO: FULL always, HALF only with triggerOn FullAndHalf. */
export const lfoRestartsOn = (lfo, action) => lfoRestarts(lfo) && (action === 'full' || (action === 'half' && /half/i.test(String(lfo?.triggerOn ?? ''))));

/**
 * START / LENGTH modulation of one hit, or null: { kind, value } with value -1..1 (depth applied). Trigger mode samples the LFO at its own
 * restart (the hit), Free / SampleHold at `sinceStart` seconds after the transport started. ASSUMED: sampled once per hit (the unit
 * may sweep while the voice plays).
 */
export function lfoHitMod(lfo, sinceStart, bpm) {
  const kind = lfoTarget(lfo)?.kind;
  if (kind !== 'start' && kind !== 'length') return null;
  const value = lfoHitValue(lfo, lfoRestarts(lfo) ? 0 : Math.max(0, sinceStart || 0), bpm);
  return value ? { kind, value } : null;
}

/** A stable text of an LFO (the track strip is rebuilt when it changes). */
export const lfoSignature = (lfo) => (lfo ? [lfo.speed, lfo.depth, lfo.phase, lfo.dest, lfo.type, lfo.triggerMode, lfo.sync, lfo.randStart,
  lfo.bypass].join('|') : '');

// ── playback ────────────────────────────────────────────────────────────────

const CYCLE = 1024;
const buffers = new WeakMap();
function cycleBuffer(ctx, type, seed) {
  const cache = buffers.get(ctx) || new Map();
  buffers.set(ctx, cache);
  const key = `${type}|${type === 'Random' ? seed : 0}`;
  if (!cache.has(key)) {
    const buf = ctx.createBuffer(1, CYCLE, rateOf(ctx));
    const d = buf.getChannelData(0);
    for (let i = 0; i < CYCLE; i += 1) d[i] = lfoShape(type, i / CYCLE, seed);
    cache.set(key, buf);
  }
  return cache.get(key);
}

const fxParamOf = (strip, target) => {
  const u = strip?.chain?.bySlot?.[target.slot];
  const st = strip?.slots?.[target.slot];
  const name = st ? fxSpec(st.type, 'insert')?.pos?.[target.index]?.name : null;
  const key = name ? name.toLowerCase().replace(/[^a-z0-9]/g, '') : null;
  const p = key && u?.params ? u.params[key] : null;
  return Array.isArray(p) ? p : p ? [p] : [];
};

/**
 * Plays `lfo` on a track strip (from buildTrackStrip). Volume / pan add a gain / panner after the strip output (`trackStrip.output` moves to it);
 * pitch drives each voice's detune (call `hit(sourceNode, when)` per voice); FX targets drive the unit's AudioParam. Returns a controller
 * { kind, hit(source, when), release(source), setBpm(bpm, when), dispose(when), output } or null (no playable target / no context support).
 */
export function applyLfo(trackStrip, lfo, bpm, { ctx = trackStrip?.ctx } = {}) {
  const target = lfoTarget(lfo);
  if (!trackStrip || !ctx || !target || typeof ctx.createBufferSource !== 'function' || typeof ctx.createBuffer !== 'function') return null;
  if (target.kind === 'start' || target.kind === 'length') return null; // per-hit: lfoHitValue (voice side)
  const depth = lfoDepth(lfo);
  const sr = rateOf(ctx);
  const buf = cycleBuffer(ctx, lfo.type, lfo.randStart);
  let hzNow = lfoRateHz(lfo, bpm);
  const scale = ctx.createGain(); // LFO (-1..1) x amount -> targets
  let base = null;
  if (target.kind === 'volume') {
    base = ctx.createGain(); base.gain.value = 1 - Math.abs(depth) / 2; scale.gain.value = depth / 2;
    scale.connect(base.gain);
  } else if (target.kind === 'pan') {
    if (typeof ctx.createStereoPanner !== 'function') return null;
    base = ctx.createStereoPanner(); base.pan.value = 0; scale.gain.value = depth;
    scale.connect(base.pan);
  } else if (target.kind === 'pitch') {
    scale.gain.value = depth * PITCH_CENTS;
  } else if (target.kind === 'fx') {
    const params = fxParamOf(trackStrip, target);
    if (!params.length) return null;
    scale.gain.value = depth * 0.5 * (params[0].value || 1);
    for (const p of params) scale.connect(p);
  }
  if (base) { // re-route the strip's output through the LFO stage
    try { trackStrip.output.disconnect(); } catch { /* fresh */ }
    trackStrip.output.connect(base);
    trackStrip.output = base;
  }
  let src = null;
  const start = (when) => {
    const s = ctx.createBufferSource();
    s.buffer = buf; s.loop = true;
    s.playbackRate.value = hzNow / (sr / CYCLE);
    s.connect(scale);
    s.start(when, lfoPhase(lfo) * (CYCLE / sr));
    return s;
  };
  const trigger = /^trig/i.test(lfo.triggerMode);
  if (!trigger) src = start(ctx.currentTime || 0);
  return {
    kind: target.kind, output: base, scale,
    get hz() { return hzNow; },
    hit(source, when) {
      if (trigger) {
        if (src) { try { src.stop(when); } catch { /* stopped */ } } src = start(when);
      }
      if (target.kind === 'pitch' && source?.detune) scale.connect(source.detune);
    },
    /** A HALF step with triggerOn FullAndHalf: restart the cycle at `when` (Trigger mode only), the sounding voice keeps its link. */
    restart(when) {
      if (trigger) {
        if (src) { try { src.stop(when); } catch { /* stopped */ } }
        src = start(when);
      }
    },
    release(source) {
      if (target.kind === 'pitch' && source?.detune) { try { scale.disconnect(source.detune); } catch { /* gone */ } }
    },
    setBpm(next, when = 0) {
      if (!lfo.sync || !(next > 0)) return;
      const hzNext = lfoRateHz(lfo, next);
      if (hzNext === hzNow) return;
      hzNow = hzNext;
      if (src) src.playbackRate.setValueAtTime(hzNow / (sr / CYCLE), Math.max(when, ctx.currentTime || 0));
    },
    dispose(when = 0) {
      if (src) { try { src.stop(when); } catch { /* stopped */ } }
      try { scale.disconnect(); } catch { /* gone */ }
    },
  };
}
