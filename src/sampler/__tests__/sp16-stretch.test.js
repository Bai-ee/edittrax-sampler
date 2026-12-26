// M.TMP keep-pitch stretch: the WSOLA worklet text runs here with small stand-ins for the AudioWorklet globals, plus voiceParams and the
// player hook (worklet voice when ready, resample fallback otherwise). Synthetic signals and fake names only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { STRETCH_WORKLET_SRC } from '../sp16-stretch-worklet.js';
import { keepsPitch, MT_PITCH_MAX_CENTS } from '../sp16-stretch.js';
import { voiceParams, createPreviewPlayer } from '../sp16-preview-player.js';
import { parseSampleRef } from '../sp16-project-reader.js';
import { installFakeAudio } from './fixtures/fake-audio.mjs';

const SR = 44100;

// ── the processor, run block by block ───────────────────────────────────────
function loadProcessor() {
  let Proc = null;
  const prev = { s: globalThis.sampleRate, a: globalThis.AudioWorkletProcessor, r: globalThis.registerProcessor };
  globalThis.sampleRate = SR;
  globalThis.AudioWorkletProcessor = class { constructor() { this.port = { sent: [], postMessage(m) { this.sent.push(m); }, onmessage: null }; } };
  globalThis.registerProcessor = (name, C) => { Proc = C; };
  new Function(STRETCH_WORKLET_SRC)(); // eslint-disable-line no-new-func
  Object.assign(globalThis, { sampleRate: prev.s, AudioWorkletProcessor: prev.a, registerProcessor: prev.r });
  return Proc;
}
const Proc = loadProcessor();
let ids = 1000;

function run(opts, frames, { pitch = 1, detune = 0, onBlock } = {}) {
  globalThis.sampleRate = SR;
  const p = new Proc({ processorOptions: { id: ids += 1, ...opts } });
  const nch = opts.channels.length;
  const out = Array.from({ length: nch }, () => new Float32Array(frames));
  let alive = true; let endedAt = null;
  for (let f = 0; f < frames && alive; f += 128) {
    globalThis.currentFrame = f;
    if (onBlock) onBlock(p, f);
    const o = Array.from({ length: nch }, () => new Float32Array(128));
    alive = p.process([], [o], { pitch: [pitch], detune: [detune] });
    if (!alive) endedAt = f;
    for (let c = 0; c < nch; c += 1) out[c].set(o[c].subarray(0, Math.min(128, frames - f)), f);
  }
  return { out, p, endedAt };
}

const sine = (hz, n, amp = 0.5) => Float32Array.from({ length: n }, (_, i) => amp * Math.sin((2 * Math.PI * hz * i) / SR));
const freqOf = (a, from, to) => { let z = 0; for (let i = from + 1; i < to; i += 1) if (a[i - 1] < 0 && a[i] >= 0) z += 1; return z / ((to - from) / SR); };
const lastSound = (a) => { for (let i = a.length - 1; i >= 0; i -= 1) if (Math.abs(a[i]) > 1e-4) return i; return -1; };

test('tempo 1 / pitch 1: the exact source from the exact start frame (no latency, attack untouched)', () => {
  const src = sine(440, SR);
  src[0] = 0.9; // a hard first sample (a kick's attack)
  const { out } = run({ channels: [src], startFrame: 1000, offset: 0, end: SR, tempo: 1, pitch: 1 }, SR + 2000);
  assert.equal(out[0][999], 0, 'silent before the start frame');
  assert.equal(out[0][1000], src[0], 'first source frame on the start frame');
  let max = 0;
  for (let i = 0; i < SR; i += 1) max = Math.max(max, Math.abs(out[0][1000 + i] - src[i]));
  assert.ok(max < 1e-6, `identity, max diff ${max}`);
});

test('slower / faster tempo keeps the pitch and scales the length', () => {
  const n = SR * 2;
  for (const tempo of [0.8, 0.93, 1.07, 1.25]) {
    const { out } = run({ channels: [sine(440, n)], startFrame: 0, offset: 0, end: n, tempo, pitch: 1 }, Math.round(n / tempo) + 4096);
    const len = lastSound(out[0]);
    assert.ok(Math.abs(freqOf(out[0], 2000, len - 2000) - 440) < 2, `pitch at tempo ${tempo}`);
    assert.ok(Math.abs(len - n / tempo) < 1100, `length at tempo ${tempo}: ${len} vs ${Math.round(n / tempo)}`);
  }
});

test('stretched sine keeps a steady level (aligned grains, no phasing dips)', () => {
  const n = SR * 2;
  const { out } = run({ channels: [sine(220, n)], startFrame: 0, offset: 0, end: n, tempo: 0.85, pitch: 1 }, n);
  let lo = 9; let hi = 0;
  for (let b = 4096; b < n - 8192; b += 512) { let pk = 0; for (let i = b; i < b + 512; i += 1) pk = Math.max(pk, Math.abs(out[0][i])); lo = Math.min(lo, pk); hi = Math.max(hi, pk); }
  assert.ok(lo > 0.45 && hi < 0.55, `peak range ${lo}..${hi}`);
});

test('pitch ratio shifts pitch without changing the length; detune param adds cents', () => {
  const n = SR * 2;
  const up5 = 2 ** (5 / 12);
  let r = run({ channels: [sine(440, n)], startFrame: 0, offset: 0, end: n, tempo: 1, pitch: up5 }, n + 4096);
  assert.ok(Math.abs(freqOf(r.out[0], 2000, n - 4000) - 440 * up5) < 3, 'pitch +5 st');
  assert.ok(Math.abs(lastSound(r.out[0]) - n) < 1100, 'same length');
  r = run({ channels: [sine(440, n)], startFrame: 0, offset: 0, end: n, tempo: 1, pitch: 1 }, n, { detune: -1200 });
  assert.ok(Math.abs(freqOf(r.out[0], 2000, n - 4000) - 220) < 2, 'detune -1200 = an octave down');
});

test('slice window: reads offset .. end only; loop wraps loopStart .. loopEnd', () => {
  const n = SR;
  const ramp = Float32Array.from({ length: n }, (_, i) => i / n);
  const { out } = run({ channels: [ramp], startFrame: 0, offset: 10000, end: 12000, tempo: 1, pitch: 1 }, 6000);
  assert.ok(Math.abs(out[0][0] - ramp[10000]) < 1e-6);
  assert.ok(lastSound(out[0]) < 2000 + 1100, 'nothing far past the slice end');
  const lp = run({ channels: [ramp], startFrame: 0, offset: 0, end: 4000, loop: true, loopStart: 1000, loopEnd: 4000, tempo: 1, pitch: 1 }, 12000);
  assert.ok(Math.abs(lp.out[0][4000] - ramp[1000]) < 1e-6, 'wraps to loopStart');
  assert.ok(Math.abs(lp.out[0][7000] - ramp[1000]) < 1e-6, 'and again');
});

test('stop message ends the voice on its frame and posts ended once', () => {
  const r = run({ channels: [sine(440, SR)], startFrame: 0, offset: 0, end: SR, tempo: 0.9, pitch: 1 }, SR, {
    onBlock: (p, f) => { if (f === 0) p.port.onmessage({ data: { stop: 5000 } }); },
  });
  assert.ok(Math.abs(r.out[0][4999]) > 0 || Math.abs(r.out[0][4998]) > 0);
  assert.equal(r.out[0][5000], 0);
  assert.equal(r.out[0][6000], 0);
  assert.deepEqual(r.p.port.sent, ['ended']);
});

test('stereo: both channels stretched together; drop frees a buffer; unknown id ends at once', () => {
  const n = SR;
  const r = run({ channels: [sine(300, n), sine(500, n)], startFrame: 0, offset: 0, end: n, tempo: 1.1, pitch: 1 }, n);
  assert.ok(Math.abs(freqOf(r.out[0], 2000, 30000) - 300) < 3 && Math.abs(freqOf(r.out[1], 2000, 30000) - 500) < 3);
  const keep = new Proc({ processorOptions: { id: 'k1', channels: [sine(300, 1000)], startFrame: 0, offset: 0, end: 1000, tempo: 1, pitch: 1 } });
  assert.ok(keep);
  new Proc({ processorOptions: { drop: 'k1' } }); // eslint-disable-line no-new
  const after = new Proc({ processorOptions: { id: 'k1', startFrame: 0, offset: 0, end: 1000, tempo: 1, pitch: 1 } });
  globalThis.currentFrame = 0;
  assert.equal(after.process([], [[new Float32Array(128)]], { pitch: [1], detune: [0] }), false);
});

// ── voice model ─────────────────────────────────────────────────────────────
const framesFor = (beats, bpm) => Math.round((beats * SR * 60) / bpm);
const pad = (stretchMode, extra = {}) => ({ sample: { relPath: 'fake/a.wav' }, startSample: 0, lengthSample: framesFor(8, 120), volume: 100, pan: 0, stretchMode, ...extra });

test('keepsPitch: M.TMP keeps pitch, RSMPL / Off do not', () => {
  assert.equal(keepsPitch(pad('MT')), true);
  assert.equal(keepsPitch(pad('Resample')), false);
  assert.equal(keepsPitch(pad('Off')), false);
  assert.equal(keepsPitch(null), false);
});

test('voiceParams: M.TMP carries keepPitch + pitchRatio (+-12 st), the speed stays the tempo rate; others unchanged', () => {
  const total = framesFor(8, 120) / SR;
  const mt = voiceParams(pad('MT', { pitchCent: 700 }), null, SR, total, { bpm: 126, sceneBpm: 120 });
  assert.equal(mt.keepPitch, true);
  assert.ok(Math.abs(mt.rate - 126 / 120) < 1e-9, 'rate = tempo only, the pitch does not change the speed');
  assert.ok(Math.abs(mt.pitchRatio - 2 ** (7 / 12)) < 1e-9);
  assert.ok(Math.abs(mt.wallDuration - total / (126 / 120)) < 1e-9);
  const big = voiceParams(pad('MT', { pitchCent: -2400 }), null, SR, total, { bpm: 120 });
  assert.ok(Math.abs(big.pitchRatio - 2 ** (-MT_PITCH_MAX_CENTS / 1200)) < 1e-9, 'clamped to -12 st');
  const lock = voiceParams(pad('MT'), { pitch: -500 }, SR, total, { bpm: 120 });
  assert.ok(Math.abs(lock.pitchRatio - 2 ** (-5 / 12)) < 1e-9, 'a step PITCH lock plays on M.TMP too');
  const rs = voiceParams(pad('Resample', { pitchCent: 700 }), null, SR, total, { bpm: 126, sceneBpm: 120 });
  assert.equal(rs.keepPitch, undefined);
  assert.equal(rs.pitchRatio, undefined);
  const off = voiceParams(pad('Off'), null, SR, total, { bpm: 126 });
  assert.equal('keepPitch' in off, false);
});

// ── player hook ─────────────────────────────────────────────────────────────
const installAudio = ({ worklet }) => installFakeAudio({ duration: framesFor(8, 120) / SR, sampleRate: SR, worklet, realTimers: true });

const project = (stretchMode) => ({
  scenes: [{
    slot: 0, name: 's0', bpm: 0, effectiveBpm: 126,
    tracks: Array.from({ length: 16 }, (_, i) => (i === 0
      ? { volume: 100, pan: 0, startSample: 0, lengthSample: framesFor(8, 120), stretchMode, pitchCent: 300, sample: parseSampleRef('$Int0/%Smp/a/fake-loop.wav') }
      : { notEmulated: [], sample: null })),
    patterns: [{ index: 0, length: 16, events: [], trackMutes: Array(16).fill(false), trackSolos: Array(16).fill(false) }],
  }],
  rootId: 'r', fileKey: 'r:f', bpm: 126, arrangement: null,
});

test('player: an M.TMP pad plays through the stretch worklet once it is ready (tempo + pitch handed over)', async () => {
  const a = installAudio({ worklet: true });
  try {
    const player = createPreviewPlayer({ loadBytes: async () => new Uint8Array(8) });
    player.setProject(project('MT'));
    await player.prime();
    await new Promise((r) => setTimeout(r, 0)); // addModule resolves
    assert.equal(await player.audition(0, 0), true);
    const v = a.worklets.find((w) => w.opts?.processorOptions?.channels);
    assert.ok(v, 'a worklet voice with the PCM');
    const o = v.opts.processorOptions;
    assert.ok(Math.abs(o.tempo - 126 / 120) < 1e-9, 'tempo = BPM / source tempo');
    assert.ok(Math.abs(o.pitch - 2 ** (3 / 12)) < 1e-9, 'pad pitch apart from the tempo');
    assert.equal(a.sources().length, 0, 'no resampling source');
    await player.audition(0, 0);
    const second = a.worklets.filter((w) => w.opts?.processorOptions?.id === o.id);
    assert.equal(second.length, 2);
    assert.equal(second[1].opts.processorOptions.channels, undefined, 'PCM is sent once per buffer');
    player.dispose();
  } finally { a.restore(); }
});

test('player: without AudioWorklet an M.TMP pad falls back to resampling; RSMPL never uses the worklet', async () => {
  let a = installAudio({ worklet: false });
  try {
    const player = createPreviewPlayer({ loadBytes: async () => new Uint8Array(8) });
    player.setProject(project('MT'));
    await player.prime();
    assert.equal(await player.audition(0, 0), true);
    assert.equal(a.sources().length, 1);
    player.dispose();
  } finally { a.restore(); }
  a = installAudio({ worklet: true });
  try {
    const player = createPreviewPlayer({ loadBytes: async () => new Uint8Array(8) });
    player.setProject(project('Resample'));
    await player.prime();
    await new Promise((r) => setTimeout(r, 0));
    assert.equal(await player.audition(0, 0), true);
    assert.equal(a.sources().length, 1);
    assert.equal(a.worklets.filter((w) => w.opts?.processorOptions?.channels).length, 0);
    player.dispose();
  } finally { a.restore(); }
});
