import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { makeEdition } from '../sp16-edition.js';
import { prepareItems } from '../sp16-vox-ui.js';
import { saveSummary } from '../sp16-vox-save.js';

const editionUrl = new URL('../sp16-edition.js', import.meta.url).href;

// A fresh process per env: the module reads the env once at load.
function loadUnder(env) {
  const code = `import(${JSON.stringify(editionUrl)}).then((m) => console.log(JSON.stringify({ edition: m.edition, vocalTagLabel: m.vocalTagLabel, showVocalFolderTag: m.showVocalFolderTag, libraryWord: m.libraryWord, scnExport: m.scnExport })))`;
  const clean = { ...process.env };
  delete clean.NEXT_PUBLIC_SP16_SCN_EXPORT;
  return JSON.parse(execFileSync(process.execPath, ['-e', code], { env: { ...clean, ...env }, encoding: 'utf8' }));
}

test('edition: VOX, LIBRARY, no folder tag, scn export off unless flagged', () => {
  const expected = { edition: 'public', vocalTagLabel: 'VOX', showVocalFolderTag: false, libraryWord: 'LIBRARY', scnExport: false };
  assert.deepEqual(loadUnder({}), expected);
  assert.equal(loadUnder({ NEXT_PUBLIC_SP16_SCN_EXPORT: '1' }).scnExport, true);
  assert.equal(loadUnder({ NEXT_PUBLIC_SP16_SCN_EXPORT: 'true' }).scnExport, false);
});

test('makeEdition is frozen and public', () => {
  assert.equal(makeEdition().edition, 'public');
  assert.ok(Object.isFrozen(makeEdition()));
});

test('labels use the LIBRARY word; the folder tag never shows', () => {
  assert.equal(saveSummary([{ status: 'saved' }]).text, 'SAVED 1 TO LIBRARY SP16/VOX');
  const index = { dirs: ['x'], projects: [], items: [{ id: 'a', n: 'a.wav', d: 0, aj: 1, c: 'vocal' }] };
  const [row] = prepareItems(index);
  assert.equal(row.aj, 0);
  assert.ok(!row.tags.includes(makeEdition().vocalTagLabel));
});

// Every server client in a fresh process: each answers "off" without one request.
function clientCalls() {
  const u = (rel) => JSON.stringify(new URL(rel, import.meta.url).href);
  const code = `
    const calls = [];
    globalThis.fetch = async (url) => { calls.push(String(url)); return new Response('{}', { status: 404 }); };
    const fetchImpl = globalThis.fetch;
    await import(${u('./fixtures/resolve-extensionless.mjs')});
    const v = await import(${u('../sp16-virtual-client.js')});
    const f = await import(${u('../sp16-favorites-client.js')});
    const s = await import(${u('../sp16-samples-client.js')});
    const x = await import(${u('../sp16-vox-save.js')});
    const lib = await import(${u('../sp16-library-client.js')});
    const out = {};
    out.send = (await v.sendToVirtualSp16(new Uint8Array(1), 'zz', { fetchImpl })).status;
    out.tempo = (await v.saveTempoEditToVirtual({ rootId: 'r', path: 'p', edits: {} }, { fetchImpl })).status;
    out.pattern = (await v.savePatternEditsToVirtual({ rootId: 'r', path: 'p', ops: [] }, { fetchImpl })).status;
    out.backup = (await v.backupUsbSave(new Uint8Array(1), { stick: 'zz', name: 'zz.prj' }, { fetchImpl })).status;
    out.favs = (await f.fetchFavorites({ key: '', fetchImpl })).status;
    out.favOp = (await f.favoritesOp('star', {}, 0, { key: '', fetchImpl })).status;
    out.exportFolder = (await f.saveFolderToSp16('zz', { key: '', fetchImpl })).status;
    out.index = (await s.fetchSampleIndex('all', '')).error;
    out.audio = await s.fetchSampleAudio('zz', { key: '' }).then(() => 'ok', (e) => e.message);
    out.vox = await x.makeVoxSaveDeps({ key: '' }).post({ name: 'zz', project: 'zz', parts: [] }).then(() => 'ok', (e) => e.message);
    out.probe = await lib.probeLibrary?.();
    console.log(JSON.stringify({ calls, out }));`;
  const raw = execFileSync(process.execPath, ['--input-type=module', '-e', code], { env: process.env, encoding: 'utf8' });
  return JSON.parse(raw.trim().split('\n').pop());
}

test('virtual, favorites, export, samples, vox and library clients make no request', () => {
  const r = clientCalls();
  assert.deepEqual(r.calls, []);
  for (const k of ['send', 'tempo', 'pattern', 'backup', 'favs', 'favOp', 'exportFolder']) assert.equal(r.out[k], 404, k);
  assert.equal(r.out.index, 'off');
  assert.match(r.out.audio, /404/);
  assert.equal(r.out.vox, 'SAVE OFF');
  assert.equal(r.out.probe, 'off');
});
