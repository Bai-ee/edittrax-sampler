// Track LFO: reader-shaped LfoData plays (normalised), START / LENGTH per hit into the voice window, triggerOn Full / FullAndHalf.
// Synthetic data only.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  lfoFromLeaves as normalizeLfo, lfoOf, lfoTarget, lfoHitMod, lfoRestartsOn, applyLfo,
} from '../sp16-lfo.js';
import { voiceParams, lfoWindow } from '../sp16-preview-player.js';

const near = (a, b, msg, eps = 1e-9) => assert.ok(Math.abs(a - b) < eps, `${msg}: ${a} vs ${b}`);
const RAW = (o = {}) => ({
  destination: 13, depth: 63, speed: 1, phaseOffset: 0, type: 'Saw', triggerMode: 'Trigger', triggerOn: 'Full', sync: true, randStartNum: 0, bypass: false, ...o,
});

test('the reader keeps raw LfoData leaf names: lfoOf normalises them so the LFO plays (it was silent before)', () => {
  const scene = { tracks: [{ lfo: RAW({ destination: 20, phaseOffset: 32, randStartNum: 5 }) }] };
  const l = lfoOf(scene, 0);
  assert.equal(l.dest, 20); assert.equal(l.phase, 32); assert.equal(l.randStart, 5); assert.equal(l.sync, true);
  assert.deepEqual(lfoTarget(l), { kind: 'volume' });
  assert.equal(lfoOf({ tracks: [{ lfo: { dest: 30 } }] }, 0).dest, 30, 'the short shape passes through');
  assert.equal(normalizeLfo(null), null);
  assert.equal(lfoTarget(normalizeLfo(RAW({ destination: 123 }))), null, 'unmapped code: nothing');
});

test('per-hit START / LENGTH: Trigger mode samples the restart, Free the transport clock; other targets give null', () => {
  const trig = normalizeLfo(RAW());
  near(lfoHitMod(trig, 3.7, 120).value, 1, 'saw at its restart = top, x depth 63/63');
  assert.equal(lfoHitMod(trig, 3.7, 120).kind, 'length');
  const free = normalizeLfo(RAW({ triggerMode: 'Free', type: 'Sine', destination: 11, depth: 63, speed: 4 / 11 }));
  // sync position 4 = a 4-step cycle; at 120 BPM a quarter cycle is 0.125 s -> sine top
  near(lfoHitMod(free, 0.125, 120).value, 1, 'free: value at the transport time');
  assert.equal(lfoHitMod(free, 0.125, 120).kind, 'start');
  assert.equal(lfoHitMod(free, 0, 120), null, 'zero modulation -> null (window untouched)');
  assert.equal(lfoHitMod(normalizeLfo(RAW({ destination: 20 })), 0, 120), null);
});

test('lfoWindow: START shifts by value x region, LENGTH scales 0..2x, both stay inside the file', () => {
  assert.deepEqual(lfoWindow({ kind: 'start', value: 0.5 }, 1, 2, 10), { start: 2, len: 2 });
  assert.deepEqual(lfoWindow({ kind: 'start', value: -1 }, 1, 2, 10), { start: 0, len: 2 });
  assert.deepEqual(lfoWindow({ kind: 'length', value: -0.5 }, 1, 2, 10), { start: 1, len: 1 });
  assert.equal(lfoWindow({ kind: 'length', value: -1 }, 1, 2, 10).len, 0.005, 'never zero');
  assert.deepEqual(lfoWindow(null, 1, 2, 10), { start: 1, len: 2 });
});

test('voiceParams with lfoHit: LENGTH shortens the region; without it nothing changes', () => {
  const pad = { sample: { relPath: 'fake/a.wav' }, startSample: 0, lengthSample: 44100, volume: 100, pan: 0, stretchMode: 'Off' };
  const base = voiceParams(pad, null, 44100, 2, {});
  const short = voiceParams(pad, null, 44100, 2, { lfoHit: { kind: 'length', value: -0.5 } });
  near(base.duration, 1, 'base');
  near(short.duration, 0.5, 'half length');
  const moved = voiceParams(pad, null, 44100, 2, { lfoHit: { kind: 'start', value: 0.25 } });
  near(moved.offset, 0.25, 'start moved');
  near(moved.duration, 1, 'length kept');
  assert.deepEqual(voiceParams(pad, null, 44100, 2, { lfoHit: null }), base);
});

test('triggerOn: FULL steps restart a Trigger LFO; HALF only with FullAndHalf; Free never', () => {
  const full = normalizeLfo(RAW());
  const both = normalizeLfo(RAW({ triggerOn: 'FullAndHalf' }));
  const free = normalizeLfo(RAW({ triggerMode: 'Free' }));
  assert.equal(lfoRestartsOn(full, 'full'), true);
  assert.equal(lfoRestartsOn(full, 'half'), false);
  assert.equal(lfoRestartsOn(both, 'half'), true);
  assert.equal(lfoRestartsOn(both, 'param'), false);
  assert.equal(lfoRestartsOn(free, 'full'), false);
});

test('applyLfo controller: restart() re-starts the cycle in Trigger mode only', () => {
  const starts = [];
  const param = () => ({ value: 0, setValueAtTime() {} });
  const node = () => ({ connect() {}, disconnect() {}, gain: param(), pan: param() });
  const ctx = {
    sampleRate: 44100, currentTime: 0,
    createGain: node, createStereoPanner: node,
    createBuffer: (c, n) => ({ getChannelData: () => new Float32Array(n) }),
    createBufferSource: () => ({ ...node(), playbackRate: param(), start(w) { starts.push(w); }, stop() {} }),
  };
  const strip = { output: node(), ctx };
  const c = applyLfo(strip, normalizeLfo(RAW({ destination: 20, triggerOn: 'FullAndHalf' })), 120, { ctx });
  c.restart(1.5);
  assert.deepEqual(starts, [1.5]);
  const f = applyLfo({ output: node(), ctx }, normalizeLfo(RAW({ destination: 20, triggerMode: 'Free' })), 120, { ctx });
  const before = starts.length; f.restart(2);
  assert.equal(starts.length, before, 'free-running: no restart');
});
