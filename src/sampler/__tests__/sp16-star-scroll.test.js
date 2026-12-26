// FAVORITES star list: the selected row is scrolled into view again after a layout change (phone rotate), not only after a selection change.
import test from 'node:test';
import assert from 'node:assert/strict';
import { renderHook } from './fixtures/hook-runner.js';
import './fixtures/resolve-extensionless.mjs';

const { useSp16StarList } = await import('../useSp16Favorites.js');

globalThis.window = { addEventListener() {}, removeEventListener() {} };

test('bug 7: a layout change re-scrolls the list to the selected star', () => {
  const stars = Array.from({ length: 40 }, (_, i) => ({ id: `s${i}`, rootId: 'r', path: `p${i}`, slot: 0 }));
  const props = (layoutKey) => ({
    favDoc: { stars }, slotMoveBusyRef: { current: false }, favRun: async () => ({ status: 200 }), osd: () => {}, favFolder: null, view: 'favorites', layoutKey,
  });
  const el = { scrollTop: 0, clientHeight: 100 };
  const h = renderHook((p) => useSp16StarList(p), props('desktop'));
  h.result.starListRef.current = el;
  h.result.setStarSelId('s20');
  const afterSelect = el.scrollTop;
  assert.ok(afterSelect > 0, 'selecting a far row scrolls to it');
  el.scrollTop = 0; // the rotate resets the scroller
  h.rerender(props('phone'));
  assert.ok(el.scrollTop > 0, 'the layout change scrolled to the star again');
  h.unmount();
});
