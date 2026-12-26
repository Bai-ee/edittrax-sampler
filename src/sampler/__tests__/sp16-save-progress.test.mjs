// SAVE progress: server NDJSON stream -> saveFolderToSp16 onProgress -> one monotonic fraction for the busy screen bar. Fake fetch, nothing is written.
import test from 'node:test';
import assert from 'node:assert/strict';
import { saveFolderToSp16 } from '../sp16-favorites-client.js';
import { SAVE_PROGRESS_START, saveProgressNext, saveProgressText } from '../sp16-preview-ui.js';

const ndjson = (lines, split = 7) => {
  const bytes = new TextEncoder().encode(lines.map((l) => `${JSON.stringify(l)}\n`).join(''));
  let at = 0;
  return new Response(new ReadableStream({ pull(c) { if (at >= bytes.length) { c.close(); return; } c.enqueue(bytes.subarray(at, at + split)); at += split; } }), { status: 200, headers: { 'content-type': 'application/x-ndjson' } });
};




test('fraction: songs 0..70%, pack 72%, done 75%, write 75..98% by bytes, never backwards, text is SAVING nn%', () => {
  let st = SAVE_PROGRESS_START;
  const seq = [
    { phase: 'item', total: 4, itemIndex: 0 }, { phase: 'sample', total: 4, samples: 1 }, { phase: 'item', total: 4, itemIndex: 1 }, { phase: 'item', total: 4, itemIndex: 3 },
    { phase: 'build', total: 4 }, { phase: 'done', total: 4, bytes: 100 }, { phase: 'write', written: 50, size: 100 }, { phase: 'write', written: 100, size: 100 }, { phase: 'item', total: 4, itemIndex: 0 },
  ];
  const fr = seq.map((e) => { st = saveProgressNext(st, e); return st.frac; });
  for (let i = 1; i < fr.length; i += 1) assert.ok(fr[i] >= fr[i - 1], `monotonic at ${i}`);
  assert.ok(fr[3] > 0.4 && fr[3] < 0.7);
  assert.equal(fr[5], 0.75);
  assert.ok(Math.abs(fr[7] - 0.98) < 1e-9);
  assert.equal(saveProgressText({ frac: 0.5 }), 'SAVING 50%');
});
