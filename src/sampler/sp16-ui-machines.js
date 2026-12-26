// Loop Studio SP-16 PREVIEW unit: small state machines and readouts (bar keys, SCENE flow, transport, mute pads, HOME parameter readouts).
import { clamp, pageCount, panLabel, pitchLabel, stretchLabel, triggerLabel } from './sp16-ui-format.js';

// ── bar keys 1-4: which bar the 16 step keys show (selected) vs the bar that is playing vs pattern length ──
export const BAR_COUNT = 4;
/** The 16 steps shown for bar index 0..3 (zero-based): [first, last]. */
export const barSteps = (bar) => { const b = clamp(Math.floor(bar) || 0, 0, 3); return [b * 16, b * 16 + 15]; };
/** Bar key states. Normal: only the selected bar is pressed. Length mode: keys 1..N (N = bars in the length) are pressed and blue. */
export function barKeyStates({ selBar = 0, length = 16, lengthMode = false } = {}) {
  const n = pageCount(length);
  return Array.from({ length: BAR_COUNT }, (_, i) => ({
    n: i + 1, pressed: lengthMode ? i < n : i === selBar, blue: lengthMode && i < n, inRange: i < n,
  }));
}
/** Playback bar LEDs. Normal: the PLAYING bar (-1 = none) is green. Length mode: bars 1..N blue (the length). */
export function barLedStates({ lengthMode = false, length = 16, playBar = -1 } = {}) {
  const n = pageCount(length);
  return Array.from({ length: BAR_COUNT }, (_, i) => (lengthMode ? { on: i < n, tone: 'blue' } : { on: i === playBar, tone: 'green' }));
}
/** "LENGTH 24" text for the screen, steps 8..256 (a long pattern is 65..256). */
export const lengthText = (length) => `LENGTH ${clamp(Math.floor(Number(length)) || 16, 8, 256)}`;

// ── SCENE select: scene key previews, a pattern key commits, SCENE again confirms, leaving any other way restores ──
// phase: off | scene (step keys = scenes) | pattern (a scene is previewed, step keys = its patterns).
// `saved` is the scene/pattern before entering; the file selection only changes on a commit.
export const SCENE_FLOW_OFF = { phase: 'off', preview: null, saved: null };
/**
 * @returns {{ state, commit: {scene, pattern}|null, restore: {scene, pattern}|null }}
 * enter {cur}: SCENE pressed from off. pickScene {slot}: previews. pickPattern {index}: commits the preview with that pattern.
 * confirm: SCENE pressed again: commits the preview (pattern 0 of it, or the saved pattern when the scene did not change), else just leaves.
 * cancel: any other exit: the old scene is restored (nothing was committed).
 */
export function sceneFlow(state, action) {
  const s = state || SCENE_FLOW_OFF;
  switch (action.type) {
    case 'enter':
      return { state: { phase: 'scene', preview: null, saved: { scene: action.cur.scene, pattern: action.cur.pattern } }, commit: null, restore: null };
    case 'pickScene':
      if (s.phase === 'off') return { state: s, commit: null, restore: null };
      return { state: { ...s, phase: 'pattern', preview: action.slot }, commit: null, restore: null };
    case 'pickPattern':
      if (s.phase !== 'pattern' || s.preview === null) return { state: s, commit: null, restore: null };
      return { state: SCENE_FLOW_OFF, commit: { scene: s.preview, pattern: action.index }, restore: null };
    case 'confirm': {
      if (s.phase === 'off') return { state: s, commit: null, restore: null };
      if (s.preview === null) return { state: SCENE_FLOW_OFF, commit: null, restore: null };
      const keep = s.saved && s.saved.scene === s.preview ? s.saved.pattern : 0;
      return { state: SCENE_FLOW_OFF, commit: { scene: s.preview, pattern: keep }, restore: null };
    }
    case 'cancel':
      if (s.phase === 'off') return { state: s, commit: null, restore: null };
      return { state: SCENE_FLOW_OFF, commit: null, restore: s.preview !== null && s.saved ? { ...s.saved } : null };
    default:
      return { state: s, commit: null, restore: null };
  }
}

// ── MUTE mode ──
/**
 * A pad hit in MUTE mode. `muted` = effective mute per track (16 booleans), `solo` = { track, before } | null.
 * Plain: toggle that track (ends any solo emulation). SHIFT: mute every other track; the same pad again restores the earlier state.
 * @returns {{ muted: boolean[], solo: object|null }}
 */
export function mutePadHit({ muted, solo = null }, track, shift = false, count = 16) {
  const cur = Array.from({ length: count }, (_, i) => !!muted[i]);
  if (!shift) {
    cur[track] = !cur[track];
    return { muted: cur, solo: null };
  }
  if (solo && solo.track === track) return { muted: solo.before.slice(), solo: null };
  const before = solo ? solo.before : cur.slice();
  return { muted: cur.map((_, i) => i !== track), solo: { track, before } };
}

// ── transport: PLAY pauses / resumes, STOP once lets tails ring, STOP twice silences ──
export const TRANSPORT_STOPPED = { phase: 'stopped', tails: false };
/** key 'play' | 'stop'. effect: start | pause | resume | stopSoft | stopHard. */
export function transport(state, key) {
  const s = state || TRANSPORT_STOPPED;
  if (key === 'play') {
    if (s.phase === 'stopped') return { state: { phase: 'playing', tails: false }, effect: 'start' };
    if (s.phase === 'playing') return { state: { phase: 'paused', tails: false }, effect: 'pause' };
    return { state: { phase: 'playing', tails: false }, effect: 'resume' };
  }
  if (s.phase === 'stopped') return { state: { phase: 'stopped', tails: false }, effect: 'stopHard' };
  return { state: { phase: 'stopped', tails: true }, effect: 'stopSoft' };
}

// ── pending (queued) pattern text ──
/** "NEXT 06" while a pattern (or scene+pattern) is queued at the pattern end, else ''. */
export function nextText(playing, shownPattern, queuedPattern) {
  if (!playing || !Number.isInteger(queuedPattern) || queuedPattern === shownPattern) return '';
  return `NEXT ${String(queuedPattern + 1).padStart(2, '0')}`;
}

// ── HOME parameter readouts for the six encoders (labels as on the unit) ──
export const PARAM_LABELS = ['VOLUME', 'PAN', 'PITCH', 'TIME STRETCH', 'LOOP', 'TRIGGER MODE'];
/** [label, value text] for parameter i (0..5) of a pad. */
export function paramReadout(pad, i) {
  const has = !!pad?.sample;
  const dash = '--';
  const value = [
    Number.isFinite(pad?.volume) ? String(pad.volume) : dash,
    pad ? panLabel(pad.pan) : dash,
    has ? pitchLabel(pad.pitchCent) : dash,
    has ? stretchLabel(pad.stretchMode) : dash,
    has ? (pad.bLoop ? 'ON' : 'OFF') : dash,
    has ? triggerLabel(pad.triggerMode) : dash,
  ][clamp(i, 0, 5)];
  return [PARAM_LABELS[clamp(i, 0, 5)], value];
}
/** Short tile attribute texts: { attr: 'SMPL'|'THRU', loop: bool, stretch, trigger: 'GATE'|'ONE SHOT' }. */
export function tileAttrs(pad) {
  return {
    attr: pad?.instrument === 'Thru' ? 'THRU' : 'SMPL',
    loop: !!pad?.bLoop,
    stretch: stretchLabel(pad?.stretchMode),
    trigger: pad?.triggerMode === 'Gate' ? 'GATE' : 'ONE SHOT',
  };
}
