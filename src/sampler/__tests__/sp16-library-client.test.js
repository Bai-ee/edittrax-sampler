// Library client queue: priority jobs jump the line, aborted queued jobs are dropped, in-flight fetches get the signal.
import assert from 'node:assert/strict';
import test from 'node:test';

// The client imports react (for its hook). A worktree without node_modules cannot resolve it: skip instead of failing.
let client = null;
try { client = await import('../sp16-library-client.js'); } catch { client = null; }
const { limited, fetchLibraryBytes, fetchPackageProject } = client || {};
if (!client) test('library client: react not installed here, queue tests skipped', { skip: true }, () => {});

const t = client ? test : () => {};
const defer = () => { let resolve; const promise = new Promise((r) => { resolve = r; }); return { promise, resolve }; };
const tick = () => new Promise((r) => setImmediate(r));

// Fill the 4 slots with held tasks so later jobs queue.
function fill() {
  const gates = Array.from({ length: 4 }, defer);
  gates.forEach((g) => limited(() => g.promise));
  return () => gates.forEach((g) => g.resolve());
}

t('limited: a priority job runs before waiting normal jobs', async () => {
  const release = fill();
  const order = [];
  const a = limited(async () => { order.push('normal-1'); });
  const b = limited(async () => { order.push('normal-2'); });
  const p1 = limited(async () => { order.push('prio-1'); }, { priority: true });
  const p2 = limited(async () => { order.push('prio-2'); }, { priority: true });
  release();
  await Promise.all([a, b, p1, p2]);
  assert.deepEqual(order, ['prio-1', 'prio-2', 'normal-1', 'normal-2']);
});

t('limited: an aborted queued job is dropped and never runs', async () => {
  const release = fill();
  const ac = new AbortController();
  let ran = false;
  const job = limited(async () => { ran = true; }, { signal: ac.signal });
  ac.abort();
  await assert.rejects(job, (e) => e.name === 'AbortError');
  release();
  await tick();
  assert.equal(ran, false);
  assert.equal(await limited(async () => 7), 7, 'the queue still works');
});

t('limited: an already-aborted signal rejects at once; a running task receives the signal', async () => {
  const ac = new AbortController();
  ac.abort();
  await assert.rejects(limited(async () => 1, { signal: ac.signal }), (e) => e.name === 'AbortError');
  const live = new AbortController();
  let seen;
  await limited(async (s) => { seen = s; }, { signal: live.signal });
  assert.equal(seen, live.signal);
});



