// Loop Studio — SP-16 PREVIEW voice parameters: the pure maths of one hit (stretch tempo, pitch, window, envelope).

import { levelOf, lockedPad, envelopePlan } from './sp16-voice-model.js';
import { keepsPitch, MT_PITCH_MAX_CENTS } from './sp16-stretch.js';
import { DEFAULT_SAMPLE_RATE } from './sp16-audio-helpers.js';
import { clamp, centsToRatio } from './sp16-math.js';
import { SP16_MT_SAMPLE_RATE } from './sp16-timing.js';

const PAD_VOLUME_UNITY = 100; // raw pad volume that plays at gain 1 (the default when the pad has none)
const PAD_VOLUME_MAX_GAIN = 1.27; // the loudest raw pad volume (127 / 100, rounded)
const PAD_PAN_FULL = 64; // raw pan at which the voice is fully left / right
const MAX_RATE = 4;
const MIN_RATE = 0.25;

/** Frames a file may miss a whole beat count by and still count as whole (the compiler rounds each step). */
const STRETCH_SLACK_FRAMES = 2;
const STRETCH_RANGE = 1.25; // a source tempo is looked for within BPM / 1.25 .. BPM x 1.25
const STRETCH_ROUND_TOLERANCE = 0.03; // no clean tempo: lock to the nearest whole beat count only when it is within 3 %
const STRETCH_VOTE_RATE = SP16_MT_SAMPLE_RATE; // the scene vote reads pad lengths as 44.1 kHz frames (the unit's rate); each voice re-checks at its file's rate

const isStretched = (pad) => pad?.stretchMode === 'Resample' || pad?.stretchMode === 'MT';
/** True when `frames` is a whole number (>= 1) of beats at tempo `t`, within the slack. */
function wholeBeats(frames, fileRate, t) {
  const perBeat = (fileRate * 60) / t;
  const n = Math.round(frames / perBeat);
  return n >= 1 && Math.abs(frames - n * perBeat) <= STRETCH_SLACK_FRAMES;
}

/**
 * The source tempo the stretched pads of a scene share, or null. The unit reads each sample's tempo from its sidecar (bar = loop
 * length in bars over the whole file); packages and scenes do not carry the sidecar, so the preview INFERS it: the tempo (the playing
 * BPM, or a whole BPM within BPM/1.25..BPM*1.25) at which the most stretched pads are a whole number of beats long; a tie goes to the
 * tempo nearest the playing BPM. Stems rendered together share one tempo, so this picks it where one file length alone is ambiguous
 * (2352000 frames are whole beats at 117 and at 126 BPM; the scene's other stems settle 126). Our own exports (every pad a whole
 * number of beats at the song BPM) give the playing BPM, so they keep rate 1.
 */
export function sceneStretchBpm(tracks, bpm) {
  if (!(bpm > 0)) return null;
  const lengths = (tracks || []).filter((t) => isStretched(t) && t.lengthSample > 0).map((t) => t.lengthSample);
  if (!lengths.length) return null;
  const score = (t) => lengths.reduce((n, f) => n + (wholeBeats(f, STRETCH_VOTE_RATE, t) ? 1 : 0), 0);
  let best = bpm;
  let bestScore = score(bpm);
  for (let t = Math.ceil(bpm / STRETCH_RANGE); t <= Math.floor(bpm * STRETCH_RANGE); t += 1) {
    const sc = score(t);
    if (sc > bestScore || (sc === bestScore && sc > 0 && Math.abs(t - bpm) < Math.abs(best - bpm))) { best = t; bestScore = sc; }
  }
  return bestScore > 0 ? best : null;
}

/**
 * Source tempo of one stretched sample, or null (then it plays at its own speed). `frames` = the whole file in its own frames (as the
 * sidecar's sampleNum). Order: the scene's shared tempo (sceneStretchBpm) when the file is whole beats at it; the playing BPM when the
 * file is whole beats at it; the whole BPM within range nearest the playing BPM at which it is whole beats; the nearest whole beat count
 * when within 3 %; else null (one-shots shorter than a beat, odd lengths).
 */
export function stretchSourceBpm(frames, fileRate, bpm, sceneBpm = null) {
  if (!(frames > 0) || !(fileRate > 0) || !(bpm > 0)) return null;
  if (sceneBpm > 0 && wholeBeats(frames, fileRate, sceneBpm)) return sceneBpm;
  if (wholeBeats(frames, fileRate, bpm)) return bpm;
  let best = null;
  for (let t = Math.ceil(bpm / STRETCH_RANGE); t <= Math.floor(bpm * STRETCH_RANGE); t += 1) {
    if (wholeBeats(frames, fileRate, t) && (best === null || Math.abs(t - bpm) < Math.abs(best - bpm))) best = t;
  }
  if (best !== null) return best;
  const beats = (frames * bpm) / (fileRate * 60);
  const near = Math.round(beats);
  if (near >= 1 && Math.abs(beats - near) / near <= STRETCH_ROUND_TOLERANCE) return (near * fileRate * 60) / frames;
  return null;
}

/** Stretch playback rate of a pad at `bpm`: BPM / source tempo for RSMPL / M.TMP pads, else 1 (also 1 when no source tempo is found). */
export function stretchRate(pad, frames, fileRate, bpm, sceneBpm = null) {
  if (!isStretched(pad)) return 1;
  const src = stretchSourceBpm(frames, fileRate, bpm, sceneBpm);
  return src ? clamp(bpm / src, MIN_RATE, MAX_RATE) : 1;
}

/** M.TMP pitch ratio (pad pitchCent or a step PITCH lock), clamped to the manual's +-12 semitones; 1 when none. */
function mtPitchRatio(pad) {
  const cents = pad?.pitchCent;
  if (!Number.isFinite(cents) || cents === 0) return 1;
  return centsToRatio(clamp(cents, -MT_PITCH_MAX_CENTS, MT_PITCH_MAX_CENTS));
}

/** pitchCent -> playback rate, stretch Off only (RSMPL has no pitch; M.TMP pitch is mtPitchRatio, played by the stretch worklet). */
function pitchRate(pad) {
  const cents = pad?.pitchCent;
  if (!Number.isFinite(cents) || cents === 0) return 1;
  if (pad.stretchMode && pad.stretchMode !== 'Off') return 1;
  return clamp(centsToRatio(cents), MIN_RATE, MAX_RATE);
}

/**
 * How one trigger sounds. `offset`/`duration` are seconds into the buffer to PLAY (reverse: into the reversed copy).
 * ev.slice (startFrame/lengthFrames, file frames) wins over the pad region. Whole file when lengthSample <= 0.
 * `loop` (pad bLoop, not on audition) loops from loopStartSample to the end of the region.
 * Also: `rate` (pitchCent, or the stretch rate at `bpm` for RSMPL / M.TMP pads, see stretchRate; `sceneBpm` = sceneStretchBpm), `wallDuration` (clock
 * seconds the voice lasts = duration / rate), `vel` (note gain 0..1,
 * levelOf: the velocity lock when velocity is effective, times the AMP VELOCITY knob volumeIndex / 127), `env` (sp16-voice-model.js envelopePlan, null =
 * flat) and `stopAt` (clock seconds after the trigger at which a finite HOLD + RELEASE ends the voice; `wallDuration` is cut to it).
 */
export function voiceParams(padIn, ev, fileRate, bufferDuration, {
  audition = false, bpm = 0, sceneBpm = null, lfoHit = null,
} = {}) {
  const pad = lockedPad(padIn, ev); // step PITCH / VOLUME / PAN locks replace the pad's own values (sp16-voice-model.js)
  const rate = fileRate > 0 ? fileRate : DEFAULT_SAMPLE_RATE;
  const total = Math.max(0, bufferDuration);
  let start;
  let len;
  if (ev?.slice && Number.isFinite(ev.slice.startFrame) && ev.slice.lengthFrames > 0) {
    start = ev.slice.startFrame / rate;
    len = ev.slice.lengthFrames / rate;
  } else {
    start = Math.max(0, pad?.startSample || 0) / rate;
    len = pad?.lengthSample > 0 ? pad.lengthSample / rate : total - start;
  }
  if (lfoHit) ({ start, len } = lfoWindow(lfoHit, start, len, total));
  start = clamp(start, 0, total);
  const end = Math.min(total, start + Math.max(0, len));
  let offset = start;
  const duration = Math.max(0, end - start);
  const reverse = !!pad?.bReverse;
  if (reverse) offset = total - end;
  const vol = Number.isFinite(pad?.volume) ? pad.volume : PAD_VOLUME_UNITY;
  const gain = clamp(vol / PAD_VOLUME_UNITY, 0, PAD_VOLUME_MAX_GAIN);
  const pan = clamp((Number.isFinite(pad?.pan) ? pad.pan : 0) / PAD_PAN_FULL, -1, 1);
  const loop = !!pad?.bLoop && !audition && !reverse;
  const loopStart = loop ? Math.min(end, Math.max(start, (pad.loopStartSample || 0) / rate)) : 0;
  const speed = pitchRate(pad) * stretchRate(pad, Math.round(total * rate), rate, bpm, sceneBpm);
  const keep = keepsPitch(pad) ? { keepPitch: true, pitchRatio: mtPitchRatio(pad) } : null; // M.TMP: speed = tempo only; pitch apart
  const region = duration / speed;
  const env = envelopePlan(pad, loop ? Infinity : region, { bpm }); // ATTACK / HOLD / RELEASE; a finite HOLD ends the voice (also a loop)
  const envEnd = env && Number.isFinite(env.end) ? env.end : Infinity;
  const wallDuration = loop ? (Number.isFinite(envEnd) ? envEnd : region) : Math.min(region, envEnd);
  const vel = levelOf(pad, ev); // AMP VELOCITY: velocity lock x the envelope VELOCITY knob, or the knob alone (sp16-voice-model.js)
  return {
    offset, duration, reverse, gain, pan, loop, loopStart: loop ? loopStart : undefined, loopEnd: loop ? end : undefined, rate: speed, wallDuration,
    vel, env, stopAt: Number.isFinite(envEnd) ? envEnd : undefined,
    ...keep,
  };
}

/** Shortest window a LENGTH LFO can leave (seconds). */
const LFO_MIN_LEN_S = 0.005;
/**
 * Track LFO START / LENGTH on one hit (sp16-lfo.js lfoHitMod, value -1..1 with depth). ASSUMED scale: full depth moves START by one region
 * length and scales LENGTH between 0 and 2 x the region; the window stays inside the file.
 */
export function lfoWindow(hit, start, len, total) {
  if (!hit || !hit.value) return { start, len };
  if (hit.kind === 'start') {
    const s = clamp(start + hit.value * len, 0, Math.max(0, total - LFO_MIN_LEN_S));
    return { start: s, len };
  }
  if (hit.kind === 'length') return { start, len: Math.max(LFO_MIN_LEN_S, len * (1 + hit.value)) };
  return { start, len };
}

/**
 * A pad's choke group, or -1 for none. The evidence fixtures and sp16-project-writer's neutral track both store -1
 * for "off" on every track; no file proves what 0 means (group 0, or off). Only values > 0 are treated as a group,
 * so an unproven 0 can never silence another track.
 */
export function chokeGroupOf(pad) {
  const c = pad?.chokeGroup;
  return Number.isInteger(c) && c > 0 ? c : -1;
}
