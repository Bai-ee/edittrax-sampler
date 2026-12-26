// SP-16 PREVIEW player: voices. Starting a hit (fire), HALF / PARAM steps on a sounding voice, the envelope, cut fades,
// and live edits reaching sounding voices. Shares the player state (sp16-preview-player.js).

import { triggerAction, ENV_CURVE_TAU_DIVISOR } from './sp16-voice-model.js';
import { lfoOf, lfoHitMod, lfoRestartsOn } from './sp16-lfo.js';
import { stretchReady, createStretchVoice } from './sp16-stretch.js';
import { reversedCopy } from './sp16-audio-helpers.js';
import { dbToGain } from './sp16-math.js';
import { sceneStretchBpm, voiceParams, chokeGroupOf } from './sp16-preview-voice-params.js';
import { padPlays, pcmBytes } from './sp16-preview-samples.js';

const CUT_FADE_S = 0.004;
const STOP_TAIL_S = 0.005; // a voice stops this long after its envelope reached 0

export function createVoice({ state, fxState, ready, allVoices, voices, gainDbFor, keyFor, sourceOf, loadReady, enforceBudget, stripFor }) {
  const fadeOut = (voice, at) => {
    try {
      voice.gain.gain.cancelScheduledValues(at); // drop any envelope automation so the cut fade starts clean
      voice.gain.gain.setValueAtTime(voice.gain.gain.value, at);
      voice.gain.gain.linearRampToValueAtTime(0, at + CUT_FADE_S);
      voice.node.stop(at + CUT_FADE_S * 2);
    } catch { /* already ended */ }
  };

  // A plain voice's playbackRate changes at `at`: the sample left plays at the new rate, so its natural end moves (keep-pitch voices keep their tempo).
  const rescaleEnd = (v, rate, at) => {
    if (v.pitchBase || !(rate > 0) || rate === v.rate) return;
    if (Number.isFinite(v.naturalEnd)) v.naturalEnd = at + Math.max(0, v.naturalEnd - at) * (v.rate / rate);
    v.rate = rate;
  };

  const stretchVotes = new WeakMap(); // scene -> { bpm, src }: sceneStretchBpm, recomputed when the playing BPM changes
  const sceneSrcBpm = (scene, bpm) => {
    const hit = stretchVotes.get(scene);
    if (hit && hit.bpm === bpm) return hit.src;
    const src = sceneStretchBpm(scene.tracks, bpm);
    stretchVotes.set(scene, { bpm, src });
    return src;
  };
  // The note's amplitude on `param` from the trigger at `when` (peak = p.vel): ATTACK ramp, HOLD, RELEASE to 0 (linear or "Curve" =
  // exponential). APPROXIMATE times, see sp16-voice-model.js envelopePlan.
  const scheduleEnv = (param, p, when) => {
    const e = p.env;
    if (!e) return;
    const peak = p.vel;
    param.setValueAtTime(e.attack > 0 ? 0 : peak, when);
    if (e.attack > 0) {
      if (e.attackCurve === 'curve') {
        param.setTargetAtTime(peak, when, e.attack / ENV_CURVE_TAU_DIVISOR);
        param.setValueAtTime(peak, when + e.attack);
      } else param.linearRampToValueAtTime(peak, when + e.attack);
    }
    if (Number.isFinite(e.releaseAt)) {
      const rs = when + e.releaseAt;
      param.setValueAtTime(peak, rs);
      if (e.releaseCurve === 'curve') {
        param.setTargetAtTime(0, rs, e.release / ENV_CURVE_TAU_DIVISOR);
        param.setValueAtTime(0, rs + e.release);
      } else param.linearRampToValueAtTime(0, rs + e.release);
    }
  };

  /**
   * HALF / PARAM step (manual, SEQUENCE page): no new sample start. The track's sounding voice takes the step's locks (pitch -> rate,
   * volume -> level, pan) at `when`; HALF also restarts its envelope there. Nothing sounds when the track is silent. Returns true when applied.
   */
  const retriggerLive = (scene, track, ev, p, when, action, bpm) => {
    const v = voices.live(track, when);
    if (!v) return false;
    try {
      // M.TMP voice: pitch only
      if (Number.isFinite(ev?.pitch)) { v.node.playbackRate.setValueAtTime(v.pitchBase ? (p.pitchRatio || 1) / v.pitchBase : p.rate, when); rescaleEnd(v, p.rate, when); }
      if (Number.isFinite(ev?.volume) && !v.tweaked) v.level.gain.setValueAtTime(p.gain, when);
      if (Number.isFinite(ev?.pan) && v.panner) v.panner.pan.setValueAtTime(p.pan, when);
      if (action === 'half') {
        const lfo = lfoOf(scene, track);
        if (lfoRestartsOn(lfo, 'half')) stripFor(scene, track, bpm, when)?.lfo?.restart?.(when); // triggerOn FullAndHalf
        v.gain.gain.cancelScheduledValues(when);
        v.gain.gain.setValueAtTime(p.vel, when);
        scheduleEnv(v.gain.gain, p, when);
        if (p.stopAt !== undefined) { // the restarted envelope decides the end (the voice book too: a later HALF or FULL sees it)
          // never past the sample's own end: a one-shot that has run out stays ended for a later HALF
          v.end = Math.min(when + p.stopAt, v.naturalEnd); v.node.stop(v.end + STOP_TAIL_S); voices.setEnd(track, v, v.end);
        }
      }
    } catch { return false; /* the voice already ended */ }
    return true;
  };

  const fire = (scene, track, ev, when, { audition = false, bpm = 0 } = {}) => {
    const pad = scene.tracks[track];
    if (!padPlays(pad)) return false; // MIDI / THRU tracks: a stale sample ref must stay silent
    const src = sourceOf(scene, track);
    if (!src || !state.ctx) return false;
    const key = keyFor(src);
    const entry = ready.get(key);
    if (!entry) { loadReady(src); return false; }
    state.clock += 1; entry.lastUsed = state.clock;
    const lfoHit = lfoHitMod(lfoOf(scene, track), when - state.lfoEpoch, bpm); // track LFO on START / LENGTH, sampled at this hit
    const p = voiceParams(pad, ev, entry.fileRate, entry.buffer.duration, {
      audition, bpm, sceneBpm: bpm > 0 ? sceneSrcBpm(scene, bpm) : null, lfoHit,
    });
    const action = audition ? 'full' : triggerAction(ev);
    if (action !== 'full') return retriggerLive(scene, track, ev, p, when, action, bpm);
    if (p.duration <= 0) return false;
    let buffer = entry.buffer;
    if (p.reverse) {
      if (!entry.rev) { entry.rev = reversedCopy(state.ctx, entry.buffer); entry.revBytes = pcmBytes(entry.rev); enforceBudget(); }
      buffer = entry.rev;
    }
    // M.TMP: the keep-pitch worklet voice (sp16-stretch.js); null while it loads or without AudioWorklet -> plain resampling
    const sv = p.keepPitch && stretchReady(state.ctx) ? createStretchVoice(state.ctx, buffer, {
      when, offset: p.offset, duration: p.duration, loop: p.loop, loopStart: p.loopStart, loopEnd: p.loopEnd, tempo: p.rate, pitch: p.pitchRatio,
    }) : null;
    const node = sv || state.ctx.createBufferSource();
    if (!sv) node.buffer = buffer;
    const gain = state.ctx.createGain(); // the note: envelope shape x vel
    const level = state.ctx.createGain(); // the track level: pad volume (or a step VOLUME lock), or the AUTO TWEAK gain
    const tweakDb = gainDbFor(scene, track);
    level.gain.value = Number.isFinite(tweakDb) ? dbToGain(tweakDb) : p.gain; // a tweak replaces the pad volume
    gain.gain.value = p.vel;
    scheduleEnv(gain.gain, p, when);
    if (p.rate !== 1 && !sv) node.playbackRate.value = p.rate;
    // source -> gain (envelope x velocity) -> level (track volume / tweak) -> panner -> strip / master. The panner is always made (when the context has one)
    // so a live PAN edit reaches the voice even when it started centred (applyLive).
    let tail = level;
    let panner = null;
    node.connect(gain);
    gain.connect(level);
    if (state.ctx.createStereoPanner) {
      panner = state.ctx.createStereoPanner();
      panner.pan.value = p.pan;
      level.connect(panner);
      tail = panner;
    }
    const strip = stripFor(scene, track, bpm, when);
    tail.connect(strip ? strip.input : state.master);
    const duckKey = fxState.keys.get(`${scene.slot}:${track}`);
    if (duckKey) tail.connect(duckKey);
    if (strip?.lfo) strip.lfo.hit(node, when); // track LFO: restart (Trigger mode) and pitch -> this voice's detune
    if (p.loop && !sv) { node.loop = true; node.loopStart = p.loopStart; node.loopEnd = p.loopEnd; }
    const voice = {
      id: state.clock, node, gain, level, panner, tail, strip, loop: p.loop, end: when + p.wallDuration, tweaked: Number.isFinite(tweakDb),
      naturalEnd: p.loop ? Infinity : when + p.duration / p.rate, rate: p.rate, // a one-shot's sample runs out here, whatever its envelope
      slot: scene.slot, track,
      pitchBase: sv ? p.pitchRatio : null,
      calc: (nextPad) => voiceParams(nextPad, ev, entry.fileRate, entry.buffer.duration, {
        audition, bpm, sceneBpm: bpm > 0 ? sceneSrcBpm(scene, bpm) : null, lfoHit,
      }), bpm,
    };
    allVoices.add(voice);
    node.onended = () => {
      allVoices.delete(voice);
      if (voice.strip?.lfo) voice.strip.lfo.release(node);
      try {
        if (sv) sv.disconnect();
        gain.disconnect();
        level.disconnect();
        tail.disconnect();
      } catch { /* gone */ }
    };
    let cuts;
    if (audition) {
      cuts = state.auditionVoice ? [{ voice: state.auditionVoice, at: when }] : []; state.auditionVoice = voice;
      state.lastAudition = { track, slice: ev?.slice ? { ...ev.slice } : null, offset: p.offset, duration: p.duration };
    } else {
      cuts = voices.trigger(track, when, p.loop && p.stopAt === undefined ? Infinity : p.wallDuration, voice, chokeGroupOf(pad));
    }
    for (const c of cuts) fadeOut(c.voice, c.at);
    node.start(when, p.offset, p.loop ? undefined : p.duration);
    if (p.stopAt !== undefined) node.stop(when + p.stopAt + STOP_TAIL_S); // a finite HOLD + RELEASE ends the voice
    return true;
  };

  // Edits reach sounding voices (no reload): volume on the voice's `level` (env x velocity stay on `gain`), pan on its panner, pitch on playbackRate; a changed
  // insert / send / bus FX chain or track LFO (sp16-lfo.js, part of the strip signature) rebuilds the strip and the voice moves onto it (the old tail rings
  // out, as on a next hit). Reverse, loop, stretch, trigger and the envelope take the next hit.
  const applyLive = (scenes) => {
    if (!state.ctx || !allVoices.size) return;
    const bySlot = new Map(scenes.map((sc) => [sc.slot, sc]));
    const now = state.ctx.currentTime;
    for (const v of allVoices) {
      const scene = bySlot.get(v.slot);
      const pad = scene?.tracks?.[v.track];
      if (!pad || !v.calc) continue;
      const p = v.calc(pad);
      if (!v.tweaked && Number.isFinite(p.gain)) v.level.gain.value = p.gain; // an AUTO TWEAK gain replaces the pad volume: left alone
      if (v.panner && Number.isFinite(p.pan)) v.panner.pan.value = p.pan;
      if (v.pitchBase) { // M.TMP worklet voice: its playbackRate is the pitch ratio over the start pitch (the tempo stays)
        const r = (p.pitchRatio || 1) / v.pitchBase;
        if (v.node.playbackRate.value !== r) v.node.playbackRate.value = r;
      } else if (Number.isFinite(p.rate) && p.rate > 0 && v.node.playbackRate.value !== p.rate) { v.node.playbackRate.value = p.rate; rescaleEnd(v, p.rate, now); }
      const strip = stripFor(scene, v.track, v.bpm, now);
      if (strip !== v.strip) {
        if (v.strip?.lfo) v.strip.lfo.release(v.node);
        try { v.tail.disconnect(); } catch { /* gone */ }
        v.tail.connect(strip ? strip.input : state.master);
        if (strip?.lfo) strip.lfo.hit(v.node, now); // the edited LFO takes this voice (pitch -> its detune; Trigger mode restarts now)
        v.strip = strip;
      }
    }
  };
  return { fadeOut, fire, applyLive };
}
