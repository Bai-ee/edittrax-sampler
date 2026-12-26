import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToString } from 'react-dom/server';
import { FONT, PHONE, PALETTE, EMBER_BUTTON_DECLARATIONS } from '../sp16-css-tokens.js';
import {
  two, fileBase, TRACKS, BLOCK_STEPS, OSD_DEFAULT_MS,
} from '../sp16-lcd-consts.js';
import { downloadBytes } from '../download-bytes.js';
import useElementSize from '../useElementSize.js';
import useArmedConfirm from '../useArmedConfirm.js';
import useDecodedPad from '../useDecodedPad.js';

test('css tokens keep the values the stylesheets had', () => {
  assert.equal(FONT, '"Helvetica Neue", Arial, sans-serif');
  assert.equal(PHONE, '#sp16-preview-unit[data-layout="phone"]');
  assert.deepEqual(Object.values(PALETTE), ['#e9eaee', '#8d9099', '#f1f2f4', '#1c1e22', '#484b52', '#0e0f11']);
});

test('the EMBER button declarations are the text both rules carried', () => {
  assert.equal(
    EMBER_BUTTON_DECLARATIONS,
    'appearance:none;font:inherit;color:#f1f2f4;min-width:0;height:20px;padding:0 8px;display:flex;align-items:center;justify-content:center;gap:4px;border:1px solid #484b52;border-radius:2px;background:#1c1e22;font-size:8px;font-weight:700;letter-spacing:.06em;white-space:nowrap;cursor:pointer;touch-action:manipulation',
  );
});

test('two pads to two digits; fileBase drops one short extension', () => {
  assert.equal(two(3), '03');
  assert.equal(two(12), '12');
  assert.equal(fileBase('Kit A.wav'), 'Kit A');
  assert.equal(fileBase('a.b.prj'), 'a.b');
  assert.equal(fileBase('noext'), 'noext');
  assert.equal(fileBase(null), '');
  assert.equal(fileBase('x.tpkg-old'), 'x.tpkg-old');
});

test('track, block and OSD constants', () => {
  assert.equal(TRACKS, 16);
  assert.equal(BLOCK_STEPS, 64);
  assert.equal(OSD_DEFAULT_MS, 1800); // the short tier (was 1100 before the three OSD tiers)
});

test('downloadBytes builds the link, clicks it and revokes after the given delay', () => {
  const log = [];
  const timers = [];
  const saved = { document: globalThis.document, URL: globalThis.URL, setTimeout: globalThis.setTimeout, Blob: globalThis.Blob };
  const a = { click: () => log.push('click'), remove: () => log.push('remove') };
  globalThis.document = { createElement: () => a, body: { appendChild: (el) => log.push(el === a ? 'append' : 'bad') } };
  globalThis.URL = { createObjectURL: (b) => { log.push(`blob:${b.type}:${b.size}`); return 'blob:x'; }, revokeObjectURL: (u) => log.push(`revoke:${u}`) };
  globalThis.setTimeout = (fn, ms) => { timers.push(ms); fn(); };
  try {
    downloadBytes(new Uint8Array([1, 2, 3]), 'set.tpkg', 5000);
    assert.deepEqual(log, ['blob:application/octet-stream:3', 'append', 'click', 'remove', 'revoke:blob:x']);
    assert.deepEqual(timers, [5000]);
    assert.equal(a.href, 'blob:x');
    assert.equal(a.download, 'set.tpkg');
    assert.equal(a.rel, undefined);
    downloadBytes(new Uint8Array(1), 'b.bin', 30000, { rel: 'noopener' });
    assert.equal(a.rel, 'noopener');
    assert.deepEqual(timers, [5000, 30000]);
  } finally {
    Object.assign(globalThis, saved);
  }
});

test('hooks start in their resting state', () => {
  let seen;
  function Probe() {
    const ref = React.useRef(null);
    const size = useElementSize(ref);
    const [armed] = useArmedConfirm(2500);
    const pcm = useDecodedPad({ getDecoded: () => 'pcm' }, false, 0, 0, 0, [1]);
    const pcm2 = useDecodedPad({ getDecoded: (s, t) => `pcm${s}${t}` }, true, 2, 3, 0);
    seen = { size, armed, pcm, pcm2 };
    return React.createElement('i', { ref });
  }
  renderToString(React.createElement(Probe));
  assert.deepEqual(seen, { size: { w: 0, h: 0 }, armed: false, pcm: null, pcm2: 'pcm23' });
});
