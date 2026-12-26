import test from 'node:test';
import assert from 'node:assert/strict';
import {
  initialNav, navReducer, topPage, wrapIndex, focusOf, isFocused, pathText, pathTail, headerSlots,
} from '../sp16-ember-nav.js';
import {
  TRACK_MENU_TILES, HEADER_BUTTONS, PROJECT_ROWS, UTILITY_ROWS, rowsFor, focusCount, HOME_DOCK,
} from '../sp16-ember-pages.js';

const run = (actions, start = initialNav()) => actions.reduce(navReducer, start);

test('nav starts on HOME with nothing open', () => {
  const n = initialNav();
  assert.deepEqual(n.stack, ['home']);
  assert.equal(n.popup, null);
  assert.equal(topPage(n), 'home');
});

test('open pushes a page, back pops, BACK on HOME stays on HOME', () => {
  let n = run([{ type: 'open', page: 'project' }]);
  assert.deepEqual(n.stack, ['home', 'project']);
  n = navReducer(n, { type: 'back' });
  assert.deepEqual(n.stack, ['home']);
  assert.equal(navReducer(n, { type: 'back' }), n);
});

test('open ignores unknown pages, HOME and the page already on top', () => {
  const n = initialNav();
  assert.equal(navReducer(n, { type: 'open', page: 'nope' }), n);
  assert.equal(navReducer(n, { type: 'open', page: 'home' }), n);
  const m = run([{ type: 'open', page: 'utility' }]);
  assert.equal(navReducer(m, { type: 'open', page: 'utility' }), m);
});

test('home clears the stack and the pop-up', () => {
  const n = run([{ type: 'open', page: 'utility' }, { type: 'open', page: 'apps' }, { type: 'popup', name: 'x' }, { type: 'home' }]);
  assert.deepEqual(n.stack, ['home']);
  assert.equal(n.popup, null);
});

test('SHIFT+HOME opens UTILITY, again goes back to HOME', () => {
  const a = run([{ type: 'utility' }]);
  assert.deepEqual(a.stack, ['home', 'utility']);
  assert.deepEqual(navReducer(a, { type: 'utility' }).stack, ['home']);
  const deep = run([{ type: 'utility' }, { type: 'open', page: 'apps' }, { type: 'utility' }]);
  assert.deepEqual(deep.stack, ['home']);
});

test('BACK closes a pop-up first, then the page', () => {
  let n = run([{ type: 'open', page: 'utility' }, { type: 'popup', name: 'about' }]);
  n = navReducer(n, { type: 'back' });
  assert.equal(n.popup, null);
  assert.deepEqual(n.stack, ['home', 'utility']);
  n = navReducer(n, { type: 'back' });
  assert.deepEqual(n.stack, ['home']);
});

test('turn wraps both ways around the page focus stops', () => {
  assert.equal(focusCount('home'), 16);
  let n = run([{ type: 'turn', delta: -1 }]);
  assert.equal(focusOf(n), 15);
  n = navReducer(n, { type: 'turn', delta: 1 });
  assert.equal(focusOf(n), 0);
  const t = run([{ type: 'open', page: 'trackmenu' }, { type: 'turn', delta: -1 }]);
  assert.equal(focusOf(t), TRACK_MENU_TILES.length - 1);
  assert.equal(wrapIndex(-1, 0), 0);
  assert.equal(wrapIndex(7, 4), 3);
});

test('focus-then-open rule: a tap on the focused stop is the second tap', () => {
  let n = run([{ type: 'open', page: 'trackmenu' }]);
  assert.equal(isFocused(n, 3), false);
  n = navReducer(n, { type: 'focus', index: 3 });
  assert.equal(isFocused(n, 3), true);
  assert.equal(isFocused(n, 4), false);
});

test('each page remembers its own focus; opening a page starts at its first row', () => {
  let n = run([{ type: 'open', page: 'utility' }, { type: 'turn', delta: 3 }]);
  assert.equal(focusOf(n), 3);
  n = run([{ type: 'open', page: 'apps' }], n);
  assert.equal(focusOf(n), 0);
  n = navReducer(n, { type: 'back' });
  assert.equal(focusOf(n), 3);
});

test('path text follows the stack and the open view', () => {
  assert.equal(pathText(initialNav()), 'HOME');
  assert.equal(pathText(run([{ type: 'open', page: 'project' }])), 'HOME > PROJECT');
  assert.equal(pathText(run([{ type: 'open', page: 'project' }]), 'load'), 'HOME > PROJECT > OPEN');
  assert.equal(pathText(run([{ type: 'utility' }, { type: 'open', page: 'tools' }]), 'folders'), 'HOME > UTILITY > TOOLS > FOLDERS');
  assert.equal(pathText(run([{ type: 'open', page: 'trackmenu' }])), 'HOME > TRACK MENU');
  assert.equal(pathText(initialNav(), 'arranger'), 'HOME > ARRANGER');
  assert.equal(pathTail('HOME > UTILITY > TOOLS > FOLDERS', 2), 'TOOLS > FOLDERS');
  assert.equal(pathTail('HOME', 2), 'HOME');
});

test('header slots: PROJECT button only on top-level HOME, back arrow below, TRACK TYPE and BYPASS on the TRACK MENU', () => {
  assert.deepEqual(headerSlots(initialNav()), { slot1: 'project', slot5: 'pages' });
  assert.equal(headerSlots(run([{ type: 'open', page: 'project' }])).slot1, 'back');
  assert.equal(headerSlots(initialNav(), 'arranger').slot1, 'back');
  assert.equal(headerSlots(run([{ type: 'open', page: 'trackmenu' }])).slot5, 'track-menu');
  assert.equal(headerSlots(run([{ type: 'popup', name: 'x' }])).slot1, 'back');
});

test('page tables: header order, TRACK MENU order, list rows', () => {
  assert.deepEqual(HEADER_BUTTONS.map((b) => b.id), ['track-setting', 'mixer', 'arranger', 'utility']);
  assert.deepEqual(HEADER_BUTTONS.filter((b) => b.live).map((b) => b.id), ['track-setting', 'mixer', 'arranger', 'utility']);
  assert.deepEqual(TRACK_MENU_TILES.map((t) => t.id), ['browse', 'sampling-edit', 'playback', 'amp-envelope', 'fx1', 'fx2', 'fx3', 'sequence', 'mixer', 'lfo', 'mod']);
  assert.deepEqual(TRACK_MENU_TILES.filter((t) => t.live).map((t) => t.id), ['browse', 'sampling-edit', 'playback', 'amp-envelope', 'fx1', 'fx2', 'fx3', 'sequence', 'mixer', 'lfo']);
  assert.deepEqual(PROJECT_ROWS.map((r) => r.id), ['create-new', 'open', 'save', 'save-as', 'delete', 'save-as-package', 'render-audio']);
  assert.equal(UTILITY_ROWS.filter((r) => r.kind === 'go').length, 3);
  assert.equal(rowsFor('home'), null);
  assert.equal(rowsFor('apps').length, focusCount('apps'));
  assert.deepEqual(HOME_DOCK.map((d) => d.id), ['volume', 'pan', 'pitch', 'time-stretch', 'loop', 'trigger-mode']);
});

test('every row and tile id is unique inside its table', () => {
  for (const rows of [PROJECT_ROWS, UTILITY_ROWS, TRACK_MENU_TILES]) assert.equal(new Set(rows.map((r) => r.id)).size, rows.length);
});
