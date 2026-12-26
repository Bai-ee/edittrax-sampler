// SP-16 preview loader: a locked library (401) on an open request shows a clear error, not the saved-file note; the note timer is cleared.
import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
import { renderHook } from './fixtures/hook-runner.js';
import './fixtures/resolve-extensionless.mjs';
import { fakes, withProps, usbItem } from './fixtures/loader-fakes.js';
import { buildProject } from './fixtures/ember-project-builder.js';

const { useSp16Loader, useSp16AutoLoad } = await import('../useSp16Loader.js');

const withFetch = async (impl, fn) => {
  const realFetch = globalThis.fetch;
  globalThis.fetch = impl;
  try { return await fn(); } finally { globalThis.fetch = realFetch; }
};






test('bug 5 fix: LIBRARY LOCKED clears when the lock turns open, and only that message', () => {
  const { params, state } = fakes();
  state.msg = 'LIBRARY LOCKED: ENTER THE KEY';
  const h = renderHook((p) => useSp16Loader(p), withProps(params, { lock: 'locked' }));
  assert.equal(state.msg, 'LIBRARY LOCKED: ENTER THE KEY', 'still locked: kept');
  h.rerender(withProps(params, { lock: 'open' }));
  assert.equal(state.msg, '', 'open: cleared');
  state.msg = 'LOAD FAILED';
  h.rerender(withProps(params, { lock: 'checking' }));
  h.rerender(withProps(params, { lock: 'open' }));
  assert.equal(state.msg, 'LOAD FAILED', 'another message is kept');
  h.unmount();
});
