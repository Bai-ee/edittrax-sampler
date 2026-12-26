import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const EMBER = new URL('../ember/', import.meta.url).pathname;
function walk(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]));
}

test('PAIR modules carry the licence header and import nothing from node:', () => {
  const vendored = walk(EMBER).filter((f) => f.endsWith('.mjs'));
  assert.ok(vendored.length >= 7);
  for (const file of vendored) {
    const text = fs.readFileSync(file, 'utf8');
    assert.match(text.split('\n')[0], /^\/\/ From pair \(commit [0-9a-f]{7,}\)\. Copyright \(C\) 2026 Bai-ee\. SPDX-License-Identifier: AGPL-3\.0-only$/, file);
    assert.doesNotMatch(text, /from\s+['"]node:|require\(['"]node:/, file);
  }
});

test('the browser-side compression module does not touch node:', () => {
  assert.doesNotMatch(fs.readFileSync(path.join(EMBER, 'compression.js'), 'utf8'), /node:/);
});
