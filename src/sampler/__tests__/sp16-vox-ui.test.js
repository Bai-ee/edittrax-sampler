import assert from 'node:assert/strict';
import test from 'node:test';
import {
  prepareItems, filterItems, sortItems, groupItems, visibleRows, windowRange, scrollForRow, voxCountLine, itemTags,
  fmtDuration, previewRangeEnd, previewTooBig, extOf, baseName, VOX_ROW_H,
} from '../sp16-vox-ui.js';

const INDEX = {
  v: 1,
  builtAt: 1000,
  dirs: ['FakeRoot/Proj A Project/Samples/Recorded', 'FakeRoot/Loose Folder', 'FakeRoot/Proj B Project/Samples/Imported'],
  projects: ['Proj A', 'Proj B'],
  items: [
    { id: '0000000000000001', n: '0001 Vox Main.wav', d: 0, p: 0, t: 'Lead Vox', c: 'vocal', q: 3, s: 'ableton', aj: 1, f: 'rec', bpm: 124, sr: 44100, ch: 2, b: 24, ms: 18234, z: 3215000, m: 300 },
    { id: '0000000000000002', n: '0002 Adlibs.aif', d: 0, p: 0, t: '', c: 'vocal', q: 3, s: 'ableton', ms: 4000, z: 900000, m: 200 },
    { id: '0000000000000003', n: 'maybe verse.wav', d: 2, p: 1, c: 'vocal', q: 1, s: 'ableton', m: 500 },
    { id: '0000000000000004', n: 'Choir Take.mp3', d: 1, c: 'vocal', q: 2, s: 'other', m: 100 },
    { id: '0000000000000005', n: 'Kick 01.wav', d: 2, p: 1, c: 'drums', q: 3, s: 'ableton', m: 600 },
  ],
};

test('prepareItems resolves tables, lowercases the haystack, groups loose items by folder', () => {
  const items = prepareItems(INDEX);
  assert.equal(items.length, 5);
  const a = items[0];
  assert.equal(a.project, 'Proj A');
  assert.equal(a.ext, 'wav');
  assert.equal(a.groupKey, 'p:0');
  assert.equal(a.hay, a.hay.toLowerCase());
  assert.ok(a.hay.includes('lead vox') && a.hay.includes('proj a') && a.hay.includes('recorded'));
  const loose = items[3];
  assert.equal(loose.project, null);
  assert.equal(loose.groupKey, 'd:1');
  assert.equal(loose.groupLabel, 'FakeRoot / Loose Folder');
});

test('prepareItems tolerates a missing or empty index', () => {
  assert.deepEqual(prepareItems(null), []);
  assert.deepEqual(prepareItems({ items: [{ nope: 1 }] }), []);
});

test('filterItems: VOX tab hides non-vocals and MAYBE until asked', () => {
  const items = prepareItems(INDEX);
  const base = { tab: 'vox', vtag: false, maybe: false, query: '' };
  assert.deepEqual(filterItems(items, base).map((i) => i.id.slice(-1)), ['1', '2', '4']);
  assert.deepEqual(filterItems(items, { ...base, maybe: true }).map((i) => i.id.slice(-1)), ['1', '2', '3', '4']);
});



test('visibleRows: one project open at a time, item ordinals count open items only', () => {
  const groups = groupItems(sortItems(filterItems(prepareItems(INDEX), { tab: 'all' })));
  const closed = visibleRows(groups, null);
  assert.equal(closed.length, 3);
  assert.ok(closed.every((r) => r.kind === 'project'));
  const open = visibleRows(groups, groups[1].key);
  assert.deepEqual(open.map((r) => r.kind), ['project', 'project', 'item', 'item', 'project']);
  assert.deepEqual(open.filter((r) => r.kind === 'item').map((r) => r.i), [0, 1]);
  assert.deepEqual(open.filter((r) => r.kind === 'project').map((r) => r.n), [0, 1, 2]);
});

test('windowRange renders only the viewport plus overscan, never thousands of rows', () => {
  assert.deepEqual(windowRange({ total: 0 }), { start: 0, end: 0 });
  const r = windowRange({ scrollTop: 17 * 1000, viewportH: 170, total: 5000, overscan: 6 });
  assert.equal(r.start, 994);
  assert.ok(r.end - r.start <= 10 + 12 + 1);
  assert.deepEqual(windowRange({ scrollTop: 0, viewportH: 170, total: 3, overscan: 6 }), { start: 0, end: 3 });
  assert.equal(windowRange({ scrollTop: 99999, viewportH: 170, total: 100 }).end, 100);
});

test('scrollForRow scrolls only when the row is out of view', () => {
  const v = { scrollTop: 170, viewportH: 170 };
  assert.equal(scrollForRow(12, v), 170);
  assert.equal(scrollForRow(5, v), 5 * VOX_ROW_H);
  assert.equal(scrollForRow(30, v), 30 * VOX_ROW_H + VOX_ROW_H - 170);
});

test('voxCountLine uses plain words and no middle dot', () => {
  const g = (n) => Array.from({ length: n }, () => ({}));
  assert.equal(voxCountLine(g(2), g(7), 'vox'), '2 PROJECTS / 7 VOCALS');
  assert.equal(voxCountLine(g(1), g(1), 'vox'), '1 PROJECT / 1 VOCAL');
  assert.equal(voxCountLine(g(1), g(3), 'all'), '1 PROJECT / 3 SAMPLES');
  assert.ok(!voxCountLine(g(2), g(7)).includes('·'));
});


test('fmtDuration / extOf / baseName', () => {
  assert.equal(fmtDuration(18234), '0:18');
  assert.equal(fmtDuration(125000), '2:05');
  assert.equal(fmtDuration(0), '');
  assert.equal(fmtDuration(undefined), '');
  assert.equal(extOf('A.B.WAV'), 'wav');
  assert.equal(extOf('noext'), '');
  assert.equal(baseName('0001 Vox.wav'), '0001 Vox');
});

test('previewRangeEnd: ~45 s of PCM, 8 MB cap when the format is unknown, 3 MB for mp3, whole m4a, whole file when small', () => {
  const wav = { ext: 'wav', size: 200e6, sr: 44100, ch: 2, bits: 24 };
  const end = previewRangeEnd(wav);
  assert.equal(end, Math.ceil(44100 * 2 * 3 * 45) + 64 * 1024 - 1);
  assert.equal(previewRangeEnd({ ext: 'wav', size: 200e6 }), 8 * 1024 * 1024 - 1);
  assert.equal(previewRangeEnd({ ext: 'mp3', size: 80e6 }), 3 * 1024 * 1024 - 1);
  assert.equal(previewRangeEnd({ ext: 'mp3', size: 2e6 }), null);
  assert.equal(previewRangeEnd({ ext: 'm4a', size: 5e6 }), null);
  assert.equal(previewRangeEnd(wav, { headerSlack: 1024 * 1024 }), Math.ceil(44100 * 2 * 3 * 45) + 1024 * 1024 - 1);
  assert.equal(previewRangeEnd({ ext: 'wav', size: 1e6, sr: 44100, ch: 2, bits: 16 }), null);
  assert.equal(previewRangeEnd({ ext: 'wav', size: 900e6, sr: 96000, ch: 2, bits: 32 }), 24 * 1024 * 1024 - 1);
});

test('previewTooBig: m4a only, past 6 MB or of unknown size', () => {
  assert.equal(previewTooBig({ ext: 'm4a', size: 6 * 1024 * 1024 }), false);
  assert.equal(previewTooBig({ ext: 'm4a', size: 6 * 1024 * 1024 + 1 }), true);
  assert.equal(previewTooBig({ ext: 'm4a' }), true);
  assert.equal(previewTooBig({ ext: 'mp3', size: 90e6 }), false);
  assert.equal(previewTooBig({ ext: 'wav', size: 90e6 }), false);
});
