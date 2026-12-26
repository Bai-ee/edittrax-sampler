// SP-16 preview boot auto-load: waits for a pick, opens the default when its batch arrives, never after the user opened something.
import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
import { renderHook } from './fixtures/hook-runner.js';
import './fixtures/resolve-extensionless.mjs';
import { fakes, withProps, usbItem } from './fixtures/loader-fakes.js';
import { buildProject } from './fixtures/ember-project-builder.js';

const { useSp16Loader, useSp16AutoLoad } = await import('../useSp16Loader.js');

test('bug 6: the boot auto-load waits for the default project and opens it when its batch arrives', () => {
  const opened = [];
  const autoLoadedRef = { current: false };
  const def = { rootId: 'r0', path: 'Projects/Default.tpkg' };
  const defaultProjectRef = { current: def };
  const loadItem = (i) => { opened.push(i.path); autoLoadedRef.current = true; };
  const store = new Map();
  globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) };
  const other = { rootId: 'r0', path: 'Projects/Other.prj', name: 'Other.prj' };
  const wanted = { rootId: 'r0', path: def.path, name: 'Default.tpkg' };
  const h = renderHook((p) => useSp16AutoLoad(p), { autoLoadedRef, project: null, items: [other], defaultProjectRef, loadItem });
  assert.deepEqual(opened, [], 'nothing to open yet');
  h.rerender({ autoLoadedRef, project: null, items: [other, wanted], defaultProjectRef, loadItem });
  assert.deepEqual(opened, [def.path]);
  h.unmount();
});

test('bug 6: an explicit open by the user wins over a later batch', () => {
  const opened = [];
  const autoLoadedRef = { current: false };
  const def = { rootId: 'r0', path: 'Projects/Default.tpkg' };
  const defaultProjectRef = { current: def };
  const loadItem = (i) => { opened.push(i.path); };
  globalThis.localStorage = { getItem: () => null, setItem: () => {} };
  const other = { rootId: 'r0', path: 'Projects/Other.prj', name: 'Other.prj' };
  const wanted = { rootId: 'r0', path: def.path, name: 'Default.tpkg' };
  const h = renderHook((p) => useSp16AutoLoad(p), { autoLoadedRef, project: null, items: [other], defaultProjectRef, loadItem });
  autoLoadedRef.current = true; // the user opened something (loadItem sets this)
  h.rerender({ autoLoadedRef, project: null, items: [other, wanted], defaultProjectRef, loadItem });
  assert.deepEqual(opened, []);
  h.unmount();
});
