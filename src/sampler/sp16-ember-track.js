// SP-16 preview, EMBER view: the track pages (PLAYBACK, AMP ENVELOPE, LFO) and the live HOME / MIXER track knobs. Pure: dock cells and option chips
// built from the selected track's values in the shared model (scene.tracks[t]); every `turn` / `tap` ends in `onField(field, value)`, which the session
// turns into one 'trk' op of sp16-track-edit.js (the same edit list CLASSIC, the player and SAVE use).
import { panLabel, pitchLabel, stretchLabel, triggerLabel, clamp } from './sp16-preview-ui.js';
import {
  TRACK_FIELDS, trackValue, normToKnob, knobToNorm, lfoDestText,
} from './sp16-track-edit.js';
import { lfoSpeedText } from './sp16-live-voice.js';

export const TRACK_PAGES = ['playback', 'amp', 'lfo', 'tracksetting'];
export const TRACK_PAGE_TITLES = { playback: 'PLAYBACK', amp: 'AMP ENVELOPE', lfo: 'LFO', tracksetting: 'TRACK SETTING' };
const DASH = '--';
const PITCH_STEP = 100; // a knob step = 1 semitone; SHIFT = 1 cent

/**
 * The value after `delta` steps: ints by 1 (pitch by a semitone), norms by 1/127, enums and codes cycle, bools toggle. undefined when the pad lacks
 * the field.
 */
export function stepTrackField(pad, field, delta, fine = false) {
  const f = TRACK_FIELDS[field];
  const cur = trackValue(pad, field);
  if (!f || cur === undefined) return undefined;
  if (f.kind === 'bool') return !cur;
  if (f.kind === 'enum' || f.kind === 'code') {
    const at = f.values.indexOf(cur);
    if (at < 0) return f.values[delta > 0 ? Math.min(1, f.values.length - 1) : 0];
    return f.values[(at + delta + f.values.length * 8) % f.values.length];
  }
  if (f.kind === 'norm') return knobToNorm((normToKnob(cur) ?? 0) + delta);
  const n = Number(cur) || 0;
  if (field === 'pitchCent' && !fine && n % PITCH_STEP !== 0) { // off the semitone grid: the first step lands on the next semitone that way
    const snapped = (delta > 0 ? Math.ceil(n / PITCH_STEP) : Math.floor(n / PITCH_STEP)) * PITCH_STEP;
    return clamp(snapped + (delta - Math.sign(delta)) * PITCH_STEP, f.min, f.max);
  }
  const step = field === 'pitchCent' && !fine ? PITCH_STEP : 1;
  return clamp(n + delta * step, f.min, f.max);
}

const signed = (n) => (n > 0 ? `+${n}` : String(n));
const onOff = (b) => (b ? 'ON' : 'OFF');
const knob = (x, inf = false) => { const k = normToKnob(x); return k === null ? DASH : (inf && k === 127 ? 'INF' : String(k)); };
const UPPER = { OneShot: 'ONE SHOT', Gate: 'GATE', Trigger: 'TRIGGER', Free: 'FREE', SampleHold: 'SAMPLE HOLD', Full: 'FULL', FullAndHalf: 'FULL HALF' };
const up = (v) => (v === undefined || v === null ? DASH : UPPER[v] || String(v).toUpperCase());

/** Text of one field as the page shows it. */
export function fieldText(pad, field) {
  const v = trackValue(pad, field);
  if (v === undefined || v === null) return DASH;
  switch (field) {
    case 'volume': case 'amp.volumeIndex': case 'lfo.phaseOffset': return String(v);
    case 'pan': return panLabel(v);
    case 'pitchCent': return pitchLabel(v);
    case 'stretchMode': return stretchLabel(v);
    case 'triggerMode': return triggerLabel(v);
    case 'chokeGroup': return v < 0 ? 'OFF' : String(v + 1);
    case 'amp.attackNorm': return knob(v);
    case 'amp.holdNorm': case 'amp.releaseNorm': return knob(v, true);
    case 'lfo.speed': return lfoSpeedText(pad.lfo);
    case 'lfo.depth': return signed(v);
    case 'lfo.destination': return lfoDestText(v);
    default: return typeof v === 'boolean' ? onOff(v) : up(v);
  }
}

/** Ratio for the dock bar (null: no bar). */
function fieldRatio(pad, field) {
  const v = trackValue(pad, field);
  const f = TRACK_FIELDS[field];
  if (!f || v === undefined || v === null) return null;
  if (f.kind === 'norm') return clamp(v, 0, 1);
  if (f.kind === 'int') return clamp((v - f.min) / (f.max - f.min), 0, 1);
  return null;
}

/** Knobs 1-6 of each page: a field (live), a read-only value, or nothing. Labels follow the EMBER16 manual (7.7, 7.11, 7.13, 6.3). */
const PAGE_KNOBS = {
  home: [['volume', 'VOLUME', 'VOLUME'], ['pan', 'PAN', 'PAN'], ['pitchCent', 'PITCH', 'PITCH'], ['stretchMode', 'TIME STRETCH', 'STRETCH'],
    ['bLoop', 'LOOP', 'LOOP'], ['triggerMode', 'TRIGGER MODE', 'TRIG']],
  playback: [['pitchCent', 'PITCH', 'PITCH'], [null, 'START', 'START', 'startSample'], [null, 'LOOP START', 'LP START', 'loopStartSample'],
    [null, 'LENGTH', 'LENGTH', 'lengthSample'], ['bLoop', 'LOOP', 'LOOP'], ['triggerMode', 'TRIGGER MODE', 'TRIG']],
  amp: [['amp.volumeIndex', 'VELOCITY', 'VELO'], ['amp.attackNorm', 'ATTACK', 'ATTACK'], ['amp.holdNorm', 'HOLD', 'HOLD'],
    ['amp.releaseNorm', 'RELEASE', 'RELEASE'], ['triggerMode', 'TRIGGER MODE', 'TRIG'], [null, 'ENV DEST', 'ENV DEST']],
  // TRACK SETTING: the track's own settings. Knob 6 (OUT ASSIGN) is an FX-model op, not a 'trk' field: the sound dock makes it live.
  tracksetting: [['volume', 'VOLUME', 'VOLUME'], ['pan', 'PAN', 'PAN'], ['triggerMode', 'TRIGGER MODE', 'TRIG'],
    ['chokeGroup', 'CHOKE GROUP', 'CHOKE'], ['stretchMode', 'PLAYBACK MODE', 'PB MODE'], [null, 'OUT ASSIGN', 'OUT']],
  lfo: [['lfo.speed', 'SPEED', 'SPEED'], ['lfo.depth', 'DEPTH', 'DEPTH'], ['lfo.phaseOffset', 'PHASE OFFSET', 'PHASE'],
    [null, 'DEST 2', 'DEST 2'], [null, 'DEPTH 2', 'DEPTH 2'], ['lfo.destination', 'DESTINATION', 'DEST']],
};
/** Option chips (tap = next value) under the rings of each page. */
const PAGE_CHIPS = {
  playback: [['bReverse', 'REVERSE'], ['stretchMode', 'TIME STRETCH'], ['chokeGroup', 'CHOKE']],
  amp: [['amp.bVelocityEffective', 'VELOCITY'], ['amp.bSync', 'SYNC'], ['amp.bBypass', 'BYPASS']],
  tracksetting: [['triggerMode', 'TRIGGER MODE'], ['chokeGroup', 'CHOKE'], ['stretchMode', 'PLAYBACK MODE'], ['bLoop', 'LOOP'], ['bReverse', 'REVERSE']],
  lfo: [['lfo.type', 'SHAPE'], ['lfo.triggerMode', 'MODE'], ['lfo.triggerOn', 'TRIGGER ON'], ['lfo.sync', 'SYNC'], ['lfo.bypass', 'BYPASS']],
};
const LOCK = new Set(['volume', 'pan']);

/**
 * The six dock cells of a track page ('home', 'playback', 'amp', 'lfo') for `pad`. `onField(field, value)` is called by a turn; `enabled` false (no pad,
 * MIDI track) leaves every cell read-only. A field the file does not hold is drawn dim with "--".
 */
export function trackDock({
  page, pad, enabled = true, shift = false, onField, volumeRaw = null,
}) {
  const knobs = PAGE_KNOBS[page];
  if (!knobs) return [];
  return knobs.map(([field, label, short, readKey], i) => {
    const id = `${page}-knob-${i + 1}`;
    if (!field) {
      const v = readKey && pad ? pad[readKey] : undefined;
      return { id, label, short, text: Number.isFinite(v) ? String(v) : DASH, ratio: null, lockable: false, turn: null };
    }
    const has = !!pad && trackValue(pad, field) !== undefined;
    const tweaked = field === 'volume' && volumeRaw !== null; // AUTO TWEAK owns the level while it is on (the preview's own gain, not the file)
    const blank = page === 'home' && field !== 'volume' && field !== 'pan' && !pad?.sample; // HOME shows a sample's settings only on a track with a sample
    const live = has && enabled && !!onField && !tweaked && !blank;
    return {
      id,
      label,
      short,
      text: tweaked ? String(volumeRaw) : has && !blank ? fieldText(pad, field) : DASH,
      ratio: tweaked ? clamp(volumeRaw / 127, 0, 1) : has && !blank && field === 'volume' ? fieldRatio(pad,
        field) : has && page !== 'home' ? fieldRatio(pad, field) : null,
      lockable: LOCK.has(field),
      field,
      turn: live ? (delta) => { const next = stepTrackField(pad, field, delta, shift); if (next !== undefined) onField(field, next); } : null,
    };
  });
}

/** Option chips of a track page: { key, field, label, text, tap|null }. */
export function trackChips({
  page, pad, enabled = true, onField,
}) {
  return (PAGE_CHIPS[page] || []).map(([field, label]) => {
    const has = !!pad && trackValue(pad, field) !== undefined;
    return {
      key: field.replace(/^(amp|lfo)\./, '').toLowerCase(), field, label, text: has ? fieldText(pad, field) : DASH,
      tap: has && enabled && onField ? () => { const next = stepTrackField(pad, field, 1); if (next !== undefined) onField(field, next); } : null,
    };
  });
}

/** What the page tells the user: what the preview plays live, what it only stores. */
export function trackNotes(page, pad) {
  if (!pad) return 'NO TRACK DATA';
  if (page === 'lfo') {
    if (!pad.lfo) return 'NO LFO DATA ON THIS TRACK';
    return 'PREVIEW PLAYS PITCH, VELOCITY, VOLUME AND PAN. OTHER DESTINATIONS, RANDOM AND PHASE ARE SAVED ONLY';
  }
  if (page === 'amp') return pad.ampEnv ? 'ATTACK AND RELEASE PLAY ON THE NEXT HIT. HOLD AND SYNC ARE SAVED ONLY' : 'NO AMP ENVELOPE DATA ON THIS TRACK';
  if (page === 'tracksetting') return 'TRIGGER, CHOKE AND PLAYBACK MODE PLAY ON THE NEXT HIT. RETRIGGER SPEED IS NOT IN THIS MODEL YET';
  if (page === 'playback') return 'PITCH PLAYS LIVE. LOOP, REVERSE, STRETCH AND TRIGGER PLAY ON THE NEXT HIT';
  return '';
}

/** Dock tab text of a track page. */
export const trackTabText = (page, track) => `TRACK ${track + 1} ${TRACK_PAGE_TITLES[page] || ''}`.trim();
