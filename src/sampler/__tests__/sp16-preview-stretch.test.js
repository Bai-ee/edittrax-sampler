// Preview stretch (RSMPL / M.TMP): a stretched loop or slice lasts its beat length at the playing BPM. Synthetic pads only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { sceneStretchBpm, stretchSourceBpm, stretchRate, voiceParams, stepSeconds } from '../sp16-preview-player.js';
import { installFakeAudio } from './fixtures/fake-audio.mjs';

const SR = 44100;
const framesFor = (beats, bpm) => Math.round((beats * SR * 60) / bpm);
const pad = (lengthSample, stretchMode = 'Resample', extra = {}) => ({ sample: { relPath: 'fake/a.wav' }, startSample: 0, lengthSample, volume: 100, pan: 0, stretchMode, ...extra });

test('scene vote: stems rendered at 126 BPM give 126 even where one length alone is ambiguous', () => {
  const stems = [128, 112, 96, 48, 30, 16, 8, 3, 1].map((beats) => pad(framesFor(beats, 126))); // 112 beats at 126 is also whole beats at 117
  for (const bpm of [118, 120, 122, 124, 126, 130]) assert.equal(sceneStretchBpm(stems, bpm), 126, `at ${bpm}`);
  assert.equal(stretchSourceBpm(framesFor(112, 126), SR, 120), 117, 'alone, the nearest whole BPM wins (ambiguous)');
  assert.equal(stretchSourceBpm(framesFor(112, 126), SR, 120, 126), 126, 'the scene tempo settles it');
});

test('our own exports (whole beats at the song BPM) keep rate 1', () => {
  const song = [64, 32, 16].map((beats) => pad(framesFor(beats, 124), 'MT'));
  const sb = sceneStretchBpm(song, 124);
  assert.equal(sb, 124);
  for (const p of song) assert.equal(stretchRate(p, p.lengthSample, SR, 124, sb), 1);
});

test('stretch off, one-shots under a beat and odd lengths play at their own speed', () => {
  assert.equal(stretchRate(pad(framesFor(16, 126), 'Off'), framesFor(16, 126), SR, 120), 1);
  assert.equal(stretchSourceBpm(9000, SR, 120), null);
  assert.equal(stretchSourceBpm(framesFor(15.5, 120), SR, 120), null); // 3.1 % off the nearest whole beat count
});

test('a 4-bar slice of a 126 BPM stem fills exactly 4 bars at 122 and at 120 (no gap at the pattern end)', () => {
  const stem = pad(framesFor(128, 126));
  const sb = sceneStretchBpm([stem], 122);
  for (const bpm of [122, 120]) {
    const p = voiceParams(stem, { slice: { startFrame: framesFor(16, 126), lengthFrames: framesFor(16, 126) } }, SR, stem.lengthSample / SR, { bpm, sceneBpm: sb });
    assert.ok(Math.abs(p.wallDuration - 64 * stepSeconds(bpm)) < 1e-4, `${bpm}: ${p.wallDuration} vs ${64 * stepSeconds(bpm)}`);
    assert.equal(p.offset, framesFor(16, 126) / SR, 'the window start stays in source frames');
  }
});

test('voiceParams without a bpm is unchanged (rate 1 on stretched pads)', () => {
  const p = voiceParams(pad(framesFor(16, 126)), null, SR, framesFor(16, 126) / SR);
  assert.equal(p.rate, 1);
});

test('driver: hits land on the AudioContext grid and a stretched loop gets its rate', async () => {
  const { createPreviewPlayer } = await import('../sp16-preview-player.js');
  const { parseSampleRef } = await import('../sp16-project-reader.js');
  const loopFrames = framesFor(16, 126);
  const starts = [];
  const audio = installFakeAudio({
    duration: loopFrames / SR, sampleRate: SR, manualClock: true, realTimers: true,
    onSourceStart: (n, [when]) => starts.push({ when, rate: n.playbackRate.value }),
  });
  try {
    const mk = (name, stretchMode) => ({ volume: 100, pan: 0, startSample: 0, lengthSample: loopFrames, stretchMode, sample: parseSampleRef(`$Int0/%Smp/a/${name}.wav`) });
    const tracks = Array.from({ length: 16 }, (_, i) => (i === 0 ? mk('fake-loop', 'Resample') : i === 1 ? mk('fake-hat', 'Off') : { notEmulated: [], sample: null }));
    const events = [{ trackIndex: 0, stepIndex: 0 }, ...Array.from({ length: 16 }, (_, s) => ({ trackIndex: 1, stepIndex: s }))];
    const scene = { slot: 0, name: 's', bpm: 0, effectiveBpm: 122, tracks, patterns: [{ index: 0, length: 16, events, trackMutes: Array(16).fill(false), trackSolos: Array(16).fill(false) }] };
    const player = createPreviewPlayer({ loadBytes: async () => new Uint8Array(64) });
    player.setProject({ scenes: [scene], rootId: 'r', fileKey: 'r:f', bpm: 122, arrangement: null });
    await player.prime();
    await player.preloadScene(0, { wait: true });
    await player.play({ sceneSlot: 0 });
    for (let i = 0; i < 24; i += 1) { // the clock moves less than one lookahead per timer tick, as a running context does
      audio.ctx().currentTime += 0.08;
      await new Promise((r) => setTimeout(r, 30));
    }
    player.stop(); player.dispose();
    const step = stepSeconds(122);
    const first = starts[0].when;
    assert.ok(starts.length >= 16, `${starts.length} starts`);
    for (const s of starts) assert.ok(Math.abs((s.when - first) / step - Math.round((s.when - first) / step)) < 1e-6, `onset ${s.when} off the grid`);
    const loop = starts.find((s) => s.rate !== 0 && s.rate !== 1);
    assert.ok(loop && Math.abs(loop.rate - 122 / 126) < 1e-9, `loop rate ${loop?.rate}`);
  } finally { audio.restore(); }
});
