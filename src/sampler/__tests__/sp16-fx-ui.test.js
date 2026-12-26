// SP-16 FX page sources: stable kebab-case ids (sp16-fx-*), unique, no title tooltips, no middle dot, no emoji; Sp16Preview only wires; the readout text.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { readoutText, fxSpec, paramList, valueText, enumText, typeLabel, approxText, sceneHasFx } from '../sp16-fx.js';

const read = (f) => fs.readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
const idsOf = (src) => [...src.matchAll(/\bid=(?:"([^"]+)"|\{`([^`]+)`\})/g)].map((m) => m[1] || m[2]);

test('FX strip: every control has a stable sp16-fx-* id, unique, none anonymous', () => {
  const src = read('Sp16FxRow.jsx');
  const ids = idsOf(src);
  for (const id of ids) assert.match(id, /^sp16-[a-z0-9]+(-[a-z0-9]+)*$/, id);
  for (const tag of src.match(/<(button|span|div)\b[^>]*>/g) || []) assert.match(tag, /\bid=|\{\.\.\.|\bkey=/, `element without id ${tag.slice(0, 60)}`);
  assert.equal(new Set(ids).size, ids.length, 'duplicate id');
  for (const must of ['sp16-fx-row-upper', 'sp16-fx-row-lower', 'sp16-fx-mix-row-upper', 'sp16-fx-mix-row-lower', 'sp16-fx-track-value', 'sp16-fx-slot-value', 'sp16-fx-type-value', 'sp16-fx-type-minus', 'sp16-fx-type-plus', 'sp16-fx-bypass', 'sp16-fx-param-name',
    'sp16-fx-value-text', 'sp16-fx-value-minus', 'sp16-fx-value-plus', 'sp16-fx-send-value', 'sp16-fx-out-value', 'sp16-fx-bus-value', 'sp16-fx-assign-mode', 'sp16-fx-view-mix', 'sp16-fx-view-slots']) assert.ok(ids.includes(must), must);
  assert.match(src, /<EmberPageKey /); assert.match(src, /<EmberDoneKey /); // sp16-ember-page-key / sp16-ember-done come from Sp16EmberNav
  assert.ok(ids.filter((i) => i.startsWith('sp16-fx-')).length >= 25);
});

test('FX sources: no title tooltips, no middle-dot separators, no emoji', () => {
  for (const f of ['Sp16FxRow.jsx', 'useSp16FxPage.js', 'sp16-fx.js', 'sp16-fx-edit.js', 'sp16-fx-play.js']) {
    const src = read(f);
    assert.doesNotMatch(src, /\btitle=/, `${f} has a title attribute`);
    assert.doesNotMatch(src, /·/, `${f} has a middle dot`);
    assert.doesNotMatch(src, /\p{Extended_Pictographic}/u, `${f} has an emoji`);
  }
});

test('Sp16Preview wires the FX page: the strip replaces the soft keys, the MIXER icon opens it, the PAGE key cycles to it', () => {
  const src = ['Sp16Preview.jsx', 'Sp16LcdClassic.jsx', 'Sp16LcdBody.jsx', 'Sp16ProjectListScreen.jsx', 'Sp16FavoritesScreen.jsx', 'Sp16FoldersScreen.jsx', 'Sp16ArrangerScreen.jsx', 'Sp16HomeGrid.jsx', 'useSp16EmberStrips.js'].map((f) => fs.readFileSync(new URL(`../${f}`, import.meta.url), 'utf8')).join('\n'); // the classic glass moved out of Sp16Preview.jsx
  assert.match(src, /<Sp16FxRow\b/); assert.match(src, /emberPage === 'fx'/); assert.match(src, /useSp16FxPage\(/);
  assert.match(src, /EMBER_PAGES = \['bank', 'follow', 'timing', 'fx'\]/);
  assert.match(src, /k === 'mixer' \? toggleFxPage/);
});

test('readout: type, parameter, spec range, approximation note, EMBER-only note', () => {
  const spec = fxSpec('FxType_Phaser');
  const slot = { type: 'FxType_Phaser', known: true, bypass: false, sync: false, values: [250, 100, 0, 256, 0, 0], child: false };
  const p = paramList(spec)[0];
  assert.equal(readoutText({ track: 2, slotKey: 0, slot, param: p, kind: 'insert' }), 'TRK 03 FX1 PHASER RATE 2.50HZ (1 TO 1000) APPROX');
  assert.match(readoutText({ track: 0, slotKey: 'send', slot: { type: 'Delay', known: true, values: [500, 70, 100, 0, 0, 50], bypass: true }, param: null, kind: 'bus' }), /^SEND BUS DELAY BYPASSED APPROX$/);
  assert.match(readoutText({ track: 0, slotKey: 2, slot: { type: 'TapeEcho', known: true, values: [], bypass: false }, param: null, kind: 'insert' }), /EMBER ONLY/);
  assert.equal(readoutText({ track: 0, slotKey: 1, slot: { type: 'Off' }, param: null, kind: 'insert' }), 'TRK 01 FX2 OFF');
  assert.match(readoutText({ track: 0, slotKey: 0, slot: { type: 'Mystery', known: false, values: [] }, param: null, kind: 'insert' }), /\(UNKNOWN\) APPROX OFF/);
  assert.equal(approxText('FxType_MultiModeFilter'), 'APPROX'); assert.equal(approxText('FxType_Ducker'), 'APPROX'); assert.equal(approxText('Mystery'), 'APPROX OFF'); assert.equal(approxText('Off'), '');
  assert.equal(enumText('FilterTypeLowPass24'), 'LOWPASS24'); assert.equal(enumText('SourceTrack3'), 'TRK3'); assert.equal(enumText('CompressorKneeSoft'), 'SOFT'); assert.equal(enumText('FilterOrder2'), 'ORD2');
  assert.equal(valueText({ min: 0, max: 1000, hz: true }, 1000), '20000HZ'); assert.equal(typeLabel('FxType_2BandEQ'), '2BAND EQ'); assert.equal(typeLabel('Off'), 'OFF');
  assert.equal(sceneHasFx(undefined), false);
});

// A rough phone budget (390 px unit, strips run from 6 px to 6 px = 378 px): 10 px caps ~6.7 px a character, 8 px key padding, 20 px minimum for the - / + keys, 4 px gaps.
test('phone budget: the longest labels of the type table still fit every FX strip in 378 px', async () => {
  const { INSERT_TYPES, BUS_TYPES, enumText: en, valueText: vt } = await import('../sp16-fx.js');
  const all = [...INSERT_TYPES, ...BUS_TYPES];
  const w = (text) => Math.ceil(String(text).length * 6.7 + 8);
  const step = 20;
  const longest = (list) => Math.max(...list.map((s) => String(s).length));
  const typeLen = longest(all.map((t) => t.label));
  const paramLen = longest(all.flatMap((t) => paramList(t).map((p) => (p.kind === 'pos' ? p.name : p.label))));
  const valueLen = longest(all.flatMap((t) => paramList(t).flatMap((p) => (p.kind === 'pos' ? [vt(p, p.min), vt(p, p.max)] : p.kind === 'enum' ? p.values.map(en) : ['OFF']))));
  const bar = (widths) => widths.reduce((a, b) => a + b, 0) + (widths.length - 1) * 4;
  const upper = bar([step, w('TRK 16'), step, step, w('MSTR'), step, step, w('x'.repeat(typeLen)), step, w('BYP')]);
  const lower = bar([w('FX'), step, w('x'.repeat(paramLen)), step, step, w('x'.repeat(valueLen)), step, w('MIX'), w('DONE')]);
  const mixUpper = bar([step, w('TRK 16'), step, step, w('SND 127'), step, step, w('OUT 3-4'), step]);
  const mixLower = bar([w('FX'), step, w('BUS MASTER'), step, w('M+6'), w('SLOTS'), w('DONE')]);
  for (const [name, width] of Object.entries({ upper, lower, mixUpper, mixLower })) assert.ok(width <= 378, `${name} strip needs ~${width}px`);
});
