// Shared byte, compression, name, WAV and TLV helpers (sp16-bytes, compress, sp16-names, wav-info, sp16-tlv, sp16-edit-error).
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  asciiLatin1, asciiStrict, asciiTruncating, concat, digestHex, keyedBytes, latin1, sameBytes, sameBytesOrMissing, sha256Hex, toHex,
} from '../sp16-bytes.js';
import { deflateRaw, deflateZlib, inflateRaw, inflateZlib } from '../compress.js';
import { cleanProjectName, stripExt, stripProjectExt } from '../sp16-names.js';
import { wavDataBytes, wavDataBytesLenient, wavFramesStereo16, wavInfo } from '../wav-info.js';
import {
  applyPatches, encodeBoolField, encodeDoubleField, encodeIntField, encodeStringField, findContainer, findLeaf, keyBytes, parseTlv,
} from '../sp16-tlv.js';
import { Sp16BpmEditError, Sp16CapacityError, Sp16PatternEditError, bad, isInt } from '../sp16-edit-error.js';

const u8 = (...n) => Uint8Array.from(n);

test('concat, hex, latin1 and sameBytes', () => {
  assert.deepEqual([...concat([u8(1, 2), u8(), u8(3)])], [1, 2, 3]);
  assert.equal(toHex(u8(0, 15, 255)), '000fff');
  assert.equal(latin1(u8(0x41, 0xe9, 0x80)), 'A\u00e9\u0080');
  assert.ok(sameBytes(u8(1, 2), u8(1, 2)));
  assert.ok(!sameBytes(u8(1, 2), u8(1, 3)));
  assert.ok(!sameBytes(u8(1), u8(1, 2)));
  assert.ok(sameBytesOrMissing(u8(1), u8(1)));
  assert.ok(!sameBytesOrMissing(undefined, u8(1)));
  assert.ok(!sameBytesOrMissing(u8(1), null));
});

test('the three ascii encoders keep their own policies', () => {
  assert.deepEqual([...asciiStrict('Ab')], [65, 98]);
  assert.throws(() => asciiStrict('\u00e9'), /non-ASCII character in SP-16 name/);
  assert.deepEqual([...asciiLatin1('A\u00e9')], [65, 0xe9]);
  assert.throws(() => asciiLatin1('\u20ac'), /non-latin1 character in SP-16 field/);
  assert.deepEqual([...asciiLatin1(null)], []);
  assert.deepEqual([...asciiTruncating('A\u20ac')], [65, 0xac], 'low byte, never throws');
  assert.deepEqual([...asciiTruncating(12)], [49, 50]);
  assert.deepEqual([...keyedBytes('ab')], [97, 98, 0]);
  assert.deepEqual([...keyBytes('ab')], [97, 98, 0]);
});

test('digests: known SHA-1 and SHA-256 of "abc"', async () => {
  const abc = u8(97, 98, 99);
  assert.equal(await digestHex('SHA-1', abc), 'a9993e364706816aba3e25717850c26c9cd0d89d');
  assert.equal(await sha256Hex(abc), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
});

test('compress round-trips raw and zlib streams, including a subarray view', async () => {
  const data = Uint8Array.from({ length: 5000 }, (_, i) => (i * 7) & 0xff);
  assert.deepEqual(await inflateRaw(await deflateRaw(data)), data);
  assert.deepEqual(await inflateZlib(await deflateZlib(data)), data);
  const z = await deflateZlib(data);
  assert.equal(z[0], 0x78, 'zlib header');
  const padded = concat([u8(9, 9), data]);
  assert.deepEqual(await inflateZlib(await deflateZlib(padded.subarray(2))), data);
});

test('name helpers', () => {
  assert.equal(stripProjectExt('C:\\x\\My Set.tpkg'), 'My Set');
  assert.equal(stripProjectExt('a/b.PRJ'), 'b');
  assert.equal(stripProjectExt('song.wav'), 'song.wav');
  assert.equal(stripProjectExt(undefined), '');
  assert.equal(stripExt('dir/song.v2.tpkg'), 'dir/song.v2');
  assert.equal(stripExt('noext'), 'noext');
  assert.equal(cleanProjectName('  Caf\u00e9 \u2013 Mix!! ', 'song'), 'Cafe Mix');
  assert.equal(cleanProjectName('***', 'Master'), 'Master');
  assert.equal(cleanProjectName('x'.repeat(100), 'q').length <= 100, true);
});

function wavFile({ rate = 44100, ch = 2, bits = 16, data = 8, extra = [], dataSize } = {}) {
  const fmt = new Uint8Array(16);
  const dv = new DataView(fmt.buffer);
  dv.setUint16(0, 1, true); dv.setUint16(2, ch, true); dv.setUint32(4, rate, true); dv.setUint32(8, rate * ch * bits / 8, true); dv.setUint16(12, ch * bits / 8, true); dv.setUint16(14, bits, true);
  const chunk = (id, body, size = body.length) => {
    const head = new Uint8Array(8);
    head.set([...id].map((c) => c.charCodeAt(0)), 0);
    new DataView(head.buffer).setUint32(4, size, true);
    return concat([head, body, body.length & 1 ? u8(0) : u8()]);
  };
  const body = concat([Uint8Array.from([...'WAVE'].map((c) => c.charCodeAt(0))), chunk('fmt ', fmt), ...extra, chunk('data', new Uint8Array(data), dataSize)]);
  const head = new Uint8Array(8);
  head.set([...'RIFF'].map((c) => c.charCodeAt(0)), 0);
  new DataView(head.buffer).setUint32(4, body.length, true);
  return concat([head, body]);
}

test('wavInfo reads frames, rate and bits, clamps the data size, and returns null for non-WAV', () => {
  assert.deepEqual(wavInfo(wavFile({ data: 40 })), { frames: 10, rate: 44100, bits: 16 });
  assert.deepEqual(wavInfo(wavFile({ rate: 48000, ch: 1, bits: 24, data: 30 })), { frames: 10, rate: 48000, bits: 24 });
  assert.deepEqual(wavInfo(wavFile({ data: 8, dataSize: 4000 })), { frames: 2, rate: 44100, bits: 16 }, 'size larger than the file is clamped');
  assert.equal(wavInfo(new Uint8Array(60)), null);
  assert.equal(wavInfo(null), null);
  assert.equal(wavInfo(wavFile({ rate: 0 })), null);
});

test('wavDataBytes and wavFramesStereo16 throw; the lenient form returns a byte count', () => {
  const w = wavFile({ data: 40 });
  assert.equal(wavDataBytes(w), 40);
  assert.equal(wavFramesStereo16(w), 10);
  assert.equal(wavDataBytesLenient(w), 40);
  assert.equal(wavDataBytesLenient(wavFile({ data: 8, dataSize: 4000 })), wavFile({ data: 8, dataSize: 4000 }).length, 'clamped to the file length');
  assert.throws(() => wavDataBytes(new Uint8Array(60)), /not a RIFF\/WAVE/);
  assert.throws(() => wavFramesStereo16(w.subarray(0, 30)), /not a RIFF\/WAVE/, '44-byte minimum');
  assert.throws(() => wavDataBytes(w.subarray(0, 40)), /no data chunk/);
});

test('TLV encoders, parser and patch splice agree', () => {
  const doc = concat([
    keyBytes('Root'), u8(0x01, 0x03),
    keyBytes('n'), encodeIntField(-5),
    keyBytes('d'), encodeDoubleField(1.5),
    keyBytes('s'), encodeStringField('hi'),
    u8(0x01, 0x01), keyBytes('Kid'), u8(0x01, 0x01), keyBytes('b'), encodeBoolField(true), u8(0x00),
  ]);
  const root = parseTlv(doc);
  assert.equal(root.key, 'Root');
  assert.equal(root.leafByKey.get('n').value, -5);
  assert.equal(root.leafByKey.get('d').value, 1.5);
  assert.equal(root.leafByKey.get('s').value, 'hi');
  assert.equal(findContainer(root, 'Kid').leafByKey.get('b').value, true);
  assert.equal(findLeaf(root, 'b').value, true);
  assert.equal(findLeaf(root, 'zzz'), null);
  const n = root.leafByKey.get('n');
  assert.deepEqual(doc.subarray(n.fieldStart, n.end), encodeIntField(-5), 'an encoded field is exactly its parsed range');
  const patched = applyPatches(doc, [{ start: n.fieldStart, end: n.end, bytes: encodeIntField(7) }]);
  assert.equal(parseTlv(patched).leafByKey.get('n').value, 7);
  assert.throws(() => applyPatches(doc, [{ start: 3, end: 8, bytes: u8() }, { start: 5, end: 9, bytes: u8() }]), /overlapping/);
  assert.throws(() => parseTlv(concat([doc, u8(1)])), /consumed/);
  assert.throws(() => encodeStringField('x'.repeat(300)), /too long/);
});

test('edit-error helpers', () => {
  assert.ok(isInt(3, 0, 3));
  assert.ok(!isInt(4, 0, 3));
  assert.ok(!isInt(1.5, 0, 3));
  const e = bad('nope');
  assert.ok(e instanceof Sp16PatternEditError);
  assert.equal(e.code, 'BAD_EDIT');
  const b = new Sp16BpmEditError('BAD_SOURCE', 'x');
  assert.deepEqual([b.name, b.code], ['Sp16BpmEditError', 'BAD_SOURCE']);
});

test('Sp16CapacityError carries needed/limits for the compiler and detail for the writer, each only when given', () => {
  const compiler = new Sp16CapacityError('m', { pads: 20 }, { pads: 16 });
  assert.deepEqual([compiler.needed, compiler.limits, 'detail' in compiler], [{ pads: 20 }, { pads: 16 }, false]);
  const writer = new Sp16CapacityError('m', undefined, undefined, { need: 1 });
  assert.deepEqual([writer.detail, 'needed' in writer, 'limits' in writer], [{ need: 1 }, false, false]);
  assert.equal(compiler.name, 'Sp16CapacityError');
  assert.ok(compiler instanceof Error);
});
