// RETRIGGER: decode (track packing, step lock index), the roll queue, and the scheduler placing repeats at BPM. Synthetic data only.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  trackDivision, lockDivision, retrigPlan, createRetrigQueue, RETRIG_DEFAULT_DIVISION,
} from '../sp16-retrigger.js';
import { createPreviewPlayer } from '../sp16-preview-player.js';
import { parseSampleRef } from '../sp16-project-reader.js';
import { installFakeAudio } from './fixtures/fake-audio.mjs';

test('track speed: (1 << 16) | d -> 1/d beat; unknown packings fall back to the default 1/8', () => {
  assert.equal(trackDivision(0x10008), 8);
  assert.equal(trackDivision(0x10004), 4);
  assert.equal(trackDivision(0x10003), 3);
  assert.equal(trackDivision(0x1000c), 12);
  assert.equal(trackDivision(0x10010), 16);
  assert.equal(trackDivision(0x10005), RETRIG_DEFAULT_DIVISION);
  assert.equal(trackDivision(0x20004), RETRIG_DEFAULT_DIVISION);
  assert.equal(trackDivision(undefined), RETRIG_DEFAULT_DIVISION);
});

test('step lock speed is an index, fast to slow: 0 -> 1/16, 2 -> 1/8 (the template default), 4 -> 1/4', () => {
  assert.equal(lockDivision(0), 16);
  assert.equal(lockDivision(2), 8);
  assert.equal(lockDivision(4), 4);
  assert.equal(lockDivision(7), 1);
  assert.equal(lockDivision(99), RETRIG_DEFAULT_DIVISION);
});

test('plan: count 1 plays once; step locks win over the track; interval at BPM', () => {
  const pad = { seq: { retriggerCount: 1, retriggerSpeed: 0x10008 } };
  assert.equal(retrigPlan(pad, {}, 120), null);
  const roll = { seq: { retriggerCount: 4, retriggerSpeed: 0x10004 } };
  assert.deepEqual(retrigPlan(roll, {}, 120), { count: 4, interval: 0.125 }, '4 x 1/4 beat at 120 = 16ths');
  assert.equal(retrigPlan(roll, { retrigCount: 1, retrigSpeed: 2 }, 120), null, 'a count-1 lock switches the roll off on that step');
  assert.deepEqual(retrigPlan(pad, { retrigCount: 2, retrigSpeed: 2 }, 120), { count: 2, interval: 0.0625 }, 'a flam: 2 x 1/8 beat');
  assert.deepEqual(retrigPlan(roll, { retrigCount: 3 }, 100), { count: 3, interval: 0.15 }, 'count lock, track speed');
  assert.equal(retrigPlan({ seq: { retriggerCount: 999, retriggerSpeed: 0x10004 } }, {}, 120).count, 64, 'capped');
  assert.equal(retrigPlan(roll, {}, 0), null);
});

test('queue: repeats in time order up to a horizon, cancel from a time, skip the past', () => {
  const q = createRetrigQueue();
  q.add(0, 1, { count: 4, interval: 0.1 }, { trackIndex: 0 }, 's', 120);
  q.add(1, 1.05, { count: 2, interval: 0.1 }, { trackIndex: 1 }, 's', 120);
  let got = q.take(1.16);
  assert.deepEqual(got.map((r) => [r.track, Math.round(r.at * 100) / 100]), [[0, 1.1], [1, 1.15]]);
  assert.equal(got[0].ev.retrigRepeat, true);
  q.cancel(0, 1.25);
  got = q.take(5);
  assert.deepEqual(got.map((r) => [r.track, Math.round(r.at * 100) / 100]), [[0, 1.2]], 'track 0 keeps the repeat before 1.25, drops the rest');
  q.add(2, 0, { count: 5, interval: 0.1 }, {}, 's', 120);
  got = q.take(0.45, 0.25);
  assert.deepEqual(got.map((r) => Math.round(r.at * 100) / 100), [0.3, 0.4], 'past repeats are dropped, not burst');
  assert.equal(q.size(), 0);
});

// ── scheduler ────────────────────────────────────────────────────────────────
const installAudio = () => installFakeAudio({ duration: 0.1, manualClock: true, realTimers: true });

const project = (seq, events) => ({
  scenes: [{
    slot: 0, name: 's0', bpm: 0, effectiveBpm: 120,
    tracks: Array.from({ length: 16 }, (_, i) => (i === 0
      ? { volume: 100, pan: 0, startSample: 0, lengthSample: 0, seq, sample: parseSampleRef('$Int0/%Smp/a/fake-hit.wav') }
      : { notEmulated: [], sample: null })),
    patterns: [{ index: 0, length: 16, events, trackMutes: Array(16).fill(false), trackSolos: Array(16).fill(false) }],
  }],
  rootId: 'r', fileKey: 'r:f', bpm: 120, arrangement: null,
});

async function schedule(proj, seconds) {
  const a = installAudio();
  try {
    const player = createPreviewPlayer({ loadBytes: async () => new Uint8Array(8) });
    player.setProject(proj);
    await player.prime();
    await player.preloadScene(0, { wait: true });
    await player.play({ sceneSlot: 0 });
    for (let t = 0; t <= seconds; t += 0.05) { a.ctx().currentTime = t; await new Promise((r) => setTimeout(r, 30)); }
    player.dispose();
    const starts = a.sourceCalls('start').map((args) => args[0]);
    const t0 = starts[0];
    return starts.map((s) => Math.round((s - t0) * 1e4) / 1e4);
  } finally { a.restore(); }
}

test('scheduler: a track roll (4 x 1/4 beat) plays 16ths at BPM, sample-accurate from the step time', async () => {
  const starts = await schedule(project({ retriggerCount: 4, retriggerSpeed: 0x10004 }, [{ trackIndex: 0, stepIndex: 0 }]), 0.6);
  assert.deepEqual(starts.slice(0, 4), [0, 0.125, 0.25, 0.375]);
});

test('scheduler: the next trigger of the track ends a long roll; no roll = one start per step', async () => {
  const starts = await schedule(project({ retriggerCount: 60, retriggerSpeed: 0x10008 }, [{ trackIndex: 0, stepIndex: 0 }, { trackIndex: 0, stepIndex: 2, retrigCount: 1, retrigSpeed: 2 }]), 0.7);
  // 1/8 beat = 62.5 ms: repeats at 0.0625 and 0.1875 ... until the step-2 trigger at 0.25, which plays once (count-1 lock)
  assert.deepEqual(starts.filter((s) => s < 0.5), [0, 0.0625, 0.125, 0.1875, 0.25]);
  const plain = await schedule(project({ retriggerCount: 1, retriggerSpeed: 0x10008 }, [{ trackIndex: 0, stepIndex: 0 }, { trackIndex: 0, stepIndex: 2 }]), 0.4);
  assert.deepEqual(plain.filter((s) => s < 0.5), [0, 0.25]);
});
