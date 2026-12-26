// SP-16 PREVIEW "AUTO TWEAK": a standard setup so everything is audible and balanced. Pure and deterministic (no DOM, no fs).
//
// RULES
//  1. Role: sp16RoleFromName(sample file name) or 'smp'. Target = perceived RMS dBFS per role (TARGET_RMS_DB below): drums sit
//     under the melodic parts, as real library medians do (drums pulled down, sustained/melodic material hot).
//  2. gainDb = target - rmsDb, clamped to [-24, +12]. Peak guard: peakDb + gainDb <= -1 (the guard wins over the clamp).
//  3. Bus headroom: power-sum the resulting levels (rmsDb + gainDb) of the tracks with events in the busiest pattern. When the
//     sum is above -3 dBFS, every gain gets one global trim (sum -> -3). Never raises anything.
//  4. volumeRaw = clamp(round(100 * 10^(gainDb/20)), 0, 127): the equivalent SP-16 raw volume (100 = neutral), for display/export.
//  5. Hear everything: a pad that has events in any pattern but muteSetting in the file gets unmute:true. No-event pads are left alone.
//  6. Loop: only a SUGGESTION. A pad whose sample is longer than its longest pattern, with role loop/full/pad/keys and bLoop off,
//     gets loop:true; otherwise loop keeps the file's bLoop value.
//  7. No analysis for a pad -> gainDb 0, no change (volumeRaw echoes the file's volume).
import { sp16RoleFromName } from './sp16-sample-names.js';

export const TARGET_RMS_DB = Object.freeze({
  kick: -12, snare: -16, clap: -16, hat: -22, ohat: -22, perc: -20, rim: -20, tom: -20, shaker: -20, ride: -24, crash: -24,
  bass: -14, sub: -14, keys: -18, pad: -18, stab: -18, chord: -18, lead: -18, vox: -15, loop: -16, drums: -16, full: -14,
  fx: -22, atmos: -22, smp: -18, other: -18,
});
export const GAIN_MIN_DB = -24;
export const GAIN_MAX_DB = 12;
export const PEAK_CEILING_DB = -1;
export const BUS_CEILING_DB = -3;
const LOOP_ROLES = new Set(['loop', 'full', 'pad', 'keys']);
const FLOOR_DB = -120;
const toDb = (x) => (x > 1e-6 ? 20 * Math.log10(x) : FLOOR_DB);
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const round1 = (v) => Math.round(v * 10) / 10;

/** { peakDb, rmsDb, lengthSec } of decoded PCM. RMS: whole file when longer than 1 s, else the loudest 400 ms window. */
export function analyzeSample(channels, sampleRate) {
  const chs = (channels || []).filter((c) => c && c.length);
  if (!chs.length || !(sampleRate > 0)) return { peakDb: FLOOR_DB, rmsDb: FLOOR_DB, lengthSec: 0 };
  const n = Math.max(...chs.map((c) => c.length));
  let peak = 0;
  const sq = new Float64Array(n + 1); // prefix sums of mono power
  for (let i = 0; i < n; i += 1) {
    let sum = 0;
    for (const c of chs) { const v = i < c.length ? c[i] : 0; const a = Math.abs(v); if (a > peak) peak = a; sum += v; }
    const m = sum / chs.length;
    sq[i + 1] = sq[i] + m * m;
  }
  const lengthSec = n / sampleRate;
  let win = n;
  if (lengthSec <= 1) win = Math.min(n, Math.max(1, Math.round(0.4 * sampleRate)));
  let best = 0;
  for (let i = 0; i + win <= n; i += Math.max(1, Math.floor(win / 8))) best = Math.max(best, sq[i + win] - sq[i]);
  best = Math.max(best, sq[n] - sq[n - win]);
  return { peakDb: round1(toDb(peak)), rmsDb: round1(toDb(Math.sqrt(best / win))), lengthSec };
}

export const padRole = (pad) => {
  const rel = pad?.sample?.relPath || pad?.sample?.raw || '';
  return sp16RoleFromName(String(rel).split('/').pop().replace(/\.[a-z0-9]+$/i, '')) || 'smp';
};
const rawFromDb = (db) => clamp(Math.round(100 * 10 ** (db / 20)), 0, 127);
const patternSeconds = (p, bpm) => (bpm > 0 && p.length > 0 ? (p.length / 16) * (240 / bpm) : 0);

/** One scene -> per-track proposals. analysisByTrack: Map(trackIndex -> {peakDb, rmsDb, lengthSec}). */
export function autoTweakScene(scene, analysisByTrack, opts = {}) {
  const pads = scene?.tracks || [];
  const patterns = scene?.patterns || [];
  const eventful = new Set();
  for (const p of patterns) for (const e of p.events || []) eventful.add(e.trackIndex);
  const bpm = Number(opts.bpm) || scene?.effectiveBpm || 0;
  const longest = Math.max(0, ...patterns.map((p) => patternSeconds(p, bpm)));
  const out = [];
  let guarded = 0;
  pads.forEach((pad, track) => {
    if (!pad?.sample) return;
    const role = padRole(pad);
    const a = analysisByTrack?.get?.(track);
    const notes = [];
    let gainDb = 0;
    if (a && Number.isFinite(a.rmsDb) && a.rmsDb > FLOOR_DB) {
      gainDb = clamp((TARGET_RMS_DB[role] ?? TARGET_RMS_DB.smp) - a.rmsDb, GAIN_MIN_DB, GAIN_MAX_DB);
      if (Number.isFinite(a.peakDb) && a.peakDb + gainDb > PEAK_CEILING_DB) { gainDb = PEAK_CEILING_DB - a.peakDb; guarded += 1; notes.push('peak guard'); }
    } else notes.push('no analysis');
    const unmute = !!pad.muteSetting && eventful.has(track);
    if (unmute) notes.push('unmute');
    let loop = !!pad.bLoop;
    if (a && !pad.bLoop && LOOP_ROLES.has(role) && longest > 0 && a.lengthSec > longest) { loop = true; notes.push('loop suggested'); }
    out.push({ track, role, gainDb, volumeRaw: 0, unmute, loop, notes, _rms: a?.rmsDb, _has: !!a && notes[0] !== 'no analysis' });
  });
  // bus headroom: busiest pattern = most distinct sounding tracks
  const byTrack = new Map(out.map((t) => [t.track, t]));
  let busiest = [];
  for (const p of patterns) {
    const act = [...new Set((p.events || []).map((e) => e.trackIndex))].filter((i) => byTrack.get(i)?._has);
    if (act.length > busiest.length) busiest = act;
  }
  let power = 0;
  for (const i of busiest) { const t = byTrack.get(i); power += 10 ** ((t._rms + t.gainDb) / 10); }
  const sumDb = power > 0 ? 10 * Math.log10(power) : FLOOR_DB;
  const globalTrimDb = sumDb > BUS_CEILING_DB ? round1(BUS_CEILING_DB - sumDb) : 0;
  for (const t of out) {
    if (globalTrimDb && t._has) { t.gainDb += globalTrimDb; if (!t.notes.includes('bus trim')) t.notes.push('bus trim'); }
    t.gainDb = round1(t.gainDb);
    t.volumeRaw = t._has ? rawFromDb(t.gainDb) : (Number.isInteger(pads[t.track].volume) ? pads[t.track].volume : 100);
    delete t._rms; delete t._has;
  }
  const changed = out.filter((t) => Math.abs(t.gainDb) >= 0.5 || t.unmute).length;
  return { tracks: out, summary: { changed, unmuted: out.filter((t) => t.unmute).length, guarded, globalTrimDb, busSumDb: round1(sumDb) } };
}
