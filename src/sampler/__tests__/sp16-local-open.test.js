// SP-16 OPEN FILE / OPEN FOLDER: file-kind routing, folder sample resolution (directory handle and <input webkitdirectory> FileList),
// the project a picked folder opens, and the in-memory local load. Synthetic projects and fake names only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { renderHook } from './fixtures/hook-runner.js';
import './fixtures/resolve-extensionless.mjs';
import { fakes, withProps } from './fixtures/loader-fakes.js';
import { buildProject } from './fixtures/ember-project-builder.js';

const {
  LOCAL_FILE_ACCEPT, LOCAL_ROOT_ID, buildLocalSave, fileListDirectory, folderCard, folderProject, folderSampleReader, libraryRefsOf, localFileKind,
  localSaveErrorText, localSaveName, localSavedText, readerStick,
} = await import('../sp16-local-open.js');
const { buildUsbSave, UsbSaveError } = await import('../sp16-usb-save.js');
const { favRefFor } = await import('../sp16-ui-fav.js');
const { useSp16AutoTools } = await import('../useSp16AutoTools.js');
const { default: useSp16LocalOpen, LOCAL_MISSING_TEXT } = await import('../useSp16LocalOpen.js');
const { useSp16Loader } = await import('../useSp16Loader.js');
const { readSp16File } = await import('../sp16-project-reader.js');
const { buildScnZip } = await import('../sp16-scn-writer.js');

const KICK = '$Int0/%Smp/Zz Fake Kit/zz-kick.wav';
const HAT = '$Ext0/%Smp/Zz Fake Kit/zz-hat.wav';
const bytesOf = (...xs) => new Uint8Array(xs);
/** A File-like object as an <input webkitdirectory> hands it over. */
const fakeFile = (rel, bytes, lastModified = 1) => ({
  name: rel.split('/').pop(), webkitRelativePath: rel, size: bytes.length, lastModified,
  arrayBuffer: async () => bytes.slice().buffer,
});
const looseFile = (name, bytes) => ({ ...fakeFile(name, bytes), webkitRelativePath: '' });
const flush = () => new Promise((r) => setTimeout(r, 0));

const prjWithLibRefs = () => buildProject({
  scenes: [{ slot: 0, name: 'ZZ LOCAL', pads: [{ url: KICK }, { url: HAT }], patterns: [{ index: 0, length: 16, steps: [{ track: 0, step: 0 }] }] }],
});
const pkgOnly = async () => buildScnZip([
  { name: 'zz pack.prj', data: await buildProject({ scenes: [{ slot: 0, name: 'ZZ PKG', pads: [{ url: '$Int0/%Tmp/zz-tone.wav' }], patterns: [{ index: 0, length: 16, steps: [{ track: 0, step: 0 }] }] }] }) },
  { name: 'zz-tone.wav', data: bytesOf(1, 2, 3, 4) },
]);

test('localFileKind routes the kinds the reader opens, and nothing else', () => {
  assert.equal(localFileKind('Zz Song.tpkg'), 'tpkg');
  assert.equal(localFileKind('zz.PRJ'), 'prj');
  assert.equal(localFileKind('dir/zz scene.scn'), 'scn');
  for (const n of ['zz.wav', 'zz.prj.sp16x', 'zz', '', null, 'zz.tpkg.zip']) assert.equal(localFileKind(n), null, String(n));
  assert.deepEqual(LOCAL_FILE_ACCEPT.split(','), ['.tpkg', '.prj', '.scn']);
});

test('libraryRefsOf lists only the refs the package does not carry', async () => {
  const pkgParsed = await readSp16File(await pkgOnly(), 'zz pack.tpkg');
  assert.deepEqual(libraryRefsOf(pkgParsed), []);
  const prjParsed = await readSp16File(await prjWithLibRefs(), 'zz local.prj');
  assert.deepEqual(libraryRefsOf(prjParsed).sort(), [HAT, KICK].sort());
});

const readerFor = async (root) => folderSampleReader(root, await folderCard(root));

test('fileListDirectory + folderSampleReader: the stick, the card folder and the Samples folder all resolve a ref', async () => {
  const kick = bytesOf(9, 9);
  for (const prefix of ['Zz Stick/PIONEER DJ SAMPLER/Samples', 'PIONEER DJ SAMPLER/Samples', 'Samples']) {
    const root = fileListDirectory([fakeFile(`${prefix}/Zz Fake Kit/zz-kick.wav`, kick), fakeFile(`${prefix}/zz-other.txt`, bytesOf(1))]);
    const r = await readerFor(root);
    assert.deepEqual(await r.readSample(KICK), kick, prefix);
    assert.equal(await r.hasSample(KICK), true, `${prefix}: hasSample`);
    assert.equal(await r.readSample(HAT), null, `${prefix}: an absent sample is null`);
    assert.equal(await r.hasSample(HAT), false);
  }
});

test('folderSampleReader: loose files match by a unique name, never a duplicated one or an unsafe ref', async () => {
  const r = await readerFor(fileListDirectory([looseFile('zz-kick.wav', bytesOf(7))]));
  assert.deepEqual(await r.readSample(KICK), bytesOf(7));
  const dup = await readerFor(fileListDirectory([fakeFile('Zz Box/a/zz-kick.wav', bytesOf(1)), fakeFile('Zz Box/b/zz-kick.wav', bytesOf(2))]));
  assert.equal(await dup.readSample(KICK), null);
  assert.equal(await dup.hasSample(KICK), false);
  assert.equal(await r.readSample('$Int0/%Smp/../zz-kick.wav'), null);
  assert.equal(await r.readSample('C:/zz-kick.wav'), null);
});

test('folderSampleReader works on a directory-handle-shaped folder (the folder picker path)', async () => {
  const root = fileListDirectory([fakeFile('Zz Stick/PIONEER DJ SAMPLER/Samples/Zz Fake Kit/zz-hat.wav', bytesOf(5))]);
  delete root.filesNamed; // a browser handle has no name index
  assert.deepEqual(await (await readerFor(root)).readSample(HAT), bytesOf(5));
});

test('fileListDirectory drops the picked folder name from every nested file', async () => {
  const root = fileListDirectory([fakeFile('Zz Pick/Samples/Zz Fake Kit/zz-kick.wav', bytesOf(1)), fakeFile('Zz Pick/zz top.prj', bytesOf(2))]);
  assert.equal(root.name, 'Zz Pick');
  const names = [];
  for await (const [n] of root.entries()) names.push(n);
  assert.deepEqual(names.sort(), ['Samples', 'zz top.prj']);
});

test('folderProject opens the newest project of an SP-16 layout, else of the folder top', async () => {
  const older = bytesOf(1);
  const newer = bytesOf(2);
  const project = async (root) => folderProject(root, await folderCard(root));
  const card = fileListDirectory([
    fakeFile('Zz Stick/PIONEER DJ SAMPLER/Projects/zz old.prj', older, 10),
    fakeFile('Zz Stick/PIONEER DJ SAMPLER/Projects/zz new.tpkg', newer, 20),
    fakeFile('Zz Stick/PIONEER DJ SAMPLER/Samples/zz.wav', bytesOf(3), 30),
  ]);
  assert.deepEqual(await project(card), { name: 'zz new.tpkg', bytes: newer });
  const flat = fileListDirectory([fakeFile('Zz Flat/zz a.prj', older, 5), fakeFile('Zz Flat/zz b.wav', newer, 50)]);
  assert.deepEqual(await project(flat), { name: 'zz a.prj', bytes: older });
  assert.equal(await project(fileListDirectory([fakeFile('Zz Empty/zz.wav', older)])), null);
});

function localHarness() {
  const loads = [];
  const osds = [];
  const localRef = { current: null };
  const loadTokenRef = { current: 0 }; // the loader bumps it on every load
  const props = {
    localRef, picker: false, fileRef: null, osd: (t) => osds.push(t), loadTokenRef,
    loadFromMemory: (id, bytes, name, o) => { loadTokenRef.current += 1; loads.push({ id, bytes, name, o }); },
  };
  const h = renderHook((p) => useSp16LocalOpen(p), props);
  return { h, props, loads, osds, localRef, loadTokenRef };
}
const LOCAL_REF = { rootId: 'local', path: null, name: 'zz local.prj', local: true };

test('OPEN FILE: a wrong kind never loads; a .tpkg loads in memory as a local file with nothing missing', async () => {
  const { h, loads, osds } = localHarness();
  await h.result.openFile(looseFile('zz.wav', bytesOf(1)));
  assert.equal(loads.length, 0);
  assert.equal(osds.at(-1), 'LOAD FAILED');
  const pkg = await pkgOnly();
  await h.result.openFile(looseFile('zz pack.tpkg', pkg));
  assert.equal(loads.length, 1);
  assert.equal(loads[0].name, 'zz pack.tpkg');
  assert.equal(loads[0].o.rootId, LOCAL_ROOT_ID);
  assert.equal(loads[0].o.local, true);
  assert.deepEqual(loads[0].bytes, pkg);
  loads[0].o.onParsed(await readSp16File(pkg, 'zz pack.tpkg'));
  assert.equal(osds.at(-1), 'LOAD FAILED', 'no missing-sample note for a package');
});

test('OPEN FILE .prj with library refs asks for OPEN FOLDER; the folder re-opens it with its samples', async () => {
  const { h, props, loads, osds, localRef } = localHarness();
  const prj = await prjWithLibRefs();
  await h.result.openFile(looseFile('zz local.prj', prj));
  loads[0].o.onParsed(await readSp16File(prj, 'zz local.prj'));
  assert.equal(osds.at(-1), LOCAL_MISSING_TEXT);
  assert.equal(localRef.current, null, 'no folder yet: the player gets nothing, the pads show missing');
  h.rerender({ ...props, fileRef: LOCAL_REF });
  assert.equal(h.result.wantsFolder, true);
  await h.result.openFolderFiles([
    fakeFile('Zz Stick/PIONEER DJ SAMPLER/Samples/Zz Fake Kit/zz-kick.wav', bytesOf(4, 2)),
    fakeFile('Zz Stick/PIONEER DJ SAMPLER/Samples/Zz Fake Kit/zz-hat.wav', bytesOf(4, 3)),
  ]);
  assert.equal(loads.length, 2, 'the same file opened again');
  assert.deepEqual(loads[1].bytes, prj);
  loads[1].o.onParsed(await readSp16File(prj, 'zz local.prj'));
  assert.deepEqual(await localRef.current.readSample(KICK), bytesOf(4, 2));
  for (let i = 0; i < 20 && h.result.wantsFolder; i += 1) await flush();
  assert.equal(h.result.wantsFolder, false, 'every sample resolved: no more prompt');
});

test('OPEN FOLDER with the wrong folder keeps asking for one', async () => {
  const { h, props, loads, osds } = localHarness();
  const prj = await prjWithLibRefs();
  await h.result.openFile(looseFile('zz local.prj', prj));
  loads[0].o.onParsed(await readSp16File(prj, 'zz local.prj'));
  h.rerender({ ...props, fileRef: LOCAL_REF });
  osds.length = 0;
  await h.result.openFolderFiles([fakeFile('Zz Other/zz-unrelated.wav', bytesOf(1))]);
  loads[1].o.onParsed(await readSp16File(prj, 'zz local.prj'));
  for (let i = 0; i < 20 && !osds.length; i += 1) await flush();
  assert.equal(h.result.wantsFolder, true);
  assert.equal(osds.at(-1), LOCAL_MISSING_TEXT);
});

test('a file that fails to parse changes nothing: the earlier project still wants its folder and is the one re-opened', async () => {
  const { h, props, loads } = localHarness();
  const prj = await prjWithLibRefs();
  await h.result.openFile(looseFile('zz local.prj', prj));
  loads[0].o.onParsed(await readSp16File(prj, 'zz local.prj'));
  h.rerender({ ...props, fileRef: LOCAL_REF });
  await h.result.openFile(looseFile('zz broken.tpkg', bytesOf(1, 2, 3))); // LOAD FAILED: the loader never calls onParsed
  assert.equal(h.result.wantsFolder, true);
  await h.result.openFolderFiles([fakeFile('Zz Stick/Samples/Zz Fake Kit/zz-kick.wav', bytesOf(1))]);
  assert.deepEqual(loads.at(-1).bytes, prj);
});

test('OPEN FOLDER with no samples wanted: the folder picker and the folder input both open the newest project', async () => {
  const { h, props, loads } = localHarness();
  h.rerender({ ...props, picker: true });
  assert.equal(h.result.picker, true);
  const had = globalThis.window;
  globalThis.window = { showDirectoryPicker: async () => fileListDirectory([fakeFile('Zz Picked/zz b.tpkg', bytesOf(2), 9)]) };
  try { await h.result.pressFolder(); } finally { globalThis.window = had; }
  assert.equal(loads.at(-1).name, 'zz b.tpkg');
  await h.result.openFolderFiles([fakeFile('Zz Flat/zz a.prj', bytesOf(1), 5)]);
  assert.equal(loads.at(-1).name, 'zz a.prj');
});

test('loader: a local load opens on the saved scene and marks the file local (no path: nothing to save to a server)', async () => {
  const prj = await buildProject({
    startScene: 0,
    scenes: [0, 1].map((slot) => ({ slot, name: `ZZ ${slot}`, pads: [{ url: KICK }], patterns: [{ index: 0, length: 16, steps: [{ track: 0, step: 0 }] }] })),
  });
  const { params, refs } = fakes();
  refs.playerRef.current = new Proxy({}, { get: () => () => Promise.resolve(true) });
  const set = {};
  let parsedSeen = null;
  const p = withProps(params, { setFileRef: (v) => { set.fileRef = v; }, setSelScene: (v) => { set.scene = v; }, setView: () => {}, setLoadMsg: () => {} });
  const h = renderHook((x) => useSp16Loader(x), p);
  h.result.loadFromMemory('local-1', prj, 'zz two.prj', { rootId: LOCAL_ROOT_ID, local: true, onParsed: (x) => { parsedSeen = x; } });
  for (let i = 0; i < 20 && !parsedSeen; i += 1) await flush();
  assert.ok(parsedSeen, 'onParsed ran');
  assert.deepEqual(set.fileRef, { rootId: LOCAL_ROOT_ID, path: null, name: 'zz two.prj', local: true });
  assert.equal(set.scene, 0, 'the saved scene, not the last filled one an export lands on');
});

test('SAVE TO FILE name: a .prj saves as <stem>-vN.prj, a .tpkg / .scn keeps its kind; -v2, -v3 and on; never the opened name', () => {
  const taken = new Set();
  const one = localSaveName('Zz Song.tpkg', taken);
  assert.equal(one, 'Zz Song-v2.tpkg');
  taken.add(one.toLowerCase());
  assert.equal(localSaveName('Zz Song.tpkg', taken), 'Zz Song-v3.tpkg');
  assert.equal(localSaveName('zz scene.scn'), 'zz scene-v2.scn');
  assert.equal(localSaveName('zz song.prj'), 'zz song-v2.prj');
  assert.equal(localSaveName('zz song-v2.prj'), 'zz song-v3.prj', 'the opened -v2 is never reused');
  assert.equal(localSaveName('ZZ SONG-V4.PRJ'), 'ZZ SONG-v2.prj');
  assert.equal(localSavedText('zz-v2.prj', { missing: [], copies: [] }), 'SAVED zz-v2.prj');
  assert.equal(localSavedText('zz-v2.prj', { missing: ['a'], copies: [{}, {}] }), 'SAVED zz-v2.prj (2 SAMPLES NOT IN THE FILE: KEEP THE ORIGINAL, 1 SAMPLE MISSING)');
  assert.equal(localSaveErrorText(new UsbSaveError('NO_CHANGES', 'x')), 'NOTHING TO SAVE');
  assert.equal(localSaveErrorText(new Error('boom')), 'FILE SAVE FAILED');
});

const STEP_OP = [{ op: 'step', scene: 0, pattern: 0, track: 0, step: 8, on: true }];
const track0Steps = (parsed) => parsed.scenes[0].patterns[0].events.filter((e) => e.trackIndex === 0).map((e) => e.stepIndex).sort((x, y) => x - y);

test('SAVE TO FILE of a .tpkg / .scn: one package with the edit and its samples (re-parses and plays from its own members)', async () => {
  const pkg = await pkgOnly();
  for (const name of ['zz pack.tpkg', 'zz pack.scn']) {
    const out = await buildLocalSave({ name, source: pkg, ops: STEP_OP, reader: null });
    assert.deepEqual(out.copies, []);
    assert.deepEqual(out.missing, [], `${name}: its sample is a package member`);
    const back = await readSp16File(out.bytes, name.replace('.', '-v2.'));
    assert.deepEqual(track0Steps(back), [0, 8], `${name}: the edit is in the saved package`);
    assert.deepEqual([...back.samples.values()].map((b) => [...b]), [[1, 2, 3, 4]], `${name}: the sample travels inside`);
    assert.deepEqual(libraryRefsOf(back), [], `${name}: nothing needs a folder`);
  }
  await assert.rejects(buildLocalSave({ name: 'zz pack.tpkg', source: pkg, ops: [], reader: null }), (e) => e.code === 'NO_CHANGES');
});

test('SAVE TO FILE of a .prj equals the SAVE TO USB writer with the folder as the stick; resolved refs never become $Ext0', async () => {
  const prj = await prjWithLibRefs();
  const kick = bytesOf(9, 9);
  for (const files of [
    [fakeFile('Zz Stick/PIONEER DJ SAMPLER/Samples/Zz Fake Kit/zz-kick.wav', kick)], // the SP-16 layout
    [fakeFile('Zz Loose/zz-kick.wav', kick)], // no card: a loose wav beside the .prj
  ]) {
    const reader = await readerFor(fileListDirectory(files));
    const local = await buildLocalSave({ name: 'zz local.prj', source: prj, ops: STEP_OP, reader });
    const usb = await buildUsbSave({ name: 'zz local.prj', source: prj, ops: STEP_OP, stick: readerStick(reader), readSample: reader.readSample });
    assert.deepEqual(local.bytes, usb.bytes);
    assert.deepEqual(local.copies, [], 'a sample the folder holds is not a copy: no false NOT IN THE FILE note');
    assert.deepEqual(local.missing, [HAT]);
    const back = await readSp16File(local.bytes, 'zz local-v2.prj');
    assert.deepEqual(libraryRefsOf(back).sort(), [HAT, KICK].sort(), 'the refs stay as they were ($Int0 kick, $Ext0 hat)');
    assert.deepEqual(track0Steps(back), [0, 8]);
  }
  const bare = await buildLocalSave({ name: 'zz local.prj', source: prj, ops: STEP_OP, reader: null });
  assert.deepEqual(bare.copies, []);
  assert.deepEqual(libraryRefsOf(await readSp16File(bare.bytes, 'zz-v2.prj')).sort(), [HAT, KICK].sort(), 'no folder: refs unchanged');
});

test('folderSampleReader: a loose wav beside the .prj resolves through a folder picker handle too', async () => {
  const root = fileListDirectory([fakeFile('Zz Loose/zz local.prj', bytesOf(1)), fakeFile('Zz Loose/sub/zz-kick.wav', bytesOf(6))]);
  delete root.filesNamed; // a browser handle has no name index: the reader walks it
  const r = await readerFor(root);
  assert.equal(await r.hasSample(KICK), true);
  assert.deepEqual(await r.readSample(KICK), bytesOf(6));
  assert.equal(await r.hasSample(HAT), false);
});

function withDownloads(fn) {
  const saved = [];
  const g = globalThis;
  const prev = { document: g.document, create: URL.createObjectURL, revoke: URL.revokeObjectURL };
  let blob = null;
  g.document = { createElement: () => ({ click() { saved.push({ name: this.download, blob }); }, remove() {} }), body: { appendChild() {} } };
  URL.createObjectURL = (b) => { blob = b; return 'blob:zz'; };
  URL.revokeObjectURL = () => {};
  return fn(saved).finally(() => { g.document = prev.document; URL.createObjectURL = prev.create; URL.revokeObjectURL = prev.revoke; });
}

test('saveFile: downloads <stem>-v2.tpkg then -v3 with the package bytes; nothing without an open file', () => withDownloads(async (saved) => {
  const { h, loads } = localHarness();
  await assert.rejects(h.result.saveFile({ ops: STEP_OP }));
  const pkg = await pkgOnly();
  await h.result.openFile(looseFile('zz pack.tpkg', pkg));
  loads[0].o.onParsed(await readSp16File(pkg, 'zz pack.tpkg'));
  const one = await h.result.saveFile({ ops: STEP_OP });
  const two = await h.result.saveFile({ ops: STEP_OP });
  assert.deepEqual(saved.map((x) => x.name), ['zz pack-v2.tpkg', 'zz pack-v3.tpkg']);
  assert.equal(one.file, 'zz pack-v2.tpkg');
  assert.equal(two.file, 'zz pack-v3.tpkg');
  const want = await buildLocalSave({ name: 'zz pack.tpkg', source: pkg, ops: STEP_OP, reader: null });
  assert.deepEqual(new Uint8Array(await saved[0].blob.arrayBuffer()), want.bytes);
}));

test('another kind of load drops the local file: no save from it, no stale reader, no late SAMPLES MISSING', async () => {
  const { h, props, loads, osds, localRef } = localHarness();
  const prj = await prjWithLibRefs();
  await h.result.openFolderFiles([fakeFile('Zz Stick/PIONEER DJ SAMPLER/Projects/zz local.prj', prj)]);
  assert.equal(loads.length, 1);
  osds.length = 0;
  loads[0].o.onParsed(await readSp16File(prj, 'zz local.prj')); // the folder sample check starts (async)
  assert.ok(localRef.current, 'the folder reader is set');
  h.rerender({ ...props, fileRef: { rootId: 'lib', path: 'zz/other.tpkg', name: 'other.tpkg' } }); // a library load lands meanwhile
  for (let i = 0; i < 20; i += 1) await flush();
  assert.equal(localRef.current, null, 'the player no longer reads the old folder');
  assert.deepEqual(osds, [], 'the old check says nothing');
  assert.equal(h.result.wantsFolder, false);
  await assert.rejects(h.result.saveFile({ ops: STEP_OP }), 'nothing local to save');
});

test('a load that starts during the folder sample check silences its SAMPLES MISSING note', async () => {
  const { h, loads, osds, loadTokenRef } = localHarness();
  const prj = await prjWithLibRefs();
  await h.result.openFolderFiles([fakeFile('Zz Stick/PIONEER DJ SAMPLER/Projects/zz local.prj', prj)]);
  osds.length = 0;
  loads[0].o.onParsed(await readSp16File(prj, 'zz local.prj'));
  loadTokenRef.current += 1; // a library / USB load starts; its fileRef has not landed yet
  for (let i = 0; i < 20; i += 1) await flush();
  assert.deepEqual(osds, []);
});

test('a local file has no server actions: FAV has no ref, TO ARRANGE does nothing', async () => {
  const local = { rootId: 'local', path: 'zz.prj', name: 'zz.prj', local: true };
  assert.equal(favRefFor({ fileRef: local, slot: 0, songName: 'ZZ', bpm: 120 }), null);
  assert.ok(favRefFor({ fileRef: { rootId: 'lib', path: 'zz.tpkg' }, slot: 0, songName: 'ZZ', bpm: 120 }), 'a library file still has one');
  const sent = [];
  const props = {
    playerRef: { current: null }, setMuteOv() {}, scenesBySlot: new Map(), dispScene: 0, project: { name: 'ZZ' }, tweakBy: {}, setTweakBy() {},
    osd() {}, loadTokenRef: { current: 0 }, projectRef: { current: { name: 'ZZ' } }, autoArr: {}, stopPlay() {}, setAutoArr() {}, setArrSource() {},
    setArr() {}, leaveSceneScreen() {}, setStepMode() {}, setView() {}, arrSource: 'file', onOpenInArrange: async (req) => { sent.push(req); return { ok: true }; },
    fileRef: local, autoShown: false,
  };
  const h = renderHook((p) => useSp16AutoTools(p), props);
  await h.result.openInArrange();
  assert.equal(sent.length, 0);
  h.rerender({ ...props, fileRef: { rootId: 'lib', path: 'zz.tpkg' } });
  await h.result.openInArrange();
  assert.equal(sent.length, 1, 'a library file still goes to ARRANGE');
});
