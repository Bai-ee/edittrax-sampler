import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import zlib from 'node:zlib';
import { encodeWavPcm16 } from '../wav-encode.js';
import { buildProject } from './fixtures/ember-project-builder.js';
import { syntheticSceneTemplate } from './fixtures/synthetic-template.js';
import {
  SCN_ADJUNCT_BYTES, SCN_MAX_PADS,
  encodeIntField, encodeDoubleField, encodeBoolField, encodeStringField,
  parseTlv, findLeaf, applyPatches, readSceneShape,
  buildUidSpid, buildSampleAdjunct, buildScnBytes, buildScnZip,
  wrapVltrgzip, unwrapVltrgzip, fetchScnSceneTemplate,
} from '../sp16-scn-writer.js';

// Everything else runs on a synthetic blank scene built with the vendored codec; no third-party project or scene is read.
const TEMPLATE = Buffer.from(await syntheticSceneTemplate());

const hex = (bytes) => Buffer.from(bytes).toString('hex');

// ── Test-local zip reader ────────────────────────────────────────────────
// Deliberately independent of `buildScnZip` (a shared helper would let one bug
// hide another) and deliberately node's own zlib, so "we wrote a real zlib
// stream" is checked by something other than the CompressionStream that wrote it.
function readZip(bytes) {
  const buf = Buffer.from(bytes);
  let eocd = -1;
  for (let i = buf.length - 22; i >= 0; i -= 1) {
    if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  }
  assert.ok(eocd >= 0, 'zip has an end-of-central-directory record');
  const count = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  const entries = [];
  for (let i = 0; i < count; i += 1) {
    assert.equal(buf.readUInt32LE(p), 0x02014b50);
    const method = buf.readUInt16LE(p + 10);
    const crc = buf.readUInt32LE(p + 16);
    const compressedSize = buf.readUInt32LE(p + 20);
    const size = buf.readUInt32LE(p + 24);
    const nameLen = buf.readUInt16LE(p + 28);
    const extraLen = buf.readUInt16LE(p + 30);
    const commentLen = buf.readUInt16LE(p + 32);
    const localOffset = buf.readUInt32LE(p + 42);
    const name = buf.subarray(p + 46, p + 46 + nameLen).toString('latin1');
    assert.equal(buf.readUInt32LE(localOffset), 0x04034b50, `${name} has a local header`);
    const start = localOffset + 30 + buf.readUInt16LE(localOffset + 26) + buf.readUInt16LE(localOffset + 28);
    const raw = buf.subarray(start, start + compressedSize);
    const data = method === 8 ? zlib.inflateRawSync(raw) : Buffer.from(raw);
    assert.equal(data.length, size, `${name} inflates to its recorded size`);
    assert.equal(zlib.crc32 ? zlib.crc32(data) : crc, crc, `${name} crc matches`);
    entries.push({ name, method, size, data });
    p += 46 + nameLen + extraLen + commentLen;
  }
  return entries;
}

function unzipMember(entries, name) {
  const entry = entries.find((e) => e.name === name);
  assert.ok(entry, `zip contains ${name}`);
  return entry;
}

function inflateBlob(bytes) {
  assert.equal(Buffer.from(bytes.subarray(0, 8)).toString('ascii'), 'vltrgzip');
  return zlib.inflateSync(Buffer.from(bytes.subarray(8)));
}

/** Flattens a parsed tree into `path -> node` so two documents can be compared field by field. */
function flatten(node, prefix = '', out = new Map()) {
  const path = prefix ? `${prefix}.${node.key}` : node.key;
  node.leaves.forEach((leaf) => out.set(`${path}.${leaf.key}`, leaf));
  node.containers.forEach((child) => flatten(child, path, out));
  return out;
}

function fakeWav({ frames, channels = 2, sampleRate = 44100 }) {
  const channelData = Array.from({ length: channels }, () => {
    const ch = new Float32Array(frames);
    for (let i = 0; i < frames; i += 1) ch[i] = Math.sin(i / 12) * 0.5;
    return ch;
  });
  return encodeWavPcm16({ channelData, sampleRate });
}

// ── Field encoders ───────────────────────────────────────────────────────

test('field encoders emit the SP-16 TLV byte patterns', () => {
  assert.equal(hex(encodeIntField(68)), '010501' + '44000000');
  assert.equal(hex(encodeIntField(-1)), '010501' + 'ffffffff');
  assert.equal(hex(encodeDoubleField(0.25)), '010904' + '000000000000d03f');
  assert.equal(hex(encodeBoolField(true)), '010102');
  assert.equal(hex(encodeBoolField(false)), '010103');
  // len = type byte + "MT" + NUL
  assert.equal(hex(encodeStringField('MT')), '0104' + '05' + '4d54' + '00');
  assert.equal(hex(encodeStringField('')), '0102' + '05' + '00');
});

test('encodeStringField refuses a string that overruns the one-byte length', () => {
  assert.throws(() => encodeStringField('x'.repeat(254)), /string too long/);
});

// ── Parser ───────────────────────────────────────────────────────────────

test('parseTlv consumes the shipped scene template exactly', () => {
  const scene = inflateBlob(TEMPLATE);
  const root = parseTlv(scene);
  assert.equal(root.key, 'ProjectData');
  assert.equal(root.end, scene.length);
  assert.equal(typeof findLeaf(root, 'projectBpm').value, 'number');
});

test('parseTlv rejects a truncated document rather than half-parsing it', () => {
  const scene = inflateBlob(TEMPLATE);
  assert.throws(() => parseTlv(scene.subarray(0, scene.length - 40)), /consumed|overruns|unterminated/);
});

test('parseTlv keeps an entire long compressed field and the following Length key', () => {
  // An independently encoded field: len16 counts the type and compressed
  // payload, preserving the complete zlib trailer before the next key.
  const source = Buffer.from(Array.from({ length: 512 }, (_, i) => (i * 73 + (i >>> 3)) & 0xff));
  const compressed = zlib.deflateSync(source, { level: 0 });
  assert.ok(compressed.length > 255, 'the fixture exercises a long field');
  const header = Buffer.alloc(4);
  header[0] = 0x02;
  header.writeUInt16LE(1 + compressed.length, 1);
  header[3] = 0x08;
  const bytes = Buffer.concat([
    Buffer.from('PatternData0\0\x01\x02Steps\0', 'latin1'), header, compressed,
    Buffer.from('Length\0', 'latin1'), encodeIntField(16), Buffer.from([0]),
  ]);
  const pattern = parseTlv(bytes);
  assert.deepEqual(pattern.leaves.map((leaf) => leaf.key), ['Steps', 'Length']);
  assert.equal(pattern.leafByKey.get('Length').value, 16);
  const steps = pattern.leafByKey.get('Steps');
  assert.deepEqual(zlib.inflateSync(bytes.subarray(steps.valueStart, steps.end)), source);
});

function assertNativePatterns(bytes, { count, leafKeys, lengths }) {
  const root = parseTlv(bytes);
  const patterns = root.containers
    .filter((node) => /^SceneData\d+$/.test(node.key))
    .flatMap((scene) => scene.containers.filter((node) => /^PatternData\d+$/.test(node.key)));
  assert.equal(patterns.length, count);
  for (const pattern of patterns) {
    assert.deepEqual(pattern.leaves.map((leaf) => leaf.key), leafKeys);
    assert.ok(lengths.includes(pattern.leafByKey.get('Length').value), `${pattern.key} has a native step count`);
    const steps = pattern.leafByKey.get('Steps');
    assert.equal(steps.type, 0x08);
    const decoded = zlib.inflateSync(bytes.subarray(steps.valueStart, steps.end));
    assert.equal(decoded.length, 16 * 64 * 152, `${pattern.key} decompresses all sixteen tracks`);
  }
}

// Synthetic projects: a pattern's Steps field and the Length key that follows it must both survive the parser.
const patternsOf = (scenes) => scenes.map((scene, slot) => ({ slot, patterns: scene }));
const pat = (index, length, extra = {}) => ({ index, length, steps: [{ track: 0, step: 0 }], ...extra });

test('parseTlv preserves and inflates every Steps field (mute/solo flags kept)', async () => {
  const project = await buildProject({ scenes: patternsOf([[0, 1, 2, 3, 4].map((i) => pat(i, 16, { trackMutes: [], trackSolos: [] }))]) });
  assertNativePatterns(zlib.inflateSync(project.subarray(8)), {
    count: 5, leafKeys: ['Steps', 'Length', 'TrackMutes', 'TrackSolos'], lengths: [16],
  });
});

test('parseTlv preserves Length and inflates every pattern of a multi-scene project', async () => {
  const lengths = [16, 32, 64];
  const scenes = patternsOf([0, 1, 2].map(() => [0, 1, 2, 3].map((i) => pat(i, lengths[i % 3]))));
  const project = await buildProject({ scenes });
  assertNativePatterns(zlib.inflateSync(project.subarray(8)), { count: 12, leafKeys: ['Steps', 'Length'], lengths });
});

// The template is what EVERY export carries. A template with recorded patterns
// ships a sequence the user never wrote, so this is the guard on swapping it:
// 16 TrackData + SendFx + MasterFx + RoutingData, and nothing else.
// Both the synthetic template and the shipped file must have that shape.
for (const [label, bytes] of [['synthetic', TEMPLATE]]) test(`the ${label} template is a BLANK scene — no patterns`, () => {
  const shape = readSceneShape(parseTlv(inflateBlob(bytes)));
  assert.equal(shape.patternCount, 0, 'template carries recorded patterns');
  assert.equal(shape.scene.containers.length, 19);
  assert.deepEqual(
    shape.scene.containers.slice(SCN_MAX_PADS).map((c) => c.key),
    ['SendFx', 'MasterFx', 'RoutingData'],
  );
});

for (const [label, bytes] of [['synthetic', TEMPLATE]]) test(`the ${label} template has one scene and sixteen tracks`, () => {
  const shape = readSceneShape(parseTlv(inflateBlob(bytes)));
  assert.match(shape.scene.key, /^SceneData\d*$/);
  assert.equal(shape.tracks.length, SCN_MAX_PADS);
  shape.tracks.forEach((track, i) => {
    assert.equal(track.key, `TrackData${i}`);
    assert.ok(track.containerByKey.get('PlaybackData'), `TrackData${i} has PlaybackData`);
    assert.ok(track.leafByKey.get('colourIndex'), `TrackData${i} has colourIndex`);
  });
});

// ── Patching ─────────────────────────────────────────────────────────────

test('applyPatches splices in order and leaves every other byte untouched', () => {
  const src = new Uint8Array([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
  const out = applyPatches(src, [
    { start: 6, end: 8, bytes: new Uint8Array([0xbb]) },          // shorter
    { start: 2, end: 3, bytes: new Uint8Array([0xaa, 0xaa]) },    // longer
  ]);
  assert.equal(hex(out), '0001' + 'aaaa' + '030405' + 'bb' + '0809');
});

test('applyPatches rejects overlapping edits', () => {
  const src = new Uint8Array(10);
  assert.throws(
    () => applyPatches(src, [{ start: 2, end: 6, bytes: new Uint8Array(1) }, { start: 4, end: 8, bytes: new Uint8Array(1) }]),
    /overlapping/,
  );
});

// ── Generated members ────────────────────────────────────────────────────

test('buildSampleAdjunct is 68 bytes and re-parses to its inputs', () => {
  const bytes = buildSampleAdjunct({ bar: 4, bpm: 128.5, sampleNum: 172_800 });
  assert.equal(bytes.length, SCN_ADJUNCT_BYTES);
  const root = parseTlv(bytes);
  assert.equal(root.key, 'SampleAdjunctData');
  assert.equal(root.leafByKey.get('bar').value, 4);
  assert.equal(root.leafByKey.get('bpm').value, 128.5);
  assert.equal(root.leafByKey.get('sampleNum').value, 172_800);
});

test('buildUidSpid emits sixteen SourceId records in pad order and re-parses', () => {
  const records = new Array(SCN_MAX_PADS).fill(null);
  records[0] = { size: 106_856, adjunctSize: 68, url: '$Int0/%Smp/[Imported]/demo/a.wav' };
  records[3] = { size: 512, adjunctSize: 68, url: '$Int0/%Smp/[Imported]/demo/b.wav' };
  const root = parseTlv(buildUidSpid(records));
  assert.equal(root.key, 'ScenePackId');
  assert.equal(root.containers.length, SCN_MAX_PADS);
  root.containers.forEach((rec, i) => {
    assert.equal(rec.key, `SourceId${i}`);
    const expected = records[i];
    assert.equal(rec.leafByKey.get('size').value, expected ? expected.size : 0);
    assert.equal(rec.leafByKey.get('adjunctSize').value, expected ? 68 : 0);
    assert.equal(rec.leafByKey.get('url').value, expected ? expected.url : '');
  });
});

// ── vltrgzip ─────────────────────────────────────────────────────────────

test('wrapVltrgzip round-trips through unwrapVltrgzip and reads as zlib', async () => {
  const payload = new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8, 9]);
  const wrapped = await wrapVltrgzip(payload);
  assert.equal(Buffer.from(wrapped.subarray(0, 8)).toString('ascii'), 'vltrgzip');
  assert.equal(hex(zlib.inflateSync(Buffer.from(wrapped.subarray(8)))), hex(payload));
  assert.equal(hex(await unwrapVltrgzip(wrapped)), hex(payload));
});

test('unwrapVltrgzip rejects bytes without the header', async () => {
  await assert.rejects(() => unwrapVltrgzip(new Uint8Array(32)), /vltrgzip/);
});

// ── Template fetch ───────────────────────────────────────────────────────

test('fetchScnSceneTemplate surfaces a missing template instead of exporting a broken scene', async () => {
  await assert.rejects(
    () => fetchScnSceneTemplate({ fetchImpl: async () => ({ ok: false, status: 404 }) }),
    /template unavailable \(404\)/,
  );
  await assert.rejects(
    () => fetchScnSceneTemplate({ fetchImpl: async () => ({ ok: true, arrayBuffer: async () => new ArrayBuffer(0) }) }),
    /template is empty/,
  );
});

// ── Zip ──────────────────────────────────────────────────────────────────

test('buildScnZip stores and deflates per member', async () => {
  const stored = new Uint8Array([1, 2, 3]);
  const raw = new Uint8Array(2048).fill(7);
  const deflated = new Uint8Array(zlib.deflateRawSync(Buffer.from(raw)));
  const entries = readZip(buildScnZip([
    { name: 'uid.spid', data: stored },
    { name: 'a.wav', data: raw, deflated },
  ]));
  assert.deepEqual(entries.map((e) => e.name), ['uid.spid', 'a.wav']);
  assert.equal(entries[0].method, 0);
  assert.equal(entries[1].method, 8);
  assert.equal(hex(entries[1].data), hex(raw));
});

// ── Integration ──────────────────────────────────────────────────────────

const PADS = [
  { padIndex: 0, filename: 'demo-pad01-loop01.wav', frames: 88_200, bpm: 120, colourIndex: 0 },
  { padIndex: 5, filename: 'demo-pad06-loop02.wav', frames: 44_100, bpm: 120, colourIndex: 5 },
  { padIndex: 15, filename: 'demo-pad16-loop03.wav', frames: 22_050, bpm: 120, colourIndex: 15 },
].map((pad) => ({ ...pad, wavBytes: fakeWav({ frames: pad.frames }) }));

async function buildFixture(overrides = {}) {
  return buildScnBytes({
    templateBytes: new Uint8Array(TEMPLATE),
    sceneName: 'FAKE DEMO',
    projectBpm: 120,
    barsPerLoop: 4,
    pads: PADS,
    ...overrides,
  });
}

test('buildScnBytes produces a readable .scn with the specimen member layout', async () => {
  const built = await buildFixture();
  assert.equal(built.filename, 'FAKE DEMO.scn');

  const entries = readZip(built.bytes);
  assert.deepEqual(entries.map((e) => e.name), [
    '# FAKE DEMO.prj',
    'uid.spid',
    'demo-pad01-loop01.wav', 'demo-pad01-loop01.wav.dat',
    'demo-pad06-loop02.wav', 'demo-pad06-loop02.wav.dat',
    'demo-pad16-loop03.wav', 'demo-pad16-loop03.wav.dat',
  ]);
  // The unit's own export stores the two blobs and deflates the samples.
  assert.equal(unzipMember(entries, '# FAKE DEMO.prj').method, 0);
  assert.equal(unzipMember(entries, 'uid.spid').method, 0);
  assert.equal(unzipMember(entries, 'demo-pad01-loop01.wav').method, 8);
  assert.equal(unzipMember(entries, 'demo-pad01-loop01.wav.dat').method, 8);
});

test('every bundled WAV survives the round trip byte for byte', async () => {
  const entries = readZip((await buildFixture()).bytes);
  PADS.forEach((pad) => {
    assert.equal(hex(unzipMember(entries, pad.filename).data), hex(pad.wavBytes));
  });
});

test('the scene blob points at the zip members and carries the pad contract', async () => {
  const entries = readZip((await buildFixture()).bytes);
  const scene = parseTlv(inflateBlob(unzipMember(entries, '# FAKE DEMO.prj').data));
  const shape = readSceneShape(scene);
  const memberNames = new Set(entries.map((e) => e.name));

  assert.equal(shape.scene.leafByKey.get('name').value, 'FAKE DEMO');
  assert.equal(shape.scene.leafByKey.get('bpm').value, 120);

  const assigned = new Map(PADS.map((p) => [p.padIndex, p]));
  shape.tracks.forEach((track, i) => {
    const playback = track.containerByKey.get('PlaybackData');
    const url = playback.leafByKey.get('audioSourceUrl').value;
    const pad = assigned.get(i);
    assert.equal(track.leafByKey.get('trackMode').value, 'Sample');
    assert.equal(track.leafByKey.get('triggerMode').value, 'OneShot');
    assert.equal(playback.leafByKey.get('pitchCent').value, 0);
    assert.equal(playback.leafByKey.get('bReverse').value, false);
    assert.equal(playback.leafByKey.get('startSample').value, 0);
    if (pad) {
      assert.equal(url, `$Int0/%Tmp/${pad.filename}`);
      assert.ok(memberNames.has(url.split('/').pop()), `pad ${i + 1} url resolves to a zip member`);
      assert.equal(playback.leafByKey.get('lengthSample').value, pad.frames);
      assert.equal(playback.leafByKey.get('bLoop').value, true);
      assert.equal(playback.leafByKey.get('stretchMode').value, 'MT');
      assert.equal(track.leafByKey.get('colourIndex').value, pad.colourIndex);
    } else {
      assert.equal(url, '');
      assert.equal(playback.leafByKey.get('lengthSample').value, 0);
      assert.equal(playback.leafByKey.get('bLoop').value, false);
      assert.equal(playback.leafByKey.get('stretchMode').value, 'Off');
    }
  });
});

test('uid.spid sizes match the bundled members exactly', async () => {
  const entries = readZip((await buildFixture()).bytes);
  const uid = parseTlv(inflateBlob(unzipMember(entries, 'uid.spid').data));
  const assigned = new Map(PADS.map((p) => [p.padIndex, p]));
  assert.equal(uid.containers.length, SCN_MAX_PADS);
  uid.containers.forEach((rec, i) => {
    const pad = assigned.get(i);
    const size = rec.leafByKey.get('size').value;
    const url = rec.leafByKey.get('url').value;
    if (!pad) {
      assert.equal(size, 0);
      assert.equal(rec.leafByKey.get('adjunctSize').value, 0);
      assert.equal(url, '');
      return;
    }
    assert.equal(size, unzipMember(entries, pad.filename).data.length);
    assert.equal(rec.leafByKey.get('adjunctSize').value, SCN_ADJUNCT_BYTES);
    assert.equal(url, `$Int0/%Smp/[Imported]/FAKE DEMO/${pad.filename}`);
  });
});

test('each .dat sidecar carries the real bar / bpm / frame count', async () => {
  const entries = readZip((await buildFixture()).bytes);
  PADS.forEach((pad) => {
    const dat = unzipMember(entries, `${pad.filename}.dat`);
    assert.equal(dat.size, SCN_ADJUNCT_BYTES);
    const root = parseTlv(dat.data);
    assert.equal(root.leafByKey.get('bar').value, 4);
    assert.equal(root.leafByKey.get('bpm').value, 120);
    assert.equal(root.leafByKey.get('sampleNum').value, pad.frames);
  });
});

test('only the intended fields differ from the template — structure and every other byte survive', async () => {
  const entries = readZip((await buildFixture()).bytes);
  const before = flatten(parseTlv(inflateBlob(TEMPLATE)));
  const after = flatten(parseTlv(inflateBlob(unzipMember(entries, '# FAKE DEMO.prj').data)));

  assert.deepEqual([...after.keys()], [...before.keys()], 'field set and order are unchanged');

  const WRITTEN = new Set([
    'name', 'bpm', 'trackMode', 'triggerMode', 'colourIndex', 'audioSourceUrl',
    'startSample', 'loopStartSample', 'lengthSample', 'bLoop', 'bReverse', 'pitchCent', 'stretchMode',
  ]);
  const changed = [];
  before.forEach((leaf, path) => {
    const other = after.get(path);
    const same = leaf.value === other.value && leaf.end - leaf.fieldStart === other.end - other.fieldStart;
    if (!same) changed.push(path);
  });
  changed.forEach((path) => {
    const key = path.split('.').pop();
    assert.ok(WRITTEN.has(key), `unexpected field changed: ${path}`);
  });
  // At least the scene name must have moved.
  assert.ok(changed.some((p) => p.endsWith('.name')), 'the scene name was written');
});

test('buildScnBytes rejects malformed pad input rather than emitting a broken scene', async () => {
  await assert.rejects(() => buildFixture({ sceneName: '  ' }), /scene name is required/);
  await assert.rejects(() => buildFixture({ projectBpm: 0 }), /scene BPM/);
  await assert.rejects(() => buildFixture({ barsPerLoop: 0 }), /bars-per-loop/);
  await assert.rejects(
    () => buildFixture({ pads: [{ ...PADS[0], padIndex: 16 }] }),
    /pad index out of range/,
  );
  await assert.rejects(
    () => buildFixture({ pads: [PADS[0], { ...PADS[1], padIndex: 0 }] }),
    /assigned twice/,
  );
  await assert.rejects(
    () => buildFixture({ pads: [{ ...PADS[0], frames: 0 }] }),
    /frame count/,
  );
  await assert.rejects(
    () => buildFixture({ pads: [{ ...PADS[0], wavBytes: new Uint8Array(0) }] }),
    /no WAV bytes/,
  );
});

// ── Generated export checked against its own parts ───────────────────────

const exported = async () => readZip((await buildFixture()).bytes);

test('generated uid.spid is rebuilt byte for byte from its own parsed records', async () => {
  const specimen = await exported();
  const uidBytes = inflateBlob(unzipMember(specimen, 'uid.spid').data);
  const parsed = parseTlv(uidBytes);
  const records = parsed.containers.map((rec) => ({
    size: rec.leafByKey.get('size').value,
    adjunctSize: rec.leafByKey.get('adjunctSize').value,
    url: rec.leafByKey.get('url').value,
  })).map((rec) => (rec.size || rec.url ? rec : null));
  assert.equal(hex(buildUidSpid(records)), hex(uidBytes));
});

test('generated .wav.dat is rebuilt byte for byte from its own parsed fields', async () => {
  const specimen = await exported();
  const sidecar = specimen.find((e) => e.name.endsWith('.wav.dat'));
  assert.ok(sidecar, 'the export bundles a .wav.dat');
  const parsed = parseTlv(sidecar.data);
  const ours = buildSampleAdjunct({
    bar: parsed.leafByKey.get('bar').value,
    bpm: parsed.leafByKey.get('bpm').value,
    sampleNum: parsed.leafByKey.get('sampleNum').value,
  });
  assert.equal(ours.length, sidecar.data.length);
  assert.equal(hex(ours), hex(sidecar.data));
});

test('uid.spid sizes match the bundled members', async () => {
  const specimen = await exported();
  const uid = parseTlv(inflateBlob(unzipMember(specimen, 'uid.spid').data));
  uid.containers.forEach((rec) => {
    const url = rec.leafByKey.get('url').value;
    if (!url) return;
    const member = specimen.find((e) => e.name === url.split('/').pop());
    assert.ok(member, `${url} resolves to a bundled member`);
    assert.equal(rec.leafByKey.get('size').value, member.data.length);
  });
});
