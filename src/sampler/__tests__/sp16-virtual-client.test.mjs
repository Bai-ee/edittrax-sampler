import assert from 'node:assert/strict';
import test from 'node:test';
import { savedText, sendToVirtualSp16 } from '../sp16-virtual-client.js';

const fakeFetch = (status, body, seen = {}) => async (url, init) => { Object.assign(seen, { url, init }); return { ok: status < 400, status, json: async () => body }; };



test('savedText: names the file, flags a file no library root lists', () => {
  assert.equal(savedText('A.tpkg'), 'SAVED VIRTUAL SP16/A.tpkg');
  assert.equal(savedText('A.tpkg', { inLibrary: true }), 'SAVED VIRTUAL SP16/A.tpkg');
  assert.equal(savedText('A.tpkg', { inLibrary: false }), 'SAVED VIRTUAL SP16/A.tpkg (NOT IN LIBRARY LIST)');
});
