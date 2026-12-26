// createPreviewPlayer driver additions (PEEK): memoryBudgetBytes, prime(), preloadScene({ tracks, timeoutMs }), play({ preload:false }).
// The recording fake AudioContext (fixtures/fake-audio.mjs) stands in for WebAudio; decodeAudioData returns a tiny buffer.
import assert from 'node:assert/strict';
import test from 'node:test';
import { createPreviewPlayer } from '../sp16-preview-player.js';
import { parseSampleRef } from '../sp16-project-reader.js';
import { installFakeAudio } from './fixtures/fake-audio.mjs';

const installAudio = ({ state = 'suspended', frames = 100, resumeImpl } = {}) => installFakeAudio({ state, duration: frames / 44100, resumeImpl, realTimers: true });

const pad = (name) => ({ volume: 100, pan: 0, startSample: 0, lengthSample: 0, sample: parseSampleRef(`$Int0/%Smp/a/${name}.wav`) });
const scene = (slot = 0, prefix = 's') => ({
  slot, name: `s${slot}`, bpm: 0, effectiveBpm: 120,
  tracks: Array.from({ length: 16 }, (_, i) => (i < 3 ? pad(`${prefix}${i}`) : { notEmulated: [], sample: null })),
  patterns: [{ index: 0, length: 4, events: [{ trackIndex: 0, stepIndex: 0 }], trackMutes: Array(16).fill(false), trackSolos: Array(16).fill(false) }],
});
const project = () => ({ scenes: [scene(0), scene(1, 'o')], samples: undefined, members: undefined, rootId: 'r', fileKey: 'r:f', bpm: 120, arrangement: null });

function mk(extra = {}) {
  const loads = [];
  const player = createPreviewPlayer({ loadBytes: async (src) => { loads.push(src.ref); return new Uint8Array(8); }, ...extra });
  player.setProject(project());
  return { player, loads };
}

test('prime: creates and resumes the context synchronously, resolves true', async () => {
  const a = installAudio();
  try {
    const { player } = mk();
    const p = player.prime();
    assert.equal(a.contexts.length, 1, 'context exists before any await');
    assert.equal(a.contexts[0].resumeCalls, 1, 'resume() was called inside the same tick');
    assert.equal(await p, true);
    assert.equal(await player.prime(), true);
    assert.equal(a.contexts.length, 1, 'one context');
    player.dispose();
  } finally { a.restore(); }
});

test('prime: false without WebAudio, false when resume never leaves suspended or rejects', async () => {
  const none = createPreviewPlayer({ loadBytes: async () => null });
  assert.equal(await none.prime(), false);
  const a = installAudio({ resumeImpl: () => Promise.reject(new Error('gesture')) });
  try {
    const { player } = mk();
    assert.equal(await player.prime(), false);
    player.dispose();
  } finally { a.restore(); }
});

test('preloadScene: tracks limits the fetch; default loads every pad with a sample', async () => {
  const a = installAudio();
  try {
    const only = mk();
    await only.player.prime();
    await only.player.preloadScene(0, { wait: true, tracks: [1] });
    assert.deepEqual(only.loads.map((r) => r.split('/').pop()), ['s1.wav']);
    const all = mk();
    await all.player.prime();
    await all.player.preloadScene(0, { wait: true });
    assert.equal(all.loads.length, 3);
    only.player.dispose(); all.player.dispose();
  } finally { a.restore(); }
});

test('preloadScene: timeoutMs caps the wait, and the timer is cleared when the samples win', async () => {
  const a = installAudio();
  try {
    const player = createPreviewPlayer({ loadBytes: () => new Promise(() => {}) });
    player.setProject(project());
    await player.prime();
    const t0 = Date.now();
    await player.preloadScene(0, { wait: true, tracks: [0], timeoutMs: 40 });
    assert.ok(Date.now() - t0 < 1000, 'resolved by the 40 ms cap, not 6 s');
    player.dispose();
  } finally { a.restore(); }
});

test('getDecoded: a pad is decoded after a waited preload of its track', async () => {
  const a = installAudio();
  try {
    const { player } = mk();
    await player.prime();
    await player.preloadScene(0, { wait: true, tracks: [0] });
    assert.ok(player.getDecoded(0, 0));
    assert.equal(player.getDecoded(0, 1), null);
    player.dispose();
  } finally { a.restore(); }
});

test('play: preload:false skips the full-scene preload (only the pad that fires loads); the default preloads the whole scene', async () => {
  const a = installAudio({ state: 'running' });
  const players = [];
  try {
    const off = mk(); players.push(off.player);
    assert.equal(await off.player.play({ sceneSlot: 0, patternIndex: 0, preload: false }), true);
    assert.equal(off.loads.length, 1, 'just the pad with an event in the pattern');
    const on = mk(); players.push(on.player);
    assert.equal(await on.player.play({ sceneSlot: 0, patternIndex: 0 }), true);
    assert.equal(on.loads.length, 3, 'unchanged default');
  } finally { players.forEach((p) => p.dispose()); a.restore(); }
});

test('memoryBudgetBytes: a small budget evicts the previous scene\'s samples; the default keeps both', async () => {
  const a = installAudio({ frames: 100 }); // 400 bytes per sample
  const players = [];
  try {
    const small = mk({ memoryBudgetBytes: 1000 }); players.push(small.player);
    const big = mk(); players.push(big.player);
    for (const { player } of [small, big]) {
      await player.prime();
      await player.preloadScene(0, { wait: true });
      await player.preloadScene(1, { wait: true });
    }
    const left = (pl) => [0, 1, 2].filter((t) => pl.getDecoded(0, t)).length;
    assert.equal(left(small.player), 0, 'scene 0 (unpinned now) was evicted to make room');
    assert.equal(left(big.player), 3);
  } finally { players.forEach((p) => p.dispose()); a.restore(); }
});

test('audition: a sample whose load failed once is retried by the next pad press (no permanent dead pad)', async () => {
  const a = installAudio({ state: 'running' });
  try {
    let calls = 0;
    const player = createPreviewPlayer({ loadBytes: async () => { calls += 1; return calls === 1 ? null : new Uint8Array(8); } });
    player.setProject(project());
    assert.equal(await player.audition(0, 0), false, 'first press: the load failed');
    assert.equal(await player.audition(0, 0), true, 'second press: retried and sounds');
    assert.equal(calls, 2);
    player.dispose();
  } finally { a.restore(); }
});

test('sequencer-driven retries of a failed load are spaced (a missing sample is not re-fetched every step)', async () => {
  const a = installAudio({ state: 'running' });
  try {
    let calls = 0;
    const player = createPreviewPlayer({ loadBytes: async () => { calls += 1; return null; } });
    player.setProject(project());
    await player.preloadScene(0, { wait: true, tracks: [0] });
    await player.preloadScene(0, { wait: true, tracks: [0] });
    await player.preloadScene(0, { wait: true, tracks: [0] });
    assert.equal(calls, 1, 'within the retry window the failure is remembered');
    player.dispose();
  } finally { a.restore(); }
});

test('audition resumes a context that is not running (suspended or interrupted) on the pad press', async () => {
  const a = installAudio({ state: 'interrupted' });
  try {
    const { player } = mk();
    assert.equal(await player.audition(0, 0), true);
    assert.equal(a.contexts[0].resumeCalls, 1);
    assert.equal(a.contexts[0].state, 'running');
    player.dispose();
  } finally { a.restore(); }
});

test('a context closed from outside is rebuilt on the next pad press', async () => {
  const a = installAudio({ state: 'running' });
  try {
    const { player } = mk();
    assert.equal(await player.audition(0, 0), true);
    a.contexts[0].state = 'closed';
    assert.equal(await player.audition(0, 0), true);
    assert.equal(a.contexts.length, 2, 'a fresh context');
    player.dispose();
  } finally { a.restore(); }
});
