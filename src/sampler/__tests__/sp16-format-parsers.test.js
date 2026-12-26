// Parser agreement pins for the two SP-16 project parsers: the vendored PAIR ValueTree codec (`ember/prj`, used by the reader and the
// edit ops) and the TLV parser in `sp16-scn-writer.js` (used by the song writers, the BPM edit and the transplant code).
// These tests pin TODAY's behaviour, including its gaps; a gap is marked "today:" and changes only on purpose.
import test from 'node:test';
import assert from 'node:assert/strict';
import zlib from 'node:zlib';
import { parse, serialize, V, setVar } from '../ember/prj/valuetree.mjs';
import { unwrapContainer, wrapContainer, MAGIC_BYTES, KNOWN_TRAILER_BYTES } from '../ember/prj/container.mjs';
import { parseTlv, wrapVltrgzip, unwrapVltrgzip } from '../sp16-scn-writer.js';
import { patchPrjBlob, Sp16BpmEditError } from '../sp16-bpm-edit.js';
import { editProjectPayload } from '../sp16-pattern-edit.js';
import { readSp16File } from '../sp16-project-reader.js';
import { buildProject, fullTemplateProject, nodeDeflate, nodeInflate } from './fixtures/ember-project-builder.js';
import { syntheticProjectTemplate } from './fixtures/synthetic-template.js';

const same = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
const io = { inflate: nodeInflate, deflate: nodeDeflate };
const payloadOf = async (file) => (await unwrapContainer(file, { inflate: nodeInflate })).payload;
const trailer = (n = KNOWN_TRAILER_BYTES) => Uint8Array.from({ length: n }, (_, i) => (i * 7 + 3) & 255);
const join = (...parts) => { const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let at = 0; parts.forEach((p) => { out.set(p, at); at += p.length; }); return out; };
const levelOneFile = (payload) => join(MAGIC_BYTES, zlib.deflateSync(payload, { level: 1 }));

// leaf type byte the TLV parser reports for each ember var type
const TLV_TYPE = { int: 1, double: 4, string: 5, int64: 6, array: 7, binary: 8 };

/** Walks the ember tree and the TLV tree side by side: same names, order, values and byte spans. Returns the node count. */
function assertAgree(bytes, emberNode, tlvNode, path = emberNode.type) {
  assert.equal(tlvNode.key, emberNode.type, `${path}: node name`);
  assert.ok(same(bytes.subarray(tlvNode.keyStart, tlvNode.end), emberNode.raw), `${path}: node bytes`);
  assert.deepEqual(tlvNode.leaves.map((l) => l.key), emberNode.props.map((p) => p.name), `${path}: property names and order`);
  emberNode.props.forEach((prop, i) => {
    const leaf = tlvNode.leaves[i];
    const where = `${path}.${prop.name}`;
    const v = prop.var;
    assert.equal(leaf.type, v.type === 'bool' ? (v.value ? 2 : 3) : TLV_TYPE[v.type], `${where}: type`);
    if (['int', 'double', 'bool', 'string'].includes(v.type)) assert.equal(leaf.value, v.value, `${where}: value`);
    else assert.equal(leaf.value, null, `${where}: TLV keeps no value for ${v.type}`);
    assert.ok(same(bytes.subarray(leaf.fieldStart, leaf.end), v.raw), `${where}: field span`);
  });
  assert.deepEqual(tlvNode.containers.map((c) => c.key), emberNode.children.map((c) => c.type), `${path}: child names and order`);
  return 1 + emberNode.children.reduce((n, child, i) => n + assertAgree(bytes, child, tlvNode.containers[i], `${path}/${child.type}`), 0);
}

const projects = {
  'full template (16 scenes, arrangement, routing, envelopes, sends, FX)': () => fullTemplateProject({ wrap: false }),
  'long patterns, bank B-D scene, follow and timing leaves': () => buildProject({
    wrap: false,
    startScene: 20,
    scenes: [
      { slot: 0, name: 'Fixture long', pads: [{ url: '$Ext0/%Smp/Fixture/long.wav', frames: 100000, grids: [0, 1000], nGrids: 2, seq: { offset: 1 }, lfo: { speed: 0.5, depth: 3 } }], patterns: [{ index: 0, length: 64, patternLength: 192, steps: [{ track: 0, step: 130, velocity: 90 }], follow: { action: 'next' } }] },
      { slot: 20, name: 'Fixture B5' },
    ],
  }),
  'empty project (no scenes, empty child list)': () => buildProject({ wrap: false }),
};

// ── T1 ───────────────────────────────────────────────────────────────────

for (const [label, make] of Object.entries(projects)) {
  test(`T1 ${label}: ember parse and parseTlv agree on names, values and byte spans`, async () => {
    const bytes = await make();
    const nodes = assertAgree(bytes, parse(bytes), parseTlv(bytes));
    assert.ok(nodes >= 1);
  });

  test(`T1 ${label}: serialize(parse(x)) === x`, async () => {
    const bytes = await make();
    assert.ok(same(serialize(parse(bytes)), bytes));
  });
}

test('T1 the unwrapped payload of a wrapped project parses identically on both paths', async () => {
  const file = await syntheticProjectTemplate();
  const payload = await payloadOf(file);
  assert.ok(same(payload, await fullTemplateProject({ wrap: false })));
  assertAgree(payload, parse(payload), parseTlv(payload));
});

test('T1 an edited ember tree (one value changed) still parses on the TLV path with the same names', async () => {
  const bytes = await fullTemplateProject({ wrap: false });
  const root = parse(bytes);
  setVar(root, 'ProjectData/SceneData1', 'bpm', V.double(133));
  const edited = serialize(root);
  assert.equal(edited.length, bytes.length);
  assert.equal(parseTlv(edited).containerByKey.get('SceneData1').leafByKey.get('bpm').value, 133);
  assertAgree(edited, parse(edited), parseTlv(edited));
});

// ── T2 ───────────────────────────────────────────────────────────────────

test('T2 wrapped file without a trailer: unwrap then wrap with the captured meta re-emits the file byte for byte', async () => {
  const file = await fullTemplateProject();
  const { payload, meta } = await unwrapContainer(file, { inflate: nodeInflate });
  assert.equal(meta.trailer.length, 0);
  assert.ok(same(await wrapContainer(payload, { deflate: nodeDeflate, meta }), file));
});

test('T2 wrapped file with a trailer: the ember path keeps the trailer, edited or not', async () => {
  const file = await fullTemplateProject();
  const tail = trailer();
  const withTrailer = join(file, tail);
  const { payload, meta } = await unwrapContainer(withTrailer, { inflate: nodeInflate });
  assert.ok(same(meta.trailer, tail));
  assert.ok(same(await wrapContainer(payload, { deflate: nodeDeflate, meta }), withTrailer), 'unedited: whole file identical');
  const recompressed = await wrapContainer(payload, { deflate: nodeDeflate, meta, unedited: false });
  assert.ok(same(recompressed.subarray(recompressed.length - tail.length), tail), 'recompressed: trailer re-emitted verbatim');
  assert.ok(same(await payloadOf(recompressed), payload));
});

test('T2 bare tree (no wrapper): unwrap flags it raw and wrap returns the same bytes', async () => {
  const bare = await fullTemplateProject({ wrap: false });
  const { payload, meta } = await unwrapContainer(bare, { inflate: nodeInflate });
  assert.equal(meta.raw, true);
  assert.ok(same(payload, bare));
  assert.ok(same(await wrapContainer(payload, { deflate: nodeDeflate, meta }), bare));
});

test('T2 the reader reads all three shapes to the same project', async () => {
  const file = await fullTemplateProject();
  const shapes = [file, join(file, trailer()), await fullTemplateProject({ wrap: false })];
  const [a, ...rest] = await Promise.all(shapes.map((s) => readSp16File(s, 'x.prj')));
  assert.equal(a.scenes.length, 16);
  for (const r of rest) assert.deepEqual({ ...r, warnings: [] }, { ...a, warnings: [] });
});

test('T2 pattern edit (ember path) keeps a trailer when it writes', async () => {
  const tail = trailer();
  const input = join(await fullTemplateProject(), tail);
  const edit = [{ op: 'step', scene: 0, pattern: 0, track: 5, step: 3, on: true }];
  const out = await editProjectPayload(input, edit, io);
  assert.equal(out.changed, true);
  assert.ok(same(out.bytes.subarray(out.bytes.length - tail.length), tail));
});

test('T2 today: the TLV path (unwrapVltrgzip) cannot read a file with a trailer, and the BPM edit refuses it', async () => {
  const file = await fullTemplateProject();
  const withTrailer = join(file, trailer());
  assert.ok(same(await unwrapVltrgzip(file), await payloadOf(file)), 'no trailer: reads');
  await assert.rejects(() => unwrapVltrgzip(withTrailer));
  await assert.rejects(() => patchPrjBlob(withTrailer, { projectBpm: 130 }), (e) => e instanceof Sp16BpmEditError && e.code === 'BAD_SOURCE');
});

test('T2 today: the TLV path does not read a bare tree and rewraps with a fresh zlib stream', async () => {
  const bare = await fullTemplateProject({ wrap: false });
  await assert.rejects(() => unwrapVltrgzip(bare), /vltrgzip/);
  const payload = await payloadOf(await fullTemplateProject());
  const original = levelOneFile(payload);
  const rewrapped = await wrapVltrgzip(await unwrapVltrgzip(original));
  assert.ok(same(await payloadOf(rewrapped), payload), 'payload survives');
  assert.ok(!same(rewrapped, original), 'but the file bytes change (new zlib header and stream)');
  const meta = (await unwrapContainer(original, { inflate: nodeInflate })).meta;
  assert.ok(same(await wrapContainer(payload, { deflate: nodeDeflate, meta }), original), 'the ember path re-emits the original stream');
});

// ── T10 ──────────────────────────────────────────────────────────────────

const LEGACY_RECORD = 112;
const legacySteps = () => {
  const raw = new Uint8Array(16 * 64 * LEGACY_RECORD);
  const view = new DataView(raw.buffer);
  const put = (track, step, body) => {
    const o = (track * 64 + step) * LEGACY_RECORD;
    view.setInt32(o, track, true);
    view.setInt32(o + 4, step, true);
    raw[o + 8] = body;
  };
  put(0, 0, 0); // slot 0 with an all-zero body is indistinguishable from an empty record: not a hit
  put(0, 3, 1);
  put(2, 5, 1);
  return raw;
};
const legacyProject = async () => {
  const root = parse(await buildProject({ wrap: false, scenes: [{ name: 'Fixture legacy', patterns: [{ index: 0, length: 16 }] }] }));
  setVar(root, 'ProjectData/SceneData0/PatternData0', 'Steps', V.binary(zlib.deflateSync(legacySteps())));
  return wrapContainer(serialize(root), { deflate: nodeDeflate });
};

test('T10 a legacy 112-byte pattern is read as legacy: coordinates only, flagged, with a warning', async () => {
  const result = await readSp16File(await legacyProject(), 'legacy.prj');
  const pattern = result.scenes[0].patterns[0];
  assert.equal(pattern.legacy, true);
  assert.deepEqual(pattern.events, [{ trackIndex: 0, stepIndex: 3 }, { trackIndex: 2, stepIndex: 5 }]);
  assert.ok(result.warnings.some((w) => /legacy 112-byte/.test(w)));
});

test('T10 a legacy pattern is refused by the edit path (UNSUPPORTED) and the file is not rewritten', async () => {
  const blob = await legacyProject();
  const edit = [{ op: 'step', scene: 0, pattern: 0, track: 1, step: 1, on: true }];
  await assert.rejects(() => editProjectPayload(blob, edit, io), (e) => e.code === 'UNSUPPORTED' && /legacy/.test(e.message));
});

const projectWithSteps = async (bytes) => {
  const root = parse(await buildProject({ wrap: false, scenes: [{ name: 'Fixture big', patterns: [{ index: 0, length: 16 }] }] }));
  setVar(root, 'ProjectData/SceneData0/PatternData0', 'Steps', V.binary(bytes));
  return serialize(root);
};
const OVER_64K = 64 * 1024 + 1;

test('T10 today: parseTlv throws on a leaf over 64 KiB (3-byte size marker) while ember reads it', async () => {
  const data = Uint8Array.from({ length: OVER_64K }, (_, i) => i & 255);
  const bytes = await projectWithSteps(data);
  assert.throws(() => parseTlv(bytes), /unexpected field marker 0x3/);
  const steps = parse(bytes).children[0].children.find((c) => c.type === 'PatternData0').props.find((p) => p.name === 'Steps');
  assert.equal(steps.var.type, 'binary');
  assert.ok(same(steps.var.value, data));
  assert.ok(same(serialize(parse(bytes)), bytes));
});

test('T10 a leaf of exactly 64 KiB minus its type byte (largest 2-byte size) is read by both parsers', async () => {
  const data = new Uint8Array(0xffff - 1).fill(7); // size field counts type byte + payload
  const bytes = await projectWithSteps(data);
  assertAgree(bytes, parse(bytes), parseTlv(bytes));
});

test('T10 today: the BPM edit (TLV path) refuses a project holding a leaf over 64 KiB, the pattern edit (ember path) opens it', async () => {
  const bytes = await projectWithSteps(new Uint8Array(OVER_64K));
  const file = await wrapContainer(bytes, { deflate: nodeDeflate });
  await assert.rejects(() => patchPrjBlob(file, { projectBpm: 130 }), (e) => e instanceof Sp16BpmEditError && e.code === 'BAD_SOURCE');
  const out = await editProjectPayload(file, [], io);
  assert.equal(out.changed, false);
});
