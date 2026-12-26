import assert from 'node:assert/strict';
import test from 'node:test';
import {
  endPadding, fadeState, pageInfo, pageLabel, releaseTarget, revealRow, snapScroll, thumbGeometry, viewportHeight, visibleRows,
} from '../sp16-lcd-scroll.js';

test('visibleRows and viewportHeight show whole rows only', () => {
  assert.equal(visibleRows(100, 32), 3);
  assert.equal(visibleRows(10, 32), 1);
  assert.equal(viewportHeight(100, 32), 96);
  assert.equal(viewportHeight(100, 25, 1), 4 * 25 - 1); // 24px rows, 1px gap: (100 + 1) / 25 = 4 rows
  assert.equal(viewportHeight(20, 32), 20); // not even one row fits: keep the room
});

test('endPadding puts the end of the list on the grid', () => {
  assert.equal(endPadding({ contentH: 320, viewH: 96, pitch: 32 }), 0); // (320 - 96) = 7 rows
  assert.equal(endPadding({ contentH: 330, viewH: 96, pitch: 32 }), 22); // 234 -> 256
  assert.equal(endPadding({ contentH: 80, viewH: 96, pitch: 32 }), 0); // fits: no scroll, no pad
  const pad = endPadding({ contentH: 345, viewH: 96, pitch: 32, origin: 5 });
  assert.equal((345 + pad - 96 - 5) % 32, 0);
});

test('snapScroll lands on rows, clamped to the list', () => {
  const g = { pitch: 32, max: 224 };
  assert.equal(snapScroll(47, g), 32);
  assert.equal(snapScroll(49, g), 64);
  assert.equal(snapScroll(33, { ...g, dir: 1 }), 64);
  assert.equal(snapScroll(63, { ...g, dir: -1 }), 32);
  assert.equal(snapScroll(-20, g), 0);
  assert.equal(snapScroll(900, g), 224);
  assert.equal(snapScroll(100, { pitch: 32, origin: 10, max: 200 }), 106);
  assert.equal(snapScroll(100, { pitch: 0, max: 50 }), 50);
});

test('releaseTarget: slow release lands on the nearest row, fast release moves one page', () => {
  const base = { pitch: 32, max: 320, pageRows: 3 };
  assert.equal(releaseTarget({ ...base, startTop: 64, top: 100, velocity: -0.1 }), 96);
  assert.equal(releaseTarget({ ...base, startTop: 64, top: 80, velocity: -1.2 }), 160); // page down from row 2
  assert.equal(releaseTarget({ ...base, startTop: 64, top: 50, velocity: 1.2 }), 0); // page up clamps at the top
  assert.equal(releaseTarget({ ...base, startTop: 300, top: 310, velocity: -2 }), 320);
  assert.equal(releaseTarget({ ...base, startTop: 70, top: 70, velocity: 0 }), 64);
});

test('revealRow scrolls by whole rows and leaves a visible row alone', () => {
  const g = { viewH: 95, pitch: 32, max: 320 }; // 3 rows, no gap trailing
  assert.equal(revealRow({ ...g, rowTop: 32, rowBottom: 64, scrollTop: 0 }), 0);
  assert.equal(revealRow({ ...g, rowTop: 96, rowBottom: 128, scrollTop: 0 }), 64); // bottom edge 128 minus 95 = 33, next row start is 64
  assert.equal(revealRow({ ...g, rowTop: 32, rowBottom: 64, scrollTop: 96 }), 32);
  assert.equal(revealRow({ ...g, rowTop: 320, rowBottom: 352, scrollTop: 0 }), 288);
});

test('pageInfo counts pages of visible rows', () => {
  assert.deepEqual(pageInfo({ scrollTop: 0, max: 224, pitch: 32, rows: 10, perPage: 3 }), { page: 1, pages: 4 });
  assert.deepEqual(pageInfo({ scrollTop: 96, max: 224, pitch: 32, rows: 10, perPage: 3 }), { page: 2, pages: 4 });
  assert.deepEqual(pageInfo({ scrollTop: 224, max: 224, pitch: 32, rows: 10, perPage: 3 }), { page: 4, pages: 4 });
  assert.deepEqual(pageInfo({ scrollTop: 0, max: 0, pitch: 32, rows: 3, perPage: 3 }), { page: 1, pages: 1 });
  assert.equal(pageLabel({ page: 3, pages: 8 }), '3/8');
  assert.equal(pageLabel({ page: 1, pages: 1 }), '');
});

test('thumbGeometry is sized to the visible fraction and hidden when everything fits', () => {
  assert.equal(thumbGeometry({ scrollTop: 0, viewH: 100, contentH: 100, trackH: 100 }).visible, false);
  const a = thumbGeometry({ scrollTop: 0, viewH: 100, contentH: 400, trackH: 100 });
  assert.deepEqual([a.visible, a.size, a.offset], [true, 25, 0]);
  const b = thumbGeometry({ scrollTop: 300, viewH: 100, contentH: 400, trackH: 100 });
  assert.deepEqual([b.size, b.offset], [25, 75]);
  assert.equal(thumbGeometry({ scrollTop: 0, viewH: 10, contentH: 4000, trackH: 100 }).size, 14); // never thinner than the minimum
});

test('fadeState fades only toward more content', () => {
  assert.deepEqual(fadeState({ scrollTop: 0, max: 100 }), { top: false, bottom: true });
  assert.deepEqual(fadeState({ scrollTop: 50, max: 100 }), { top: true, bottom: true });
  assert.deepEqual(fadeState({ scrollTop: 100, max: 100 }), { top: true, bottom: false });
  assert.deepEqual(fadeState({ scrollTop: 0, max: 0 }), { top: false, bottom: false });
});
