// SP-16 tempo edit core: bpm leaf patch, tpkg rewrite (every other member byte-identical), edit-state helpers. Synthetic data only.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  deflateZlib, wrapVltrgzip, encodeIntField, encodeDoubleField, encodeBoolField, encodeStringField, buildScnZip, unwrapVltrgzip, parseTlv,
} from '../sp16-scn-writer.js';
import { encodeArrangementSections } from '../sp16-arrangement-codec.js';
import { readSp16File } from '../sp16-project-reader.js';
import { crc32 } from '../wav-encode.js';
import {
  Sp16BpmEditError, applyTempoEdits, cleanEdits, editedStem, emptyTempoEdits, normalizeBpm, patchBpmLeaves, patchPrjBlob, patchTpkgBpm,
  setTempoEdit, stepBpm, tempoBaseOf, tempoEdited, tempoPayload,
} from '../sp16-bpm-edit.js';

const enc = new TextEncoder();
const cat = (chunks) => { const out = new Uint8Array(chunks.reduce((n, c) => n + c.length, 0)); let at = 0; chunks.forEach((c) => { out.set(c, at); at += c.length; }); return out; };
const key = (k) => cat([enc.encode(k), new Uint8Array([0])]);
const leaf = (k, field) => cat([key(k), field]);
const int = (k, v) => leaf(k, encodeIntField(v));
const str = (k, v) => leaf(k, encodeStringField(v));
const bool = (k, v) => leaf(k, encodeBoolField(v));
const dbl = (k, v) => leaf(k, encodeDoubleField(v));
const blob = (k, payload) => leaf(k, cat([new Uint8Array([0x02, (payload.length + 1) & 0xff, ((payload.length + 1) >> 8) & 0xff, 0x08]), payload]));
const list = (items) => (items.length ? cat([new Uint8Array([0x01, items.length]), ...items]) : new Uint8Array([0x00]));
const node = (k, leaves = [], kids = []) => cat([key(k), list(leaves), list(kids)]);

function track(i, url) {
  const playback = node('PlaybackData', [int('startSample', 0), int('lengthSample', url ? 100 : 0), bool('bLoop', false), str('audioSourceUrl', url || '')]);
  return node(`TrackData${i}`, [str('trackMode', 'Sample'), int('volume', 100), int('colourIndex', i)], [playback]);
}
const scene = (slot, { name = '', bpm = 0, url = '' } = {}) => node(`SceneData${slot}`, [int('colourIndex', -1), str('name', name), dbl('bpm', bpm)], [...Array.from({ length: 16 }, (_, i) => track(i, i === 0 ? url : '')), node('SendFx', [str('effectType', 'Off')])]);

/** Inflated ProjectData: 16 scenes (scene 2 cut at 126, scene 0 follows the project), project 124, an arrangement that pins a row tempo. */
async function inflatedProject({ projectBpm = 124 } = {}) {
  const rows = [{ sceneIndex: 2, patternIndex: 0, repeats: 2, bpm: 0 }, { sceneIndex: 0, patternIndex: 0, repeats: 1, bpm: 98.5 }];
  const arr = node('ArrangementData0', [int('length', rows.length), blob('Sections', await deflateZlib(encodeArrangementSections(rows)))]);
  const scenes = Array.from({ length: 16 }, (_, s) => scene(s, { name: `SC${s}`, bpm: s === 2 ? 126 : s === 5 ? 90 : 0, url: s < 3 ? `$Int0/%Tmp/s${s}.wav` : '' }));
  return node('ProjectData', [int('masterVolume', 100), bool('bPlayArrangement', true), dbl('projectBpm', projectBpm), int('sceneIndex', 2)], [...scenes, arr]);
}

const wav = (seed) => { const out = new Uint8Array(60); out.set(enc.encode('RIFF'), 0); for (let i = 8; i < 60; i += 1) out[i] = (seed * 17 + i) & 0xff; return out; };
async function deflateRaw(bytes) { return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer()); }

/** A .tpkg whose members are: a.wav (deflated), the .prj (stored or deflated), b.wav (stored), notes.txt (deflated). */
async function tpkg({ prjDeflated = false } = {}) {
  const prj = await wrapVltrgzip(await inflatedProject());
  const a = wav(1); const b = wav(2); const notes = enc.encode('hello hello hello hello');
  return buildScnZip([
    { name: 'a.wav', data: a, deflated: await deflateRaw(a) },
    { name: 'Song.prj', data: prj, ...(prjDeflated ? { deflated: await deflateRaw(prj) } : {}) },
    { name: 'b.wav', data: b },
    { name: 'notes.txt', data: notes, deflated: await deflateRaw(notes) },
  ]);
}

/** Raw bytes of every zip member's local entry (header + data), keyed by name, read from the central directory. */
function rawMembers(bytes) {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let eocd = bytes.length - 22;
  while (v.getUint32(eocd, true) !== 0x06054b50) eocd -= 1;
  const count = v.getUint16(eocd + 10, true);
  let p = v.getUint32(eocd + 16, true);
  const out = {};
  for (let i = 0; i < count; i += 1) {
    const nameLen = v.getUint16(p + 28, true);
    const name = Buffer.from(bytes.subarray(p + 46, p + 46 + nameLen)).toString('latin1');
    const lo = v.getUint32(p + 42, true);
    const end = lo + 30 + v.getUint16(lo + 26, true) + v.getUint16(lo + 28, true) + v.getUint32(p + 20, true);
    out[name] = Buffer.from(bytes.subarray(lo, end)).toString('hex');
    p += 46 + nameLen + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
  }
  return out;
}

test('normalizeBpm / stepBpm / cleanEdits: one decimal, 40-300, 0 only for a scene', () => {
  assert.equal(normalizeBpm(126.04), 126);
  assert.equal(normalizeBpm('126.26'), 126.3);
  assert.equal(normalizeBpm(39.9), null);
  assert.equal(normalizeBpm(300.04), 300);
  assert.equal(normalizeBpm(301), null);
  assert.equal(normalizeBpm(0), null);
  assert.equal(normalizeBpm(0, { allowZero: true }), 0);
  assert.equal(normalizeBpm(Number.NaN), null);
  assert.equal(normalizeBpm('abc'), null);
  assert.equal(stepBpm(124, 1), 125);
  assert.equal(stepBpm(124, 0.1), 124.1);
  assert.equal(stepBpm(0, 1, 124), 125); // a scene that follows the project starts from the project tempo
  assert.equal(stepBpm(40, -1), 40);
  assert.equal(stepBpm(300, 1), 300);
  assert.deepEqual(cleanEdits({ projectBpm: 125.55, sceneBpm: { 2: 126, 3: 0 } }), { projectBpm: 125.6, sceneBpm: { 2: 126, 3: 0 } });
  for (const bad of [null, {}, { sceneBpm: {} }, { projectBpm: 0 }, { projectBpm: 400 }, { sceneBpm: { 64: 120 } }, { sceneBpm: { x: 120 } }, { sceneBpm: { 1: 20 } }, { sceneBpm: { '-1': 120 } }]) {
    assert.throws(() => cleanEdits(bad), (e) => e instanceof Sp16BpmEditError && e.code === 'BAD_EDIT', JSON.stringify(bad));
  }
});

test('patchBpmLeaves: only the named bpm leaves change; the rest of the project is byte-identical outside them', async () => {
  const src = await inflatedProject();
  const out = patchBpmLeaves(src, { projectBpm: 126, sceneBpm: { 2: 0, 3: 126.5 } });
  const a = parseTlv(src); const b = parseTlv(out);
  assert.equal(b.leafByKey.get('projectBpm').value, 126);
  assert.equal(b.containerByKey.get('SceneData2').leafByKey.get('bpm').value, 0);
  assert.equal(b.containerByKey.get('SceneData3').leafByKey.get('bpm').value, 126.5);
  assert.equal(b.containerByKey.get('SceneData5').leafByKey.get('bpm').value, 90);
  assert.equal(out.length, src.length); // double -> double: same size
  // every byte outside the three patched leaves is the same
  const spans = [a.leafByKey.get('projectBpm'), a.containerByKey.get('SceneData2').leafByKey.get('bpm'), a.containerByKey.get('SceneData3').leafByKey.get('bpm')];
  const inSpan = (i) => spans.some((l) => i >= l.fieldStart && i < l.end);
  for (let i = 0; i < src.length; i += 1) if (!inSpan(i)) assert.equal(out[i], src[i], `byte ${i}`);
});

test('patchBpmLeaves: a missing scene is SCENE_MISSING, a project without bpm fields is UNSUPPORTED, junk is BAD_SOURCE', async () => {
  const src = await inflatedProject();
  const small = node('ProjectData', [int('masterVolume', 100)], [scene(0), scene(1)]);
  assert.throws(() => patchBpmLeaves(small, { sceneBpm: { 7: 120 } }), (e) => e.code === 'SCENE_MISSING');
  assert.throws(() => patchBpmLeaves(small, { projectBpm: 120 }), (e) => e.code === 'UNSUPPORTED');
  assert.throws(() => patchBpmLeaves(new Uint8Array([1, 2, 3]), { projectBpm: 120 }), (e) => e.code === 'BAD_SOURCE');
  assert.ok(patchBpmLeaves(src, { projectBpm: 120 }));
});

test('patchPrjBlob: vltrgzip in, vltrgzip out; a raw ProjectData stays raw', async () => {
  const src = await inflatedProject();
  const wrapped = await patchPrjBlob(await wrapVltrgzip(src), { sceneBpm: { 2: 124 } });
  assert.equal(parseTlv(await unwrapVltrgzip(wrapped)).containerByKey.get('SceneData2').leafByKey.get('bpm').value, 124);
  const raw = await patchPrjBlob(src, { sceneBpm: { 2: 124 } });
  assert.equal(parseTlv(raw).containerByKey.get('SceneData2').leafByKey.get('bpm').value, 124);
  await assert.rejects(patchPrjBlob(enc.encode('nonsense nonsense'), { sceneBpm: { 2: 124 } }), (e) => e.code === 'BAD_SOURCE');
});

for (const prjDeflated of [false, true]) {
  test(`patchTpkgBpm (${prjDeflated ? 'deflated' : 'stored'} .prj): reads back with the new tempo, all other scene data and zip members identical`, async () => {
    const src = await tpkg({ prjDeflated });
    const out = await patchTpkgBpm(src, { projectBpm: 126, sceneBpm: { 2: 0, 4: 128.5 } });
    const before = await readSp16File(src, 'Song.tpkg');
    const after = await readSp16File(out, 'Song.tpkg');
    assert.equal(before.bpm, 124);
    assert.equal(after.bpm, 126);
    const byScene = (r, slot) => r.scenes.find((s) => s.slot === slot);
    assert.equal(byScene(before, 2).bpm, 126);
    assert.equal(byScene(after, 2).bpm, 0);
    assert.equal(byScene(after, 2).effectiveBpm, 126); // follows the new project tempo
    assert.equal(byScene(after, 4).bpm, 128.5);
    assert.equal(byScene(after, 4).effectiveBpm, 128.5);
    // deep compare everything else
    const strip = (r) => ({
      ...r, bpm: undefined, samples: undefined, members: undefined,
      scenes: r.scenes.map((s) => (s.slot === 2 || s.slot === 4 ? { ...s, bpm: undefined, effectiveBpm: undefined } : (s.bpm > 0 ? s : { ...s, effectiveBpm: undefined }))),
    });
    assert.deepEqual(strip(after), strip(before));
    assert.deepEqual(after.arrangement, before.arrangement);
    // untouched scenes keep their own tempo; a scene that inherits follows the new project tempo
    assert.equal(byScene(after, 5).effectiveBpm, 90);
    assert.equal(byScene(after, 0).effectiveBpm, 126);
    // zip members other than the .prj: byte-identical (header + data)
    const m0 = rawMembers(src); const m1 = rawMembers(out);
    assert.deepEqual(Object.keys(m1), Object.keys(m0));
    for (const name of Object.keys(m0)) {
      if (name === 'Song.prj') assert.notEqual(m1[name], m0[name]); else assert.equal(m1[name], m0[name], name);
    }
    if (after.samples && before.samples) {
      assert.deepEqual([...after.samples.keys()], [...before.samples.keys()]);
      for (const [k, v] of before.samples) assert.deepEqual(after.samples.get(k), v);
    }
  });
}

/** Minimal zip writer for members that carry a DATA DESCRIPTOR (flag bit 3, sizes zero in the local header), like archives streamed by other tools. */
function descriptorZip(entries, { signed = true } = {}) {
  const parts = []; const central = []; let offset = 0;
  for (const e of entries) {
    const name = enc.encode(e.name);
    const crc = crc32(e.data);
    const local = new Uint8Array(30); const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true); lv.setUint16(4, 20, true); lv.setUint16(6, 8, true); lv.setUint16(8, e.method, true); lv.setUint16(26, name.length, true);
    const desc = new Uint8Array(signed ? 16 : 12); const dv = new DataView(desc.buffer);
    let o = 0; if (signed) { dv.setUint32(0, 0x08074b50, true); o = 4; }
    dv.setUint32(o, crc, true); dv.setUint32(o + 4, e.payload.length, true); dv.setUint32(o + 8, e.data.length, true);
    const c = new Uint8Array(46); const cv = new DataView(c.buffer);
    cv.setUint32(0, 0x02014b50, true); cv.setUint16(4, 20, true); cv.setUint16(6, 20, true); cv.setUint16(8, 8, true); cv.setUint16(10, e.method, true);
    cv.setUint32(16, crc, true); cv.setUint32(20, e.payload.length, true); cv.setUint32(24, e.data.length, true); cv.setUint16(28, name.length, true); cv.setUint32(42, offset, true);
    central.push(cat([c, name]));
    const chunk = cat([local, name, e.payload, desc]);
    parts.push(chunk); offset += chunk.length;
  }
  const cd = cat(central);
  const eocd = new Uint8Array(22); const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true); ev.setUint16(8, entries.length, true); ev.setUint16(10, entries.length, true); ev.setUint32(12, cd.length, true); ev.setUint32(16, offset, true);
  return cat([...parts, cd, eocd]);
}

for (const signed of [true, false]) {
  test(`patchTpkgBpm: an archive with data descriptors (${signed ? 'signed' : 'unsigned'}) is rewritten and still reads`, async () => {
    const prj = await wrapVltrgzip(await inflatedProject());
    const a = wav(3); const b = wav(4);
    const src = descriptorZip([
      { name: 'a.wav', data: a, payload: await deflateRaw(a), method: 8 },
      { name: 'Song.prj', data: prj, payload: await deflateRaw(prj), method: 8 },
      { name: 'b.wav', data: b, payload: b, method: 0 },
    ], { signed });
    const out = await patchTpkgBpm(src, { projectBpm: 126 });
    const after = await readSp16File(out, 'Song.tpkg');
    assert.equal(after.bpm, 126);
    const m0 = rawMembers(src); const m1 = rawMembers(out);
    assert.equal(m1['a.wav'], m0['a.wav']);
    assert.equal(m1['b.wav'], m0['b.wav']);
    assert.notEqual(m1['Song.prj'], m0['Song.prj']);
  });
}

test('patchTpkgBpm: refuses bad edits, a non-zip and a zip without a .prj; never mutates its input', async () => {
  const src = await tpkg();
  const copy = new Uint8Array(src);
  await assert.rejects(patchTpkgBpm(src, { projectBpm: 5 }), (e) => e.code === 'BAD_EDIT');
  await assert.rejects(patchTpkgBpm(enc.encode('not a zip at all, not a zip at all'), { projectBpm: 120 }), (e) => e.code === 'BAD_SOURCE');
  await assert.rejects(patchTpkgBpm(buildScnZip([{ name: 'a.wav', data: wav(1) }]), { projectBpm: 120 }), (e) => e.code === 'BAD_SOURCE');
  await assert.rejects(patchTpkgBpm(src, { sceneBpm: { 64: 100 } }), (e) => e.code === 'BAD_EDIT');
  assert.deepEqual(src, copy);
});

test('tempo edit state: edits are only what differs from the opened file; applyTempoEdits drives effectiveBpm', async () => {
  const project = await readSp16File(await tpkg(), 'Song.tpkg');
  const base = tempoBaseOf(project);
  assert.equal(base.project, 124);
  assert.equal(base.scenes[2], 126);
  assert.equal(base.scenes[0], 0);
  let e = emptyTempoEdits();
  assert.equal(tempoEdited(e), false);
  e = setTempoEdit(e, base, { target: 'scene', slot: 0, value: 126 });
  assert.equal(tempoEdited(e), true);
  assert.deepEqual(tempoPayload(e), { sceneBpm: { 0: 126 } });
  e = setTempoEdit(e, base, { target: 'scene', slot: 0, value: 0 }); // back to the file's value: no edit
  assert.equal(tempoEdited(e), false);
  e = setTempoEdit(e, base, { target: 'project', value: 126 });
  assert.deepEqual(tempoPayload(e), { projectBpm: 126, sceneBpm: {} });
  const t = applyTempoEdits(project, base, e);
  assert.equal(t.projectBpm, 126);
  assert.equal(t.scenes.find((s) => s.slot === 0).effectiveBpm, 126);
  assert.equal(t.scenes.find((s) => s.slot === 5).effectiveBpm, 90);
  assert.equal(t.scenes.find((s) => s.slot === 5), project.scenes.find((s) => s.slot === 5)); // unchanged scene keeps its object
  e = setTempoEdit(e, base, { target: 'project', value: 124 });
  assert.equal(tempoEdited(e), false);
  assert.equal(setTempoEdit(e, base, { target: 'scene', slot: 1, value: 10 }), e); // out of range: ignored
});

test('editedStem: "<original stem> EDIT"', () => {
  assert.equal(editedStem('FAKE ALBUM V4.tpkg'), 'FAKE ALBUM V4 EDIT');
  assert.equal(editedStem('dir/Song.tpkg'), 'Song EDIT');
});
