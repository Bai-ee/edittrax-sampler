// SP-16 preview: the live part of a playing voice. An edit on an EMBER (or CLASSIC) page reaches a voice that is already sounding, with no reload
// (sp16-preview-player.js applyLive): volume on its `level` node, pan on its panner, pitch on playbackRate, and the track LFO / FX through its rebuilt strip.
// The LFO itself is the one engine in sp16-lfo.js; this file only reads it for the SPEED text and for snapshots.
import { lfoFromLeaves, lfoRateHz, LFO_SYNC_STEPS } from './sp16-lfo.js';
import { ladderPick } from './sp16-fx-sync.js';
import { DEFAULT_BPM } from './sp16-timing.js';

/** Text of the SPEED knob from the reader's pad.lfo: the engine's rate (Hz or seconds a cycle) when free, steps a cycle when synced. */
export function lfoSpeedText(raw) {
  const lfo = lfoFromLeaves(raw);
  if (!lfo || !Number.isFinite(lfo.speed)) return '--';
  if (lfo.sync) { const st = ladderPick(LFO_SYNC_STEPS, lfo.speed); return `${st < 1 ? '1/2' : st} ST`; } // 16th steps a cycle (sp16-lfo.js)
  const hz = lfoRateHz(lfo, DEFAULT_BPM);
  return hz >= 1 ? `${hz.toFixed(1)}HZ` : `${(1 / hz).toFixed(1)}S`;
}

/** A snapshot of the live nodes of a voice (the e2e reads it through the player's liveState). `lfo` is the strip's LFO controller (sp16-lfo.js applyLfo). */
export function voiceSnapshot(voice) {
  const l = voice.strip?.lfo;
  return {
    id: voice.id, slot: voice.slot, track: voice.track, rate: voice.node?.playbackRate?.value ?? null,
    level: voice.level?.gain?.value ?? null, pan: voice.panner?.pan?.value ?? null,
    lfo: l ? { target: l.kind, hz: l.hz, amount: l.scale?.gain?.value ?? null } : null,
  };
}
