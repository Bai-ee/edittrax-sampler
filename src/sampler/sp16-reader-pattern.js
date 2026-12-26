// Loop Studio: one scene's patterns (steps, locks, extension steps, follow, timing, mutes) -> the reader's plain pattern records.

import {
  stepFromBytes, stepToBytes, STEP_BYTES, unpackParam, PARAM_ID_VELOCITY, PARAM_WORD_BASE, NO_LOCK, readProbability, isSet, DEFAULT_TRIGGER_FLAGS,
} from './ember/pattern/step-word.mjs';
import { effectiveLength, unpackExtension, STOCK_STEPS } from './ember/pattern/long-pattern.mjs';
import { unpackMuteMask } from './ember/scene/mutes.mjs';
import { parseNodeName } from './ember/scene/banks.mjs';
import { unpackFollow, ACT } from './ember/scene/follow.mjs';
import { unpackTrackTiming, DEFAULT_RATE } from './ember/scene/track-timing.mjs';
import { decodeSliceTrigger } from './sp16-slice-codec.js';
import { decodePatternEvents, SP16_PATTERN_BYTES } from './sp16-pattern-codec.js';
import { leafValue, readFlags16, inflateZlib } from './sp16-reader-tree.js';
import { LEGACY_STEPS_BYTES, decodeLegacyCoordinates } from './sp16-reader-legacy.js';

// Per-step parameter lock ids (id k lives in word k + 3). Only VELOCITY / PROB / the slice ids are proven against device
// saves; the rest are the format notes' names, checked against the corpus distribution.
export const STEP_LOCK = {
  pitch: 0x0, // cents (-2400..2400 seen as -1200, +500, +700 ...)
  hold: 0x6, // raw, meaning UNVERIFIED (large frame-like values)
  stepOffset: 0xa, // microtiming, raw units (see sp16-voice-model.js OFFSET_TICKS_PER_UNIT)
  retrigCount: 0xb,
  retrigSpeed: 0xc, // speed index
  volume: 0xd,
  pan: 0xe,
  send: 0xf,
};

/**
 * Trigger type of a set step from word 2 (manual: FULL / HALF / PARAM). 0xF = FULL; without the sample bit (bit 0): bit 1 = HALF, else PARAM (8
 * seen). INFERRED.
 */
export function triggerTypeOf(flags) {
  if (!Number.isInteger(flags) || flags === 0 || flags === DEFAULT_TRIGGER_FLAGS || (flags & 1)) return 'full';
  return flags & 2 ? 'half' : 'param';
}

/**
 * Locks of one step's words; keys only when the step holds them (so a plain step reads the same without them):
 * velocity 0..127, prob 1..45, pitch (cents), hold (raw), stepOffset (raw), retrigCount, retrigSpeed, volume, pan, send, and
 * trig 'half' | 'param' (+ trigFlags raw) when the step is not a FULL trigger.
 */
function stepExtras(words) {
  const extras = {};
  const v = unpackParam(words[PARAM_ID_VELOCITY + PARAM_WORD_BASE]);
  if (v.id === PARAM_ID_VELOCITY && v.value !== NO_LOCK && v.value >= 0 && v.value <= 127) extras.velocity = v.value;
  const p = readProbability(words);
  if (p.value > 0) extras.prob = p.value;
  // A flags word of 0 is no device-written step (the unit writes 15, or 8 for a PARAM trigger): a zero-filled template record, whose
  // zero words would all read as "pitch locked to 0". Such a record carries no other locks.
  if (words[2] === 0) return extras;
  for (const [name, id] of Object.entries(STEP_LOCK)) {
    const w = unpackParam(words[id + PARAM_WORD_BASE]);
    if (w.id === id && w.value !== NO_LOCK) extras[name] = w.value;
  }
  const trig = triggerTypeOf(words[2]);
  if (trig !== 'full') { extras.trig = trig; extras.trigFlags = words[2]; }
  return extras;
}

/** Slice window of a step's words (an extension step has no byte record): { slice } | { sliceUnrecognized: true } | {} for a plain trigger. */
function sliceOfWords(words) {
  const slice = decodeSliceTrigger(stepToBytes(words, new Uint8Array(STEP_BYTES)));
  if (slice) return { slice: { startFrame: slice.startFrame, lengthFrames: slice.lengthFrames } };
  return slice === undefined ? { sliceUnrecognized: true } : {};
}

/** `sp16xFollow` (packed int) -> a rule { act, bars, count, chance, target }, or null when absent / OFF. */
export function readFollow(value) {
  if (!Number.isInteger(value)) return null;
  const rule = unpackFollow(value);
  return rule.act === ACT.OFF ? null : rule;
}

/** Per-track loop length / start / rate lists and the pattern reset: { lengths, starts, rates, reset } or null when everything is default. */
function readTiming(pat) {
  const t = unpackTrackTiming({ sp16appLength: leafValue(pat, 'sp16appLength'), sp16appStart: leafValue(pat, 'sp16appStart'),
    sp16appRate: leafValue(pat, 'sp16appRate') });
  const resetRaw = leafValue(pat, 'sp16appReset');
  const reset = Number.isInteger(resetRaw) && resetRaw >= 1 && resetRaw <= 6 ? resetRaw : 0;
  const plain = reset === 0 && t.lengths.every((v) => v === 0) && t.starts.every((v) => v === 0) && t.rates.every((v) => v === DEFAULT_RATE);
  return plain ? null : { ...t, reset };
}

export async function readPatterns(scene, slot, warnings) {
  const out = [];
  const nodes = scene.containers.filter((c) => parseNodeName(c.key)?.kind === 'pattern'); // PatternData0..15 and Sp16xPatternData16..63 (banks)
  for (const pat of nodes) {
    const index = parseNodeName(pat.key).index;
    const label = `scene ${slot} pattern ${index}`;
    const pattern = {
      index,
      length: leafValue(pat, 'Length'),
      realLength: effectiveLength(leafValue(pat, 'Length'), leafValue(pat, 'sp16appPatternLength')),
      events: [],
      extEvents: [],
      trackMutes: readFlags16(pat.leafByKey.get('TrackMutes')),
      trackSolos: readFlags16(pat.leafByKey.get('TrackSolos')),
    };
    const follow = readFollow(leafValue(pat, 'sp16xFollow'));
    if (follow) pattern.follow = follow;
    const timing = readTiming(pat);
    if (timing) pattern.timing = timing;
    const appMutes = unpackMuteMask(leafValue(pat, 'sp16appMutes'));
    const appSolos = unpackMuteMask(leafValue(pat, 'sp16appSolos'));
    if (appMutes.saved) pattern.appMutes = appMutes.tracks;
    if (appSolos.saved) pattern.appSolos = appSolos.tracks;
    const steps = pat.leafByKey.get('Steps');
    if (!steps || steps.type !== 'binary') {
      warnings.push(`${label}: Steps missing`);
    } else {
      try {
        const raw = await inflateZlib(steps.var.value);
        if (raw.byteLength === LEGACY_STEPS_BYTES) {
          // Older firmware projects (the factory demos) use 112-byte records; only the coordinate pair is read.
          pattern.events = decodeLegacyCoordinates(raw);
          pattern.legacy = true; // APPROXIMATE, unproven: do not play
          warnings.push(`${label}: legacy 112-byte step records (coordinates only, approximate)`);
        } else {
          if (raw.byteLength !== SP16_PATTERN_BYTES) throw new RangeError(`Steps is ${raw.byteLength} bytes`);
          pattern.events = decodePatternEvents(raw).map((e) => {
            const ev = { trackIndex: e.trackIndex, stepIndex: e.stepIndex };
            if (e.slice) ev.slice = { startFrame: e.slice.startFrame, lengthFrames: e.slice.lengthFrames };
            else if (e.slice === undefined) ev.sliceUnrecognized = true;
            return Object.assign(ev, stepExtras(stepFromBytes(raw, (e.trackIndex * STOCK_STEPS + e.stepIndex) * STEP_BYTES)));
          });
        }
      } catch (error) {
        warnings.push(`${label}: ${error.message}`);
      }
    }
    const extLeaf = pat.leafByKey.get('sp16appSteps');
    if (pattern.realLength > STOCK_STEPS && extLeaf?.type === 'binary') {
      try {
        const ext = unpackExtension(await inflateZlib(extLeaf.var.value));
        if (!ext) throw new RangeError('sp16appSteps size is not n*16*38*4');
        for (let t = 0; t < ext.tracks.length; t += 1) {
          for (let k = 0; k < ext.n; k += 1) {
            if (isSet(ext.tracks[t][k])) pattern.extEvents.push({ trackIndex: t, stepIndex: STOCK_STEPS + k,
              ...sliceOfWords(ext.tracks[t][k]), ...stepExtras(ext.tracks[t][k]) });
          }
        }
        pattern.extEvents.sort((a, b) => a.stepIndex - b.stepIndex || a.trackIndex - b.trackIndex);
      } catch (error) {
        warnings.push(`${label}: sp16appSteps ${error.message}`);
      }
    }
    out.push(pattern);
  }
  out.sort((a, b) => a.index - b.index);
  return out;
}
