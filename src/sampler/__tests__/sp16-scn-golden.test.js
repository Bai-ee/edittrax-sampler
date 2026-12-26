// T5: golden bytes for buildScnBytes on the synthetic blank scene template (no third-party scene needed).
// Pins the member list, the stored/deflated methods, uid.spid (url + size per pad), the .dat sidecars and the whole-file hash.
// Pins today's output. A changed hash means the written bytes changed: confirm that was intended before updating a value.
// Hashes recorded with Node 24 zlib; if only SCN_BYTES moves on a Node upgrade while the member hashes hold, it is deflate output, not the writer.
import test from 'node:test';
import assert from 'node:assert/strict';
import zlib from 'node:zlib';
import { createHash } from 'node:crypto';
import { buildScnBytes, parseTlv, buildSampleAdjunct, SCN_ADJUNCT_BYTES } from '../sp16-scn-writer.js';
import { encodeWavPcm16 } from '../wav-encode.js';
import { syntheticSceneTemplate } from './fixtures/synthetic-template.js';

const sha = (b) => createHash('sha256').update(b).digest('hex');

const GOLD = {
  SCN_BYTES: 'c228661b09de0e2b0a6e03b81af80b40f108754c6b15fa8d173793af5b460b8a',
  SCENE_PRJ: 'cccdac35424c901d15fa1e69dd8e6b5bd05902b808c592854741403750a9b300',
  UID_SPID: 'b8df24115b5e48fae549c8b0388da34ddafdefcc06fb39615b460bdc6da1e8df',
  DAT_PAD1: 'b5dbcb97b76150fd47398302b33f8860d682c69549b3e38918b5b32b4d78c758',
  DAT_PAD6: '49a5cd664ddb943402cd090ab8836042e404ba46c5d81c9a0f47c4a6477aa9f4',
  DAT_PAD16: '2830cb1665009ba26004b215a386ebb08740007dc1e80eb4c456231e4adc9396',
};

function fakeWav(frames) {
  const ch = new Float32Array(frames);
  for (let i = 0; i < frames; i += 1) ch[i] = Math.sin(i / 12) * 0.5;
  return new Uint8Array(encodeWavPcm16({ channelData: [ch, ch], sampleRate: 44100 }));
}

const PADS = [
  { padIndex: 0, filename: 'fixture-pad01.wav', frames: 88_200, bpm: 120, colourIndex: 0 },
  { padIndex: 5, filename: 'fixture-pad06.wav', frames: 44_100, bpm: 120, colourIndex: 5 },
  { padIndex: 15, filename: 'fixture-pad16.wav', frames: 22_050, bpm: 120, colourIndex: 15 },
].map((pad) => ({ ...pad, wavBytes: fakeWav(pad.frames) }));

// Independent zip reader (node zlib), so the writer's own compressor is not what checks its output.
function readZip(bytes) {
  const buf = Buffer.from(bytes);
  let eocd = buf.length - 22; while (buf.readUInt32LE(eocd) !== 0x06054b50) eocd -= 1;
  let p = buf.readUInt32LE(eocd + 16);
  const entries = [];
  for (let i = 0; i < buf.readUInt16LE(eocd + 10); i += 1) {
    const method = buf.readUInt16LE(p + 10);
    const packed = buf.readUInt32LE(p + 20);
    const nameLen = buf.readUInt16LE(p + 28);
    const name = buf.subarray(p + 46, p + 46 + nameLen).toString('latin1');
    const local = buf.readUInt32LE(p + 42);
    const start = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
    const raw = buf.subarray(start, start + packed);
    entries.push({ name, method, data: method === 8 ? zlib.inflateRawSync(raw) : Buffer.from(raw) });
    p += 46 + nameLen + buf.readUInt16LE(p + 30) + buf.readUInt16LE(p + 32);
  }
  return entries;
}
const inflateBlob = (b) => zlib.inflateSync(b.subarray(8));

async function build() {
  return buildScnBytes({ templateBytes: await syntheticSceneTemplate(), sceneName: 'FIXTURE SCENE', projectBpm: 120, barsPerLoop: 4, pads: PADS });
}

test('T5: buildScnBytes member list, methods and filename', async () => {
  const built = await build();
  assert.equal(built.filename, 'FIXTURE SCENE.scn');
  assert.equal(built.patternCount, 0);
  const names = ['# FIXTURE SCENE.prj', 'uid.spid', 'fixture-pad01.wav', 'fixture-pad01.wav.dat', 'fixture-pad06.wav', 'fixture-pad06.wav.dat', 'fixture-pad16.wav', 'fixture-pad16.wav.dat'];
  assert.deepEqual(built.members, names);
  const entries = readZip(built.bytes);
  assert.deepEqual(entries.map((e) => e.name), names);
  assert.deepEqual(entries.map((e) => e.method), [0, 0, 8, 8, 8, 8, 8, 8]);
});

test('T5: uid.spid carries one record per assigned pad: size, adjunct size and install url', async () => {
  const entries = readZip((await build()).bytes);
  const uid = inflateBlob(entries.find((e) => e.name === 'uid.spid').data);
  const root = parseTlv(uid);
  assert.equal(root.key, 'ScenePackId');
  const sources = new Map(root.containers.map((c) => [c.key, c]));
  assert.equal(sources.size, 16);
  PADS.forEach((pad) => {
    const rec = sources.get(`SourceId${pad.padIndex}`);
    assert.equal(rec.leafByKey.get('size').value, pad.wavBytes.length);
    assert.equal(rec.leafByKey.get('adjunctSize').value, SCN_ADJUNCT_BYTES);
    assert.equal(rec.leafByKey.get('url').value, `$Int0/%Smp/[Imported]/FIXTURE SCENE/${pad.filename}`);
  });
  const empty = sources.get('SourceId1');
  assert.equal(empty.leafByKey.get('size').value, 0);
  assert.equal(empty.leafByKey.get('url').value, '');
});

test('T5: WAV members are the input bytes and .dat sidecars are the 68-byte adjunct', async () => {
  const entries = readZip((await build()).bytes);
  PADS.forEach((pad) => {
    assert.ok(Buffer.from(entries.find((e) => e.name === pad.filename).data).equals(Buffer.from(pad.wavBytes)), `${pad.filename} intact`);
    const dat = entries.find((e) => e.name === `${pad.filename}.dat`).data;
    assert.equal(dat.length, SCN_ADJUNCT_BYTES);
    assert.ok(dat.equals(Buffer.from(buildSampleAdjunct({ bar: 4, bpm: 120, sampleNum: pad.frames }))));
  });
  assert.equal(sha(entries.find((e) => e.name === 'fixture-pad01.wav.dat').data), GOLD.DAT_PAD1);
  assert.equal(sha(entries.find((e) => e.name === 'fixture-pad06.wav.dat').data), GOLD.DAT_PAD6);
  assert.equal(sha(entries.find((e) => e.name === 'fixture-pad16.wav.dat').data), GOLD.DAT_PAD16);
});

test('T5: golden hashes of the scene blob, uid.spid and the whole .scn', async () => {
  const built = await build();
  const entries = readZip(built.bytes);
  assert.equal(sha(inflateBlob(entries[0].data)), GOLD.SCENE_PRJ);
  assert.equal(sha(inflateBlob(entries[1].data)), GOLD.UID_SPID);
  assert.equal(sha(built.bytes), GOLD.SCN_BYTES);
  assert.equal(sha((await build()).bytes), sha(built.bytes), 'deterministic');
});
