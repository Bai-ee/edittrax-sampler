import test from 'node:test';
import fs from 'node:fs';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { barBeatStep, barBeatStepShort } from '../sp16-preview-ui.js';
import {
  UNIT_W, UNIT_H, LAYOUT, phoneLayout, PHONE_TRANSPORT_H, PHONE_LCD, PHONE_NAV_KEYS, PHONE_MODE_KEYS, phoneHomeBlocks, padBadgeCompact, PAD_BADGE_COMPACT_W, layoutKeyFor,
  padBox, keyRowBox, stepKeyBox, stepNoBox, barKeyBox, barNoBox, barLedBox, encoderBox,
} from '../sp16-preview-ui.js';

const range = (n) => Array.from({ length: n }, (_, i) => i);
const overlap = (a, b) => a.x < b.x + b.w - 0.01 && b.x < a.x + a.w - 0.01 && a.y < b.y + b.h - 0.01 && b.y < a.y + a.h - 0.01;
const unitPx = (L) => (b) => ({ x: (b.x / 100) * L.W, y: (b.y / 100) * L.H, w: (b.w / 100) * L.W, h: (b.h / 100) * L.H });
// layer sizes (the whole layer is the unit: the transport lives in the drawer): 390x844 under the 68 px Studio bar, 430x932, a short SE, a very short phone
const SIZES = { iphone390: [390, 776], iphone430: [430, 864], se375: [375, 599], tiny320: [320, 500] };

// every tap target / part the phone draws inside the unit (the step keys, bar keys and transport live in the drawer, see drawer geometry)
function parts(L) {
  const px = unitPx(L);
  const t = [['lcd', px(L.lcd)], ['nav-row', px(L.navRow)], ['mode-row', px(L.modeRow)]];
  range(16).forEach((i) => t.push([`pad-${i}`, px(padBox(Math.floor(i / 4), i % 4, L))]));
  t.push(['drawer-closed', { x: 8, y: L.drawer.top, w: L.W - 16, h: L.drawer.peekH }]);
  return t;
}

test('desktop layout is unchanged (hash of LAYOUT and every box the helpers produce)', () => {
  const o = {
    UNIT_W, UNIT_H, LAYOUT,
    pads: range(16).map((i) => padBox(Math.floor(i / 4), i % 4)),
    keys: range(10).map((i) => keyRowBox(i)),
    steps: range(16).map((i) => [stepKeyBox(i), stepNoBox(i)]),
    bars: range(4).map((i) => [barKeyBox(i), barNoBox(i), barLedBox(i)]),
    enc: range(6).map((i) => encoderBox(i)),
  };
  assert.equal(crypto.createHash('sha256').update(JSON.stringify(o)).digest('hex'), 'a5af8a2d51ded6e69007c58e0ad3bbe861f509f66f5649347dad0306ea901006');
  assert.equal(UNIT_W, 1260);
  assert.equal(UNIT_H, 760);
});

test('layout picker: narrow portrait or under 520 wide is phone, everything else desktop', () => {
  assert.equal(layoutKeyFor(390, 844), 'phone');
  assert.equal(layoutKeyFor(375, 700), 'phone');
  assert.equal(layoutKeyFor(699, 900), 'phone');
  assert.equal(layoutKeyFor(500, 300), 'phone', 'under 520 wide even if landscape');
  assert.equal(layoutKeyFor(700, 900), 'desktop');
  assert.equal(layoutKeyFor(1440, 900), 'desktop');
  assert.equal(layoutKeyFor(664, 320), 'phone', 'a landscape phone (short, under 900 wide) gets the phone unit, whose 44px targets scroll');
  assert.equal(layoutKeyFor(1100, 480), 'desktop');
  assert.equal(layoutKeyFor(900, 500), 'desktop');
});


test('phone: every box sits inside the unit, at every phone size', () => {
  for (const [name, [w, h]] of Object.entries(SIZES)) {
    const L = phoneLayout(w, h);
    for (const [n, b] of parts(L)) assert.ok(b.x >= -0.01 && b.y >= -0.01 && b.x + b.w <= L.W + 0.01 && b.y + b.h <= L.H + 0.01, `${name} ${n} inside the unit`);
  }
});

test('phone: no tap target overlaps another (nav row, LCD, mode row, pads, closed drawer)', () => {
  for (const [name, [w, h]] of Object.entries(SIZES)) {
    const t = parts(phoneLayout(w, h));
    for (let i = 0; i < t.length; i++) for (let j = i + 1; j < t.length; j++) assert.ok(!overlap(t[i][1], t[j][1]), `${name}: ${t[i][0]} overlaps ${t[j][0]}`);
  }
});

test('phone: block order is nav row, LCD, mode row, pads, drawer; both key rows are 44 tall and 12 px from the side edges', () => {
  const L = phoneLayout(390, 776);
  const px = unitPx(L);
  const nav = px(L.navRow); const lcd = px(L.lcd); const mode = px(L.modeRow); const pad0 = px(padBox(0, 0, L)); const pad15 = px(padBox(3, 3, L));
  assert.ok(nav.y + nav.h <= lcd.y && lcd.y + lcd.h <= mode.y && mode.y + mode.h <= pad0.y && pad15.y + pad15.h <= L.drawer.top);
  assert.equal(Math.round(nav.h), 44);
  assert.equal(Math.round(mode.h), 44);
  for (const b of [nav, lcd, mode]) { assert.equal(Math.round(b.x), 12); assert.equal(Math.round(b.w), 390 - 24); }
  assert.equal(Math.round(lcd.y - (nav.y + nav.h)), 8);
  assert.equal(Math.round(mode.y - (lcd.y + lcd.h)), 8);
  assert.deepEqual(PHONE_NAV_KEYS, [8, 9, 'back', 'home'], 'SCENE PATTERN BACK HOME');
  assert.deepEqual(PHONE_MODE_KEYS, [0, 1, 2, 3], 'TRACK MUTE SLICE SCALE');
  assert.equal(PHONE_TRANSPORT_H >= 48, true);
  assert.equal(L.encoders, undefined, 'no encoders on phone');
  assert.equal(L.keyRow, undefined, 'no boxed key row on phone');
});

test('phone: gaps follow the spacing grid (pads 8)', () => {
  const L = phoneLayout(390, 776);
  const px = unitPx(L);
  const p00 = px(padBox(0, 0, L)); const p01 = px(padBox(0, 1, L)); const p10 = px(padBox(1, 0, L));
  assert.ok(Math.abs(p01.x - (p00.x + p00.w) - 8) < 0.05 && Math.abs(p10.y - (p00.y + p00.h) - 8) < 0.05);
});

test('phone drawer: peek is handle zone + bar row + transport, docked to the bottom; pulled up it reaches the pads top edge and the step grid fits the pads footprint', () => {
  for (const [name, [w, h]] of Object.entries(SIZES)) {
    const L = phoneLayout(w, h);
    const d = L.drawer;
    const px = unitPx(L);
    const padsTop = px(padBox(0, 0, L)).y;
    const padsH = px(padBox(3, 0, L)).y + px(padBox(3, 0, L)).h - padsTop;
    assert.ok(Math.abs(d.top + d.peekH - L.H) < 0.01, `${name}: the closed peek ends at the bottom of the unit`);
    assert.equal(d.peekH, d.handleH + d.barH + d.gap + PHONE_TRANSPORT_H + 12);
    assert.ok(d.stepKeyH >= 44, `${name}: step keys at least 44 tall`);
    assert.equal(d.stepsH, d.stepKeyH * 4 + d.gap * 3);
    assert.equal(d.travel, d.stepsH + d.gap);
    assert.ok(d.stepsH <= padsH + 0.01 || d.stepKeyH === 44, `${name}: the step grid fits the pads footprint`);
    assert.ok(d.top - d.travel >= padsTop - 0.01 || d.stepKeyH === 44, `${name}: open, the drawer does not cover the mode row`);
    assert.ok(d.barH >= 44 && PHONE_TRANSPORT_H >= 44);
  }
});

test('phone: 390x844 (776 px layer) is one screen with no scroll, sizes meet the spec', () => {
  const L = phoneLayout(390, 776);
  const px = unitPx(L);
  assert.ok(L.H <= 776 + 0.5, `unit ${L.H} fits 776`);
  assert.ok(px(L.lcd).h >= 264 && px(L.lcd).h <= 400);
  const pad = px(padBox(0, 0, L));
  assert.ok(pad.h >= 44 && pad.w >= 80, `pad ${pad.w}x${pad.h}`);
  assert.equal(L.lcdPx.w, 390 - 24);
});

test('phone: taller phones give the extra height to the pads and LCD, shorter ones scroll (never overlap)', () => {
  const tall = phoneLayout(430, 864); const base = phoneLayout(390, 776); const se = phoneLayout(375, 599);
  assert.ok(Math.abs(tall.H - 864) < 0.5 && Math.abs(base.H - 776) < 0.5);
  assert.ok(unitPx(tall)(padBox(0, 0, tall)).h > unitPx(base)(padBox(0, 0, base)).h - 0.01);
  assert.ok(se.H > 599, 'a 599 px layer needs a short scroll (minimum LCD 264, pads 200)');
  assert.ok(phoneHomeBlocks(se.lcdPx.h).fits, 'the LCD keeps the minimum that gives HOME its minimum tiles');
});

test('phone HOME: topbar + header + tiles + bottom block sum to the LCD inner height, tiles stay at least 34 px (390x664, 390x844, 375x667)', () => {
  // layer heights = visible viewport minus the 68 px Studio bar
  const cases = { '390x664': [390, 664 - 68], '390x844': [390, 844 - 68], '375x667': [375, 667 - 68], '430x932': [430, 932 - 68] };
  for (const [name, [w, h]] of Object.entries(cases)) {
    const L = phoneLayout(w, h);
    const b = phoneHomeBlocks(L.lcdPx.h);
    assert.equal(b.topbar + b.header + b.gridH + b.bottom, b.inner, `${name}: the four blocks fill the LCD inner height exactly`);
    assert.ok(b.sum <= b.inner + 0.001, `${name}: no overlap`);
    assert.ok(b.tileH >= PHONE_LCD.minTile - 0.01, `${name}: tile ${b.tileH.toFixed(1)} px`);
    assert.ok(b.fits);
  }
});

test('phone HOME: the bottom block holds the TRACK / soft-key row (18) and the param row (36) with room to spare', () => {
  assert.ok(PHONE_LCD.bottom >= 18 + 2 + 36 + 2);
  assert.ok(PHONE_LCD.header >= 26 && PHONE_LCD.topbar >= 28);
});

test('phone pads: number plate + badge side by side never overlap at any phone width from 320 to 430, and pads stay at least 44 tall', () => {
  const NUM = 22; const GAP = 4; const ROW_PAD = 8; const BADGE = 22; const DOT = 8;
  for (let w = 320; w <= 430; w += 5) {
    const L = phoneLayout(w, 776);
    const face = L.padPx.w * 0.75;
    const need = ROW_PAD + NUM + GAP + (padBadgeCompact(L.padPx.w) ? DOT : BADGE);
    assert.ok(need <= face + 0.01, `${w}: ${need.toFixed(0)} needs ${face.toFixed(0)}`);
    assert.ok(L.padPx.h >= 44 - 0.01, `${w}: pad ${L.padPx.h.toFixed(1)} tall`);
  }
  assert.equal(padBadgeCompact(PAD_BADGE_COMPACT_W - 1), true);
  assert.equal(padBadgeCompact(PAD_BADGE_COMPACT_W), false);
  assert.equal(padBadgeCompact(phoneLayout(390, 776).padPx.w), false, 'a 390 phone shows the SL/EN text');
});

test('phone: a 620 px layer keeps every block, pads 44+, and scrolls at most 160 px', () => {
  const L = phoneLayout(390, 620);
  assert.ok(L.padPx.h >= 44);
  assert.ok(L.H - 620 <= 160, `unit ${L.H} scrolls ${L.H - 620}`);
  assert.ok(phoneHomeBlocks(L.lcdPx.h).fits);
});

test('phone STEP cell: the short position text is 5 characters at most (so PROJECT keeps its width)', () => {
  assert.equal(barBeatStepShort(0), '1.1.1');
  assert.equal(barBeatStepShort(63), '4.4.4');
  assert.equal(barBeatStepShort(18), '2.1.3');
  for (let i = 0; i < 64; i++) assert.ok(barBeatStepShort(i).length <= 5);
  assert.equal(barBeatStep(0), '001:01:01', 'desktop text unchanged');
});

test('phone HOME header: fields + icons leave PROJECT at least 9 characters at 375 wide (12 px margins + 6 px bezel padding, was 10)', () => {
  // inner LCD 375 - 24 - 14 = 337, header padding 12, gaps 4 x 5, two 30px icons; BPM 43, SCENE 37, PATTERN 46, STEP 43 (widths of their labels/values)
  const room = 375 - 24 - 14 - 12 - 20 - 60 - (43 + 37 + 46 + 43) - 10;
  assert.ok(room / 7 >= 9, `${room.toFixed(0)} px for the project name`);
});

test('PROJECT screen: FAVORITE / FAVORITED key, FAVORITES shortcut chip, HOME FAV titled with the folder (source check)', () => {
  const src = ['Sp16Preview.jsx', 'Sp16LcdClassic.jsx', 'Sp16LcdBody.jsx', 'Sp16ProjectListScreen.jsx', 'Sp16FavoritesScreen.jsx', 'Sp16FoldersScreen.jsx', 'Sp16ArrangerScreen.jsx', 'Sp16HomeGrid.jsx'].map((f) => fs.readFileSync(new URL(`../${f}`, import.meta.url), 'utf8')).join('\n');
  assert.ok(src.includes("'FAVORITED' : 'FAVORITE'"));
  assert.ok(src.includes('Add to FAVORITES (not a folder)'));
  assert.ok(src.includes('id="sp16-preview-load-favorites-shortcut"'));
  assert.ok(src.includes('Add to folder ${'));
  assert.ok(!/FAV ON/.test(src), 'no stale FAV ON label');
  assert.ok(src.includes("favReturnRef.current === 'load'"), 'BACK from FAVORITES returns to PROJECT when entered from there');
});
