import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BOOT_FLAG, MIN_MS, SWEEP_MS, IDLE_GRACE_MS, MAX_MS, SAMPLE_CAP_MS, shouldPlayBoot, markBootPlayed, parseSampleProgress, isLoadFailure,
  realProgress, bootDecision, barValue, canShowReady, cascadeDelays, buildDateLabel,
} from '../sp16-boot.js';
import { BOOT_CSS, CASCADE_TARGETS, DIAL_TARGETS } from '../sp16-boot-css.js';
import { LOAD_PANEL_CSS } from '../sp16-load-panel-css.js';

const store = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) }; };

test('plays once per session', () => {
  const s = store();
  assert.equal(shouldPlayBoot(s), true);
  markBootPlayed(s);
  assert.equal(s.getItem(BOOT_FLAG), '1');
  assert.equal(shouldPlayBoot(s), false);
});

test('a blocked store plays and never throws', () => {
  const bad = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); } };
  assert.equal(shouldPlayBoot(bad), true);
  assert.doesNotThrow(() => markBootPlayed(bad));
  assert.equal(shouldPlayBoot(null), true);
});

test('parseSampleProgress', () => {
  assert.deepEqual(parseSampleProgress('SAMPLES 3/8'), { done: 3, total: 8 });
  assert.equal(parseSampleProgress('SAMPLES 0/0'), null);
  assert.equal(parseSampleProgress(''), null);
  assert.equal(parseSampleProgress(null), null);
  assert.deepEqual(parseSampleProgress('SAMPLES 9/8'), { done: 8, total: 8 });
});

test('isLoadFailure only for non-LOADING messages', () => {
  assert.equal(isLoadFailure(''), false);
  assert.equal(isLoadFailure('LOADING Demo Song'), false);
  assert.equal(isLoadFailure('LOAD FAILED'), true);
  assert.equal(isLoadFailure('EMPTY'), true);
});

test('realProgress grows through the load', () => {
  const base = { lock: 'checking', listBusy: false, loadMsg: '', loaded: false, samples: null };
  const a = realProgress(base);
  const b = realProgress({ ...base, lock: 'open', listBusy: true });
  const c = realProgress({ ...base, lock: 'open', loadMsg: 'LOADING Demo' });
  const d = realProgress({ ...base, lock: 'open', loaded: true, samples: { done: 0, total: 4 } });
  const e = realProgress({ ...base, lock: 'open', loaded: true, samples: { done: 4, total: 4 } });
  assert.ok(a < b && b < c && c < d && d < e);
  assert.equal(e, 1);
  assert.equal(realProgress({ ...base, lock: 'locked' }), null);
  assert.equal(realProgress({ ...base, lock: 'open', loaded: true, samples: null }), 1);
});

test('bootDecision', () => {
  const base = { lock: 'open', listBusy: false, loadMsg: '', loaded: false, samples: null, elapsedMs: 0, quietMs: 0 };
  assert.equal(bootDecision({ ...base, lock: 'checking' }), 'wait');
  assert.equal(bootDecision({ ...base, listBusy: true, elapsedMs: 5000 }), 'wait');
  assert.equal(bootDecision({ ...base, loadMsg: 'LOADING Demo', elapsedMs: 5000 }), 'wait');
  assert.equal(bootDecision({ ...base, loadMsg: 'LOAD FAILED' }), 'abort');
  assert.equal(bootDecision({ ...base, lock: 'locked' }), 'abort');
  assert.equal(bootDecision({ ...base, lock: 'off' }), 'abort');
  assert.equal(bootDecision({ ...base, elapsedMs: 20000, quietMs: IDLE_GRACE_MS - 1 }), 'wait');
  assert.equal(bootDecision({ ...base, quietMs: IDLE_GRACE_MS }), 'abort');
  assert.equal(bootDecision({ ...base, loaded: true, samples: { done: 2, total: 4 } }), 'wait');
  assert.equal(bootDecision({ ...base, loaded: true, samples: { done: 4, total: 4 } }), 'ready');
  assert.equal(bootDecision({ ...base, loaded: true, samples: { done: 1, total: 4 }, elapsedMs: SAMPLE_CAP_MS }), 'ready');
  assert.equal(bootDecision({ ...base, loaded: true }), 'ready');
  assert.equal(bootDecision({ ...base, lock: 'checking', elapsedMs: MAX_MS }), 'abort');
});

test('failure wins over a parsed project', () => {
  assert.equal(bootDecision({ lock: 'open', listBusy: false, loadMsg: 'LOAD FAILED', loaded: true, samples: null, elapsedMs: 100 }), 'abort');
});

test('barValue: monotonic, paced, timed fallback, finished', () => {
  let prev = 0;
  for (const t of [0, 200, 600, 1200, 2000, 2600, 4000]) {
    const v = barValue({ real: 1, elapsedMs: t, prev });
    assert.ok(v >= prev && v < 1);
    prev = v;
  }
  assert.ok(barValue({ real: 0.2, elapsedMs: 5000, prev: 0 }) < 0.2 + 1e-9);
  assert.equal(barValue({ real: 0.1, elapsedMs: 100, prev: 0.5 }), 0.5);
  const timed = barValue({ real: null, elapsedMs: 60000, prev: 0 });
  assert.ok(timed > 0.85 && timed <= 0.9 + 1e-9);
  assert.equal(barValue({ real: 0.1, elapsedMs: 0, prev: 0, finished: true }), 1);
});

test('canShowReady needs the decision and the minimum time', () => {
  assert.equal(canShowReady('ready', MIN_MS - 1), false);
  assert.equal(canShowReady('ready', MIN_MS), true);
  assert.equal(canShowReady('wait', MIN_MS * 3), false);
});

test('cascadeDelays: bottom-left first, top-right last', () => {
  const rects = [
    { x: 100, y: 0, w: 10, h: 10 }, // top right
    { x: 0, y: 100, w: 10, h: 10 }, // bottom left
    { x: 50, y: 50, w: 10, h: 10 }, // middle
  ];
  const d = cascadeDelays(rects, 1000);
  assert.equal(d[1], 0);
  assert.equal(d[0], 1000);
  assert.ok(d[2] > 0 && d[2] < 1000);
  assert.deepEqual(cascadeDelays([]), []);
  assert.deepEqual(cascadeDelays([{ x: 5, y: 5, w: 1, h: 1 }]), [0]);
  assert.ok(Math.max(...cascadeDelays(rects)) <= SWEEP_MS);
});

test('buildDateLabel', () => {
  assert.equal(buildDateLabel(new Date(2026, 11, 25)), 'Dec 25 2026');
  assert.equal(buildDateLabel(new Date(2027, 0, 3)), 'Jan 3 2027');
});

test('cascade flashes buttons, keys and pads only; dials settle but never flash', () => {
  assert.ok(!/knob|encoder|slider/.test(CASCADE_TARGETS));
  assert.match(DIAL_TARGETS, /sp16-knob/);
  assert.match(DIAL_TARGETS, /sp16-encoder/);
  assert.match(BOOT_CSS, /sp16-knob/); // still dimmed with the unit and settled at READY
});

test('boot screen keeps the logo only (no head, no scan line)', () => {
  assert.ok(!/boot-head|boot-scan/.test(BOOT_CSS));
  assert.match(BOOT_CSS, /#sp16-boot-edittrax-logo\{[^}]*width:224px;height:200px/);
  assert.match(BOOT_CSS, /data-layout="phone"\] #sp16-boot-edittrax-logo\{width:135px;height:120px/);
});

test('load panel css: 24-frame sprite at 60 ms a frame, hidden during boot, no taps', () => {
  assert.match(LOAD_PANEL_CSS, /steps\(24\)/);
  assert.match(LOAD_PANEL_CSS, /1\.44s/);
  assert.match(LOAD_PANEL_CSS, /mix-blend-mode:screen/);
  assert.match(LOAD_PANEL_CSS, /#sp16-preview-shell\[data-boot\] #sp16-load-panel,#sp16-preview-lcd:has\(#sp16-boot-overlay\) #sp16-load-panel\{display:none\}/);
  assert.match(LOAD_PANEL_CSS, /pointer-events:none/);
});
