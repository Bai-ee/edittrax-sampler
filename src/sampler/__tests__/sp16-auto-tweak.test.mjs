import test from 'node:test';
import assert from 'node:assert/strict';
import { analyzeSample, autoTweakScene, TARGET_RMS_DB } from '../sp16-auto-tweak.js';

const pad = (name, o = {}) => ({ sample: { relPath: `Kit/${name}.wav`, raw: `$Int0/%Smp/Kit/${name}.wav` }, volume: 100, bLoop: false, muteSetting: false, ...o });
const ev = (trackIndex, n = 4) => Array.from({ length: n }, (_, i) => ({ trackIndex, stepIndex: i * 4 }));
const scene = (tracks, patterns) => ({ slot: 0, effectiveBpm: 120, tracks, patterns: patterns || [{ index: 0, length: 16, events: tracks.flatMap((_, i) => ev(i)) }] });
const an = (rmsDb, peakDb = rmsDb + 6, lengthSec = 0.3) => ({ rmsDb, peakDb, lengthSec });

test('analyzeSample: sine rms/peak, one-shot loudest window, silence', () => {
  const sr = 1000;
  const sine = Float32Array.from({ length: 2000 }, (_, i) => 0.5 * Math.sin(i / 3));
  const a = analyzeSample([sine], sr);
  assert.ok(Math.abs(a.peakDb - -6) < 0.2 && Math.abs(a.rmsDb - -9) < 0.3 && a.lengthSec === 2);
  const shot = new Float32Array(900); shot.fill(0.5, 0, 300);
  const b = analyzeSample([shot], sr);
  assert.ok(Math.abs(b.rmsDb - -6 + 0) < 2, 'loudest 400ms window: 0.5 over 300 of 400 frames');
  assert.equal(analyzeSample([new Float32Array(10)], sr).rmsDb, -120);
  assert.equal(analyzeSample([], sr).lengthSec, 0);
});

test('role targets drive gain', () => {
  const s = scene([pad('kick_a'), pad('hat_b'), pad('bass_c')]);
  const r = autoTweakScene(s, new Map([[0, an(-20, -15)], [1, an(-30, -20)], [2, an(-24, -15)]]));
  assert.equal(r.tracks[0].gainDb, TARGET_RMS_DB.kick - -20);
  assert.equal(r.tracks[1].gainDb, 8);
  assert.equal(r.tracks[2].gainDb, 10);
  assert.equal(r.tracks[0].role, 'kick');
  assert.equal(r.tracks[0].volumeRaw, 127); // 100*10^(8/20) = 251, clamped
  assert.equal(autoTweakScene(scene([pad('hat_b')]), new Map([[0, an(-20, -15)]])).tracks[0].volumeRaw, Math.round(100 * 10 ** (-2 / 20)));
});

test('clamps and peak guard', () => {
  const s = scene([pad('kick_a'), pad('vox_a')]);
  const r = autoTweakScene(s, new Map([[0, an(-60, -50)], [1, an(0, 0)]]));
  assert.equal(r.tracks[0].gainDb, 12); // clamp +12
  assert.equal(r.tracks[1].gainDb, -15); // target -15 - 0, peak 0 -> -1 allows -1 only
  assert.ok(r.tracks[1].gainDb + 0 <= -1);
  const p = autoTweakScene(scene([pad('kick_a')]), new Map([[0, an(-30, -2)]]));
  assert.equal(p.tracks[0].gainDb, 1); // guard: +1 not +18
  assert.equal(p.summary.guarded, 1);
  const low = autoTweakScene(scene([pad('kick_a')]), new Map([[0, an(20, -30)]]));
  assert.equal(low.tracks[0].gainDb, -24); // clamp -24
  assert.equal(low.tracks[0].volumeRaw, Math.round(100 * 10 ** (-24 / 20)));
});

test('unmute only when the pad has events', () => {
  const s = scene([pad('kick_a', { muteSetting: true }), pad('hat_a', { muteSetting: true })], [{ index: 0, length: 16, events: ev(0) }]);
  const r = autoTweakScene(s, new Map());
  assert.equal(r.tracks[0].unmute, true);
  assert.equal(r.tracks[1].unmute, false);
  assert.equal(r.summary.unmuted, 1);
});

test('missing analysis: no gain change', () => {
  const r = autoTweakScene(scene([pad('kick_a', { volume: 77 })]), new Map());
  assert.equal(r.tracks[0].gainDb, 0);
  assert.equal(r.tracks[0].volumeRaw, 77);
  assert.equal(r.summary.changed, 0);
});

test('loop suggestion only for long loop/pad roles', () => {
  const s = scene([pad('pad_a'), pad('kick_a'), pad('loop_b', { bLoop: true })]);
  const r = autoTweakScene(s, new Map([[0, an(-18, -8, 30)], [1, an(-12, -8, 30)], [2, an(-16, -8, 0.1)]])); // pattern = 2s at 120
  assert.equal(r.tracks[0].loop, true);
  assert.equal(r.tracks[1].loop, false);
  assert.equal(r.tracks[2].loop, true); // keeps file value
});

test('global bus trim when the busiest pattern sums above -3 dBFS', () => {
  const names = Array.from({ length: 5 }, () => 'kick_x');
  const s = scene(names.map((n) => pad(n)));
  const hot = new Map(names.map((_, i) => [i, an(-12, -6)])); // 5 x -12 -> -5 dB sum, no trim
  assert.equal(autoTweakScene(s, hot).summary.globalTrimDb, 0);
  const many = Array.from({ length: 12 }, () => 'kick_x');
  const s2 = scene(many.map((n) => pad(n)));
  const r = autoTweakScene(s2, new Map(many.map((_, i) => [i, an(-12, -6)]))); // 12 x -12 -> -1.2 dB
  assert.ok(r.summary.globalTrimDb < 0);
  assert.ok(Math.abs(r.summary.busSumDb - -1.2) < 0.2);
  assert.ok(r.tracks.every((t) => t.gainDb < 0 && t.notes.includes('bus trim')));
});
