// Live tempo edit in the preview sequencer + the SAVE TO VIRTUAL browser client. Synthetic data, fake fetch.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createSequencer } from '../sp16-preview-player.js';
import { saveTempoEditToVirtual } from '../sp16-virtual-client.js';

const sc = (slot, bpm, effectiveBpm) => ({ slot, bpm, effectiveBpm, tracks: [], patterns: [{ index: 0, length: 16, events: [] }] });

test('sequencer.setTempo: the very next tick uses the new scene / project tempo (scene 0 follows the project)', () => {
  const seq = createSequencer({ scenes: [sc(0, 0, 124), sc(2, 126, 126)], projectBpm: 124 });
  seq.requestScene(0, 0);
  seq.start({});
  assert.equal(seq.next().bpm, 124);
  seq.setTempo(126, [sc(0, 0, 126), sc(2, 130.5, 130.5)]);
  assert.equal(seq.next().bpm, 126); // scene 0 now follows project 126
});

test('sequencer.setTempo: a scene tempo wins over the project; arrangement rows resolve against the new tempo', () => {
  const rows = [{ scene: 2, pattern: 0, repeats: 1, bpm: 0 }, { scene: 0, pattern: 0, repeats: 1, bpm: 0 }];
  const seq = createSequencer({ scenes: [sc(0, 0, 124), sc(2, 126, 126)], projectBpm: 124, arrangement: { rows } });
  seq.start({ arr: true });
  assert.equal(seq.next().bpm, 126);
  seq.setTempo(124, [sc(0, 0, 124), sc(2, 128, 128)]);
  for (let i = 0; i < 15; i += 1) seq.next();
  assert.equal(seq.next().bpm, 128); // row 0 still runs at scene 3's new tempo; row 1 (bpm 0) follows the previous row
});

const okRes = (body, status = 200) => ({ ok: status < 300, status, json: async () => body });


