// SP-16 preview loader: a failed USB read (throws, or no stick) clears the busy flag and shows an error.
import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
import { renderHook } from './fixtures/hook-runner.js';
import './fixtures/resolve-extensionless.mjs';
import { fakes, withProps, usbItem } from './fixtures/loader-fakes.js';
import { buildProject } from './fixtures/ember-project-builder.js';

const { useSp16Loader, useSp16AutoLoad } = await import('../useSp16Loader.js');

test('bug 4: a USB read that throws clears the busy flag and shows an error', async () => {
  const { params, msgs, refs } = fakes();
  refs.usbRef.current = { readFile: async () => { throw new Error('read failed'); } };
  const h = renderHook((p) => useSp16Loader(p), params);
  await h.result.loadItem(usbItem);
  assert.equal(refs.loadBusyRef.current, false, 'busy flag cleared');
  assert.match(msgs.at(-1), /FAILED|NOT FOUND/);
});

test('bug 4: no stick (usbRef empty) clears the busy flag and shows an error', async () => {
  const { params, msgs, refs } = fakes();
  const h = renderHook((p) => useSp16Loader(p), params);
  await h.result.loadItem(usbItem);
  assert.equal(refs.loadBusyRef.current, false);
  assert.match(msgs.at(-1), /FAILED|NOT FOUND/);
});


test('bug 4 fix: a throw after the project was applied does not turn a good load into LOAD FAILED', async () => {
  const bytes = await buildProject({ scenes: [{ slot: 0, name: 'A', pads: [{ url: '$Ext0/%Smp/Kit/a.wav' }], patterns: [{ index: 0, length: 16, steps: [{ track: 0, step: 0 }] }] }] });
  const { params, msgs, refs } = fakes();
  refs.playerRef.current = new Proxy({}, { get: (t, k) => (k === 'preloadScene' ? () => { throw new Error('late'); } : () => Promise.resolve(true)) });
  refs.usbRef.current = { readFile: async () => bytes };
  const warn = console.warn;
  const warned = [];
  console.warn = (...a) => warned.push(a);
  try {
    const h = renderHook((p) => useSp16Loader(p), params);
    await h.result.loadItem(usbItem);
  } finally { console.warn = warn; }
  assert.ok(!msgs.includes('LOAD FAILED'), `a good load was flipped to failed: ${JSON.stringify(msgs)}`);
  assert.equal(warned.length, 1, 'the error is logged once');
});

test('loadFromMemory: a throw while applying the parsed project clears LOADING and the busy flag, logged once', async () => {
  const bytes = await buildProject({ scenes: [{ slot: 0, name: 'A', pads: [{ url: '$Ext0/%Smp/Kit/a.wav' }], patterns: [{ index: 0, length: 16, steps: [{ track: 0, step: 0 }] }] }] });
  const { params, msgs, refs } = fakes();
  refs.playerRef.current = new Proxy({}, { get: (t, k) => (k === 'setProject' ? (p) => { if (p) throw new Error('apply'); } : () => Promise.resolve(true)) });
  const warn = console.warn;
  const warned = [];
  const lost = [];
  const onLost = (e) => lost.push(e);
  console.warn = (...a) => warned.push(a);
  process.on('unhandledRejection', onLost);
  try {
    const h = renderHook((p) => useSp16Loader(p), params);
    h.result.loadFromMemory('id-1', bytes, 'fake.prj');
    for (let i = 0; i < 50 && refs.loadBusyRef.current; i += 1) await new Promise((r) => setTimeout(r, 10));
  } finally { console.warn = warn; process.off('unhandledRejection', onLost); }
  assert.deepEqual(lost, [], 'no unhandled rejection');
  assert.equal(refs.loadBusyRef.current, false, 'busy flag cleared');
  assert.equal(msgs.at(-1), 'LOAD FAILED');
  assert.equal(warned.length, 1, 'the error is logged once');
});
