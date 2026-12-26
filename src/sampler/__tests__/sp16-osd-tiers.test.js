// SP-16 on-screen messages (OSD): three named durations (short / normal / long); no call passes a raw millisecond number.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import * as consts from '../sp16-lcd-consts.js';

const dir = path.resolve(import.meta.dirname, '..');
const sources = [];
(function walk(d) {
  for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    if (e.name === '__tests__' || e.name.startsWith('arranger')) continue;
    const f = path.join(d, e.name);
    if (e.isDirectory()) walk(f); else if (/\.(js|jsx)$/.test(e.name)) sources.push(f);
  }
}(dir));

test('three named tiers, short < normal < long, and the default is the short tier', () => {
  const { OSD_SHORT_MS, OSD_NORMAL_MS, OSD_LONG_MS, OSD_DEFAULT_MS } = consts;
  assert.ok(OSD_SHORT_MS > 0 && OSD_SHORT_MS < OSD_NORMAL_MS && OSD_NORMAL_MS < OSD_LONG_MS);
  assert.equal(OSD_DEFAULT_MS, OSD_SHORT_MS);
  assert.ok(OSD_LONG_MS >= 6000, 'the longest current error time (6000) is never shortened');
});

test('no osd() call passes a raw millisecond number', () => {
  const raw = /\bosd\??\.?\((?:[^;]*?)[,?:]\s*\d{3,5}\)/;
  const bad = sources.filter((f) => raw.test(fs.readFileSync(f, 'utf8'))).map((f) => path.relative(dir, f));
  assert.deepEqual(bad, []);
});

test('the USB select hint is an error-class message: long tier (it was 4000, so it must not get shorter)', () => {
  const src = fs.readFileSync(path.join(dir, 'useSp16UsbKeys.js'), 'utf8');
  assert.match(src, /osd\(USB_SELECT_TEXT, OSD_LONG_MS\)/);
});
