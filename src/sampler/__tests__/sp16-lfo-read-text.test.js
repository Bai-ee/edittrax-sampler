// SP-16 LFO reader: string leaves (type / triggerMode / triggerOn) decode like the project reader's strings: UTF-8, with one character per
// byte (latin-1) for a span that is not valid UTF-8. Synthetic leaf vars only.
import assert from 'node:assert/strict';
import test from 'node:test';
import { readLfoNode } from '../sp16-lfo-read.js';

// a ValueTree string var as the vendored parser gives it: [width marker, size byte, type marker, ...text bytes, NUL]
const strVar = (bytes) => ({ type: 'string', raw: Uint8Array.from([1, bytes.length + 1, 5, ...bytes, 0]) });
const typeOf = (bytes) => readLfoNode((name) => (name === 'type' ? strVar(bytes) : undefined)).type;

test('LFO string leaves: ASCII as before, UTF-8 decoded, invalid UTF-8 one character per byte', () => {
  assert.equal(typeOf([...Buffer.from('Sine')]), 'Sine');
  assert.equal(typeOf([...Buffer.from('Säge', 'utf8')]), 'Säge', 'UTF-8 bytes read as one character');
  assert.equal(typeOf([0x53, 0xe4, 0x67, 0x65]), 'Säge', 'a lone 0xE4 is not UTF-8: latin-1, never U+FFFD');
});
