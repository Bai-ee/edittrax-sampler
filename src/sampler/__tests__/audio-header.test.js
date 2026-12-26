import { test } from 'node:test';
import assert from 'node:assert/strict';
import { containerOf, chunksOf, fourCC } from '../audio-header.js';

const ascii = (s) => Array.from(s, (c) => c.charCodeAt(0));
const u32 = (n, little) => (little ? [n & 255, (n >> 8) & 255, (n >> 16) & 255, (n >>> 24) & 255] : [(n >>> 24) & 255, (n >> 16) & 255, (n >> 8) & 255, n & 255]);

function file(outer, inner, chunks, little) {
  const body = chunks.flatMap(([id, data]) => [...ascii(id), ...u32(data.length, little), ...data, ...(data.length & 1 ? [0] : [])]);
  return Uint8Array.from([...ascii(outer), ...u32(body.length + 4, little), ...ascii(inner), ...body]);
}

test('containerOf names the three accepted headers and refuses the rest', () => {
  assert.equal(containerOf(file('RIFF', 'WAVE', [], true)), 'wav');
  assert.equal(containerOf(file('FORM', 'AIFF', [], false)), 'aiff');
  assert.equal(containerOf(file('FORM', 'AIFC', [], false)), 'aiff');
  assert.equal(containerOf(file('RIFF', 'AVI ', [], true)), null);
  assert.equal(containerOf(new Uint8Array(4)), null);
});

test('chunksOf walks WAV chunks with odd-size padding', () => {
  const bytes = file('RIFF', 'WAVE', [['fmt ', [1, 2, 3]], ['data', [9, 9, 9, 9]]], true);
  const seen = [...chunksOf(bytes, { little: true })];
  assert.deepEqual(seen.map((c) => [c.id, c.size, c.pos, c.body]), [['fmt ', 3, 12, 20], ['data', 4, 24, 32]]);
});

test('chunksOf reads AIFF sizes big-endian', () => {
  const bytes = file('FORM', 'AIFF', [['COMM', Array(18).fill(0)], ['SSND', [1, 2]]], false);
  const seen = [...chunksOf(bytes, { little: false })];
  assert.deepEqual(seen.map((c) => c.id), ['COMM', 'SSND']);
  assert.equal(seen[0].size, 18);
});

test('chunksOf stops when no whole chunk header fits', () => {
  const bytes = Uint8Array.from([...ascii('RIFF'), 0, 0, 0, 0, ...ascii('WAVE'), ...ascii('abc')]);
  assert.deepEqual([...chunksOf(bytes, { little: true })], []);
  assert.equal(fourCC(bytes, 0), 'RIFF');
});

test('chunksOf works on a subarray with a byte offset', () => {
  const inner = file('RIFF', 'WAVE', [['data', [1, 2]]], true);
  const padded = new Uint8Array(inner.length + 5);
  padded.set(inner, 5);
  const view = padded.subarray(5);
  assert.deepEqual([...chunksOf(view, { little: true })].map((c) => c.id), ['data']);
});
