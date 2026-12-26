// SP-16 bank, follow and timing strip sources: stable kebab-case ids (unique across the strips), no title tooltips, no "·" separators, no emoji; Sp16Preview only wires.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const read = (f) => fs.readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
const FILES = ['Sp16EmberNav.jsx', 'Sp16BankRow.jsx', 'Sp16FollowRow.jsx', 'Sp16TimingRow.jsx'];
const idsOf = (src) => [...src.matchAll(/\bid=(?:"([^"]+)"|\{`([^`]+)`\})/g)].map((m) => m[1] || m[2]);

test('bank, follow and timing strips: every control has a stable kebab-case id, ids are unique across the strips, none is anonymous', () => {
  const all = [];
  for (const f of FILES) {
    const src = read(f);
    const ids = idsOf(src);
    assert.ok(ids.length > 0, f);
    for (const id of ids) assert.match(id.replace(/\$\{[^}]+\}/g, 'x'), /^sp16-[a-z0-9]+(-[a-z0-9]+)*$/, `${f}: ${id}`);
    for (const tag of src.match(/<(button|span|div)\b[^>]*>/g) || []) assert.match(tag, /\bid=|\{\.\.\.|\bkey=/, `${f}: element without id ${tag.slice(0, 60)}`);
    all.push(...ids.filter((i) => !i.includes('${')));
  }
  assert.equal(new Set(all).size, all.length, 'duplicate id');
  assert.match(read('Sp16BankRow.jsx'), /id=\{`sp16-bank-key-\$\{letter\.toLowerCase\(\)\}`\}/); // sp16-bank-key-a .. sp16-bank-key-d
  for (const must of ['sp16-bank-new-copy', 'sp16-bank-new-empty', 'sp16-follow-scope', 'sp16-follow-act-value', 'sp16-follow-count-value', 'sp16-follow-chance-value', 'sp16-follow-target-value',
    'sp16-timing-length-value', 'sp16-timing-start-value', 'sp16-timing-rate-value', 'sp16-timing-reset-value', 'sp16-ember-page-key', 'sp16-ember-done']) assert.ok(all.includes(must), must);
});

test('bank, follow and timing sources: no title tooltips, no middle-dot separators, no emoji', () => {
  for (const f of [...FILES, 'sp16-bank-follow-timing-view.js', 'sp16-scene-edit.js']) {
    const src = read(f);
    assert.doesNotMatch(src, /\btitle=/, `${f} has a title attribute`);
    assert.doesNotMatch(src, /·/, `${f} has a middle dot`);
    assert.doesNotMatch(src, /\p{Extended_Pictographic}/u, `${f} has an emoji`);
  }
});

test('Sp16Preview wires the bank, follow and timing strips and the header entries; the strips never overlap the REC edit rows (they replace the soft keys)', () => {
  const src = ['Sp16Preview.jsx', 'Sp16LcdClassic.jsx', 'Sp16LcdBody.jsx', 'Sp16ProjectListScreen.jsx', 'Sp16FavoritesScreen.jsx', 'Sp16FoldersScreen.jsx', 'Sp16ArrangerScreen.jsx', 'Sp16HomeGrid.jsx'].map((f) => fs.readFileSync(new URL(`../${f}`, import.meta.url), 'utf8')).join('\n');
  for (const c of ['Sp16BankRow', 'Sp16FollowRow']) assert.match(src, new RegExp(`<${c}\\b`));
  assert.match(src, /id="sp16-preview-lcd-scene" type="button"/); assert.match(src, /id="sp16-preview-lcd-pattern" type="button"/);
  assert.match(src, /emberPage === 'bank'/); assert.match(src, /!patEdit\.armed && !emberPage/);
  assert.match(src, /sp16-preview-arranger-bank-note/);
  assert.doesNotMatch(src.slice(src.indexOf('sp16-preview-arranger-bank-note') - 200, src.indexOf('sp16-preview-arranger-bank-note') + 200), /title=/);
});

test('a follow move syncs the selection so the NEXT badge cannot fire falsely', () => {
  const src = ['Sp16Preview.jsx', 'useSp16Transport.js'].map(read).join('\n');
  assert.match(src, /if \(t\.followed\) \{ setSelScene\(t\.sceneSlot\); setSelPattern\(t\.patternIndex\); \}/);
  assert.match(src, /const queuedChange = live && !arr && \(selScene !== dispScene \|\| selPattern !== dispPattern\)/);
});
