import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_SAMPLE_RATE, rateOf, tanhCurve, registerWorkletSource, reversedCopy } from '../sp16-audio-helpers.js';

test('rateOf falls back to 44.1 kHz', () => {
  assert.equal(DEFAULT_SAMPLE_RATE, 44100);
  assert.equal(rateOf({ sampleRate: 48000 }), 48000);
  assert.equal(rateOf({}), 44100);
  assert.equal(rateOf({ sampleRate: 0 }), 44100);
});

test('tanhCurve: odd-symmetric, full scale at both ends, n points', () => {
  const c = tanhCurve(3, 9);
  assert.equal(c.length, 9);
  assert.ok(c instanceof Float32Array);
  assert.equal(c[0], -1);
  assert.equal(c[8], 1);
  assert.ok(Math.abs(c[4]) < 1e-7);
  for (let i = 0; i < 4; i += 1) assert.ok(Math.abs(c[i] + c[8 - i]) < 1e-6);
  assert.equal(tanhCurve(2).length, 1024);
});

test('tanhCurve matches the formula the FX units used', () => {
  const k = 5;
  const n = 512;
  const c = tanhCurve(k, n);
  for (let i = 0; i < n; i += 1) {
    const x = (i / (n - 1)) * 2 - 1;
    assert.equal(c[i], Math.fround(Math.tanh(k * x) / Math.tanh(k)));
  }
});

test('reversedCopy plays every channel backwards', () => {
  const chans = [Float32Array.of(1, 2, 3), Float32Array.of(4, 5, 6)];
  const ctx = { createBuffer: (ch, len, sr) => ({ numberOfChannels: ch, length: len, sampleRate: sr, data: Array.from({ length: ch }, () => new Float32Array(len)), getChannelData(c) { return this.data[c]; } }) };
  const src = { numberOfChannels: 2, length: 3, sampleRate: 44100, getChannelData: (c) => chans[c] };
  const out = reversedCopy(ctx, src);
  assert.deepEqual(Array.from(out.getChannelData(0)), [3, 2, 1]);
  assert.deepEqual(Array.from(out.getChannelData(1)), [6, 5, 4]);
  assert.equal(out.sampleRate, 44100);
});

test('registerWorkletSource: unsupported context resolves false', async () => {
  assert.equal(await registerWorkletSource({}, 'x'), false);
});

test('registerWorkletSource: loads the module and reports the outcome', async () => {
  const saved = { Node: globalThis.AudioWorkletNode, url: URL.createObjectURL };
  globalThis.AudioWorkletNode = class {};
  URL.createObjectURL = () => 'blob:fake';
  try {
    const calls = [];
    const ctx = { audioWorklet: { addModule: (u) => { calls.push(u); return Promise.resolve(); } } };
    assert.equal(await registerWorkletSource(ctx, 'src'), true);
    assert.deepEqual(calls, ['blob:fake']);
    assert.equal(await registerWorkletSource({ audioWorklet: { addModule: () => Promise.reject(new Error('no')) } }, 'src'), false);
  } finally {
    globalThis.AudioWorkletNode = saved.Node;
    URL.createObjectURL = saved.url;
  }
});

test('timing constants', async () => {
  const t = await import('../sp16-timing.js');
  assert.equal(t.STEPS_PER_BAR, 16);
  assert.equal(t.BEATS_PER_BAR, 4);
  assert.equal(t.DEFAULT_BPM, 120);
});
