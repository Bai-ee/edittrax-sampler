import test from 'node:test';
import assert from 'node:assert/strict';
import { autoArrangeScene, describeArrangement, measurePatterns, rowSections } from '../sp16-auto-arrange.js';

const names = ['kick_a', 'hat_a', 'bass_a', 'pad_a', 'vox_a', 'clap_a', 'perc_a', 'fx_a'];
const tracks = names.map((n) => ({ sample: { relPath: `Kit/${n}.wav` } }));
const pat = (index, bars, trackIdx, perTrack = 4) => ({
  index, length: bars * 16, events: trackIdx.flatMap((t) => Array.from({ length: perTrack * bars }, (_, i) => ({ trackIndex: t, stepIndex: i * 4 % (bars * 16) }))),
});
const full = () => ({ slot: 2, tracks, patterns: [
  pat(0, 2, [1, 3]), pat(1, 4, [0, 1]), pat(2, 4, [0, 1, 2]), pat(3, 4, [0, 1, 2, 3, 5]), pat(4, 8, [0, 1, 2, 3, 4, 5, 6], 8), pat(5, 2, [3, 4]), pat(6, 4, [0, 2, 3, 5, 6], 6),
] });
const barsOf = (rows, scene) => rows.reduce((s, r) => s + r.repeats * (scene.patterns.find((p) => p.index === r.pattern).length / 16), 0);

test('lands on 8-bar phrase boundaries near the target', () => {
  const sc = full();
  for (const bars of [32, 64, 96, 128]) for (const seed of [1, 2, 3]) {
    const rows = autoArrangeScene(sc, { bars, seed });
    const t = barsOf(rows, sc);
    assert.equal(t % 8, 0, `bars ${bars} seed ${seed} total ${t}`);
    assert.ok(Math.abs(t - bars) <= 16, `total ${t} vs ${bars}`);
  }
});

test('rows have the reader shape and point at patterns with events', () => {
  const sc = full(); sc.patterns.push({ index: 9, length: 16, events: [] });
  const rows = autoArrangeScene(sc, { seed: 5 });
  assert.ok(rows.length > 4);
  for (const r of rows) {
    assert.deepEqual(Object.keys(r).sort(), ['bpm', 'pattern', 'repeats', 'scene']);
    assert.equal(r.scene, 2); assert.equal(r.bpm, 0); assert.ok(r.repeats >= 1 && r.repeats <= 4);
    assert.ok(sc.patterns.find((p) => p.index === r.pattern).events.length > 0);
  }
  assert.ok(!rows.some((r) => r.pattern === 9));
});

test('variety: no pattern runs more than 16 bars; several patterns used', () => {
  const sc = full();
  for (const seed of [1, 2, 3, 4]) {
    const rows = autoArrangeScene(sc, { seed });
    let run = 0; let prev = -1;
    for (const r of rows) {
      const b = r.repeats * (sc.patterns.find((p) => p.index === r.pattern).length / 16);
      run = r.pattern === prev ? run + b : b; prev = r.pattern;
      assert.ok(run <= 16, `seed ${seed} run ${run}`);
    }
    assert.ok(new Set(rows.map((r) => r.pattern)).size >= 4);
  }
});

test('deterministic per seed; another seed gives an alternative', () => {
  const sc = full();
  assert.deepEqual(autoArrangeScene(sc, { seed: 7 }), autoArrangeScene(sc, { seed: 7 }));
  const seen = new Set([1, 2, 3, 4, 5, 6].map((s) => JSON.stringify(autoArrangeScene(sc, { seed: s }))));
  assert.ok(seen.size > 1);
});

test('classification: a no-kick pattern is a break, the busiest kick pattern a peak', () => {
  const m = measurePatterns(full());
  assert.equal(m.find((p) => p.index === 0).cls, 'break');
  assert.equal(m.find((p) => p.index === 4).cls, 'peak');
});

test('single pattern fills the form with one pattern', () => {
  const sc = { slot: 0, tracks, patterns: [pat(0, 2, [0, 1])] };
  const rows = autoArrangeScene(sc, { bars: 64 });
  assert.ok(rows.every((r) => r.pattern === 0));
  assert.equal(barsOf(rows, sc), 64);
  assert.equal(barsOf(autoArrangeScene(sc), sc), 128);
});

test('empty scene gives no rows', () => {
  assert.deepEqual(autoArrangeScene({ slot: 0, tracks, patterns: [] }), []);
  assert.deepEqual(autoArrangeScene({ slot: 0, tracks, patterns: [{ index: 0, length: 16, events: [] }] }), []);
  assert.deepEqual(autoArrangeScene(null), []);
});

test('describeArrangement: contiguous sections covering all bars', () => {
  const sc = full();
  const rows = autoArrangeScene(sc, { seed: 3 });
  const d = describeArrangement(rows, sc);
  assert.ok(d.length >= 2);
  assert.equal(d[0].section, 'intro');
  assert.equal(d.reduce((s, x) => s + x.bars, 0), barsOf(rows, sc));
  d.reduce((at, x) => { assert.equal(x.startBar, at); assert.match(x.text, /^[A-Z]+ \d+-\d+ P/); return at + x.bars; }, 0);
  assert.deepEqual(describeArrangement([], sc), []);
});

test('rowSections: one label per row, `first` marks each section opener', () => {
  const sc = full();
  const rows = autoArrangeScene(sc, { seed: 3 });
  const d = describeArrangement(rows, sc);
  const rs = rowSections(rows, sc);
  assert.equal(rs.length, rows.length);
  assert.equal(rs.filter((r) => r.first).length, d.length);
  assert.deepEqual(rs.filter((r) => r.first).map((r) => r.text), d.map((x) => x.text));
  assert.ok(rs.every((r) => r.section === r.section.toUpperCase() && r.section));
  assert.deepEqual(rowSections([], sc), []);
});
