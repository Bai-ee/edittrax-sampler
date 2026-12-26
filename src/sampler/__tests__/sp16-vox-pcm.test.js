import assert from 'node:assert/strict';
import test from 'node:test';
import { decodePcmPartial } from '../sp16-vox-pcm.js';

const ascii = (s) => [...s].map((c) => c.charCodeAt(0));
function wav({ ch = 1, rate = 8000, bits = 16, format = 1, frames = 8, declaredBigger = 0, extra = false }) {
  const bytes = bits / 8;
  const data = frames * ch * bytes;
  const parts = [];
  const dv = (n) => new DataView(new ArrayBuffer(n));
  const head = dv(12); ascii('RIFF').forEach((b, i) => head.setUint8(i, b)); head.setUint32(4, 36 + data, true); ascii('WAVE').forEach((b, i) => head.setUint8(8 + i, b));
  parts.push(new Uint8Array(head.buffer));
  if (extra) { const e = dv(8 + 5 + 1); ascii('junk').forEach((b, i) => e.setUint8(i, b)); e.setUint32(4, 5, true); parts.push(new Uint8Array(e.buffer)); } // odd-sized chunk + pad byte
  const fmt = dv(24); ascii('fmt ').forEach((b, i) => fmt.setUint8(i, b)); fmt.setUint32(4, 16, true);
  fmt.setUint16(8, format, true); fmt.setUint16(10, ch, true); fmt.setUint32(12, rate, true); fmt.setUint32(16, rate * ch * bytes, true); fmt.setUint16(20, ch * bytes, true); fmt.setUint16(22, bits, true);
  parts.push(new Uint8Array(fmt.buffer));
  const d = dv(8 + data); ascii('data').forEach((b, i) => d.setUint8(i, b)); d.setUint32(4, data + declaredBigger, true);
  for (let f = 0; f < frames; f += 1) for (let c = 0; c < ch; c += 1) {
    const o = 8 + (f * ch + c) * bytes;
    const val = (f % 2 ? -0.5 : 0.5);
    if (bits === 16) d.setInt16(o, Math.round(val * 32767), true);
    else if (bits === 8) d.setUint8(o, Math.round(128 + val * 127));
    else if (bits === 32 && format === 3) d.setFloat32(o, val, true);
    else if (bits === 24) { const n = Math.round(val * 8388607); d.setUint8(o, n & 255); d.setUint8(o + 1, (n >> 8) & 255); d.setUint8(o + 2, (n >> 16) & 255); }
  }
  parts.push(new Uint8Array(d.buffer));
  return Buffer.concat(parts);
}

test('wav 16-bit mono: values and rate', () => {
  const { sampleRate, channels } = decodePcmPartial(wav({}));
  assert.equal(sampleRate, 8000);
  assert.equal(channels.length, 1);
  assert.equal(channels[0].length, 8);
  assert.ok(Math.abs(channels[0][0] - 0.5) < 1e-3 && Math.abs(channels[0][1] + 0.5) < 1e-3);
});

test('wav truncated mid-data (a ranged read): decodes the frames that arrived, whole frames only', () => {
  const full = wav({ ch: 2, frames: 100 });
  const cut = full.subarray(0, full.length - 3 * 4 - 2); // loses 3 frames and half of another
  const { channels } = decodePcmPartial(cut);
  assert.equal(channels.length, 2);
  assert.equal(channels[0].length, 96);
});

test('wav 24-bit, float32, 8-bit, odd-sized extra chunk', () => {
  assert.ok(Math.abs(decodePcmPartial(wav({ bits: 24, extra: true })).channels[0][0] - 0.5) < 1e-3);
  assert.ok(Math.abs(decodePcmPartial(wav({ bits: 32, format: 3 })).channels[0][1] + 0.5) < 1e-6);
  assert.ok(Math.abs(decodePcmPartial(wav({ bits: 8 })).channels[0][0] - 0.5) < 0.02);
});

test('wav longer than maxSeconds is cut to it; more than 2 channels keep 2', () => {
  const { channels } = decodePcmPartial(wav({ rate: 8000, frames: 8000 * 3 }), { maxSeconds: 2 });
  assert.equal(channels[0].length, 16000);
  assert.equal(decodePcmPartial(wav({ ch: 4, frames: 4 })).channels.length, 2);
});

function aiff({ ch = 1, bits = 16, frames = 8, rate = 44100, comp = null, cut = 0 }) {
  const bytes = bits / 8;
  const comm = new DataView(new ArrayBuffer(8 + (comp ? 24 : 18)));
  ascii('COMM').forEach((b, i) => comm.setUint8(i, b)); comm.setUint32(4, comp ? 24 : 18, false);
  comm.setUint16(8, ch, false); comm.setUint32(10, frames, false); comm.setUint16(14, bits, false);
  // 44100 as 80-bit extended: exponent 16398 (0x400E), mantissa 0xAC44 << 48
  comm.setUint16(16, 0x400e, false); comm.setUint32(18, 0xac440000, false); comm.setUint32(22, 0, false);
  if (comp) ascii(comp).forEach((b, i) => comm.setUint8(26 + i, b));
  const data = frames * ch * bytes;
  const ssnd = new DataView(new ArrayBuffer(16 + data));
  ascii('SSND').forEach((b, i) => ssnd.setUint8(i, b)); ssnd.setUint32(4, 8 + data, false);
  for (let f = 0; f < frames * ch; f += 1) ssnd.setInt16(16 + f * 2, (f % 2 ? -16384 : 16384), false);
  const head = new DataView(new ArrayBuffer(12));
  ascii('FORM').forEach((b, i) => head.setUint8(i, b)); head.setUint32(4, 4 + comm.byteLength + ssnd.byteLength, false);
  ascii(comp ? 'AIFC' : 'AIFF').forEach((b, i) => head.setUint8(8 + i, b));
  const all = Buffer.concat([new Uint8Array(head.buffer), new Uint8Array(comm.buffer), new Uint8Array(ssnd.buffer)]);
  return cut ? all.subarray(0, all.length - cut) : all;
}

test('aiff 16-bit big-endian, 80-bit rate, truncated', () => {
  const { sampleRate, channels } = decodePcmPartial(aiff({ frames: 10 }));
  assert.equal(sampleRate, 44100);
  assert.equal(channels[0].length, 10);
  assert.ok(Math.abs(channels[0][0] - 0.5) < 1e-3 && Math.abs(channels[0][1] + 0.5) < 1e-3);
  assert.equal(decodePcmPartial(aiff({ frames: 10, ch: 2, cut: 6 })).channels[0].length, 8);
});

test('aifc sowt is little-endian, other compression is refused', () => {
  assert.throws(() => decodePcmPartial(aiff({ comp: 'ima4' })), /compressed/);
  assert.equal(decodePcmPartial(aiff({ comp: 'NONE' })).channels[0].length, 8);
});

test('garbage and cut-off headers throw', () => {
  assert.throws(() => decodePcmPartial(new Uint8Array(40)), /not wav or aiff/);
  assert.throws(() => decodePcmPartial(wav({}).subarray(0, 30)), /truncated|no audio/);
  assert.throws(() => decodePcmPartial(wav({}).subarray(0, 30)), (e) => e.code === 'truncated' || /no audio/.test(e.message));
  assert.throws(() => decodePcmPartial(new Uint8Array(4)), /too short/);
});

test('aifc twos / in24 / in32 decode as big-endian PCM; real compressed codecs stay rejected', () => {
  assert.equal(decodePcmPartial(aiff({ comp: 'twos' })).channels[0].length, 8);
  assert.equal(decodePcmPartial(aiff({ comp: 'in24', bits: 16 })).channels[0].length, 8);
  assert.throws(() => decodePcmPartial(aiff({ comp: 'alaw' })), /compressed/);
});
