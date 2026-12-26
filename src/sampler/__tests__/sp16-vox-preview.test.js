import assert from 'node:assert/strict';
import test from 'node:test';
import { createVoxPreviewController } from '../sp16-vox-preview.js';

const tick = () => new Promise((r) => setTimeout(r, 0));
const item = (id) => ({ id, name: `${id}.wav`, ext: 'wav' });

function rig(over = {}) {
  const log = [];
  const states = [];
  const voices = [];
  const deferred = [];
  const deps = {
    fetchAudio: (it, { signal }) => new Promise((res, rej) => {
      deferred.push({ it, res, rej });
      signal.addEventListener('abort', () => { const e = new Error('aborted'); e.name = 'AbortError'; rej(e); });
    }),
    decode: async () => ({ buf: 1 }),
    start: (b, onEnded) => { const v = { stopped: false, onEnded, stop() { v.stopped = true; } }; voices.push(v); return v; },
    pauseMain: () => { log.push('pause'); return true; },
    resumeMain: () => log.push('resume'),
    onState: (s) => states.push(s),
    ...over,
  };
  return { c: createVoxPreviewController(deps), log, states, voices, deferred };
}

test('play: loading, then playing; pauses the main transport once before audio', async () => {
  const { c, log, states, voices, deferred } = rig();
  const p = c.play(item('a'));
  assert.equal(c.getState().status, 'loading');
  assert.deepEqual(log, []);
  deferred[0].res(new ArrayBuffer(8));
  await p;
  assert.deepEqual(log, ['pause']);
  assert.equal(c.getState().status, 'playing');
  assert.equal(c.getState().name, 'a.wav');
  assert.equal(voices.length, 1);
  assert.deepEqual(states.map((s) => s.status), ['loading', 'playing']);
});

test('toggle on the playing row stops it and resumes main; a user stop resumes, a main stop does not', async () => {
  const a = rig();
  const p = a.c.play(item('a')); a.deferred[0].res(new ArrayBuffer(1)); await p;
  await a.c.toggle(item('a'));
  assert.equal(a.c.getState().status, 'idle');
  assert.equal(a.voices[0].stopped, true);
  assert.deepEqual(a.log, ['pause', 'resume']);
  const b = rig();
  const q = b.c.play(item('a')); b.deferred[0].res(new ArrayBuffer(1)); await q;
  b.c.stop('main');
  assert.deepEqual(b.log, ['pause']);
});

test('starting another clip aborts the first (no overlap) and pauses main only once', async () => {
  const { c, log, voices, deferred } = rig();
  const p1 = c.play(item('a'));
  const p2 = c.play(item('b'));
  deferred[1].res(new ArrayBuffer(1));
  await Promise.all([p1, p2]);
  assert.equal(c.getState().id, 'b');
  assert.equal(voices.length, 1);
  const p3 = c.play(item('c')); deferred[2].res(new ArrayBuffer(1)); await p3;
  assert.equal(voices[0].stopped, true);
  assert.deepEqual(log, ['pause']);
});

test('a clip that ends by itself returns to idle and hands main back', async () => {
  const { c, log, voices, deferred } = rig();
  const p = c.play(item('a')); deferred[0].res(new ArrayBuffer(1)); await p;
  voices[0].onEnded();
  assert.equal(c.getState().status, 'idle');
  assert.deepEqual(log, ['pause', 'resume']);
});

test('stop while loading aborts the fetch and never starts audio', async () => {
  const { c, voices, log } = rig();
  const p = c.play(item('a'));
  c.stop('user');
  await p;
  await tick();
  assert.equal(c.getState().status, 'idle');
  assert.equal(voices.length, 0);
  assert.deepEqual(log, []);
});

test('fetch / decode failure: error state, main stays as it was; 401 reads as locked', async () => {
  const { c, deferred, log } = rig();
  const p = c.play(item('a'));
  deferred[0].rej(new Error('sample audio 500'));
  await p;
  assert.deepEqual({ ...c.getState() }, { status: 'error', id: 'a', name: 'a.wav', error: 'load' });
  const q = c.play(item('b'));
  deferred[1].rej(new Error('sample audio 401'));
  await q;
  assert.equal(c.getState().error, 'locked');
  assert.deepEqual(log, []);
  const d = rig({ decode: async () => { throw new Error('bad'); } });
  const r = d.c.play(item('x')); d.deferred[0].res(new ArrayBuffer(1)); await r;
  assert.equal(d.c.getState().error, 'load');
});

test('a retry after an error plays again; dispose stops and revive re-arms', async () => {
  const { c, deferred, voices } = rig();
  const p = c.play(item('a')); deferred[0].rej(new Error('sample audio 500')); await p;
  const q = c.toggle(item('a')); deferred[1].res(new ArrayBuffer(1)); await q;
  assert.equal(c.getState().status, 'playing');
  c.dispose();
  assert.equal(voices[0].stopped, true);
  await c.play(item('z'));
  assert.equal(c.getState().status, 'idle');
  c.revive();
  const r = c.play(item('z')); deferred[2].res(new ArrayBuffer(1)); await r;
  assert.equal(c.getState().status, 'playing');
});

test('replay of the same id reuses the decoded buffer (no refetch); a different id fetches', async () => {
  let fetches = 0;
  const { c, deferred } = rig({ fetchAudio: (it) => { fetches += 1; return Promise.resolve(new ArrayBuffer(4)); } });
  await c.play(item('a')); c.stop('user');
  await c.play(item('a'));
  assert.equal(fetches, 1);
  assert.equal(c.getState().status, 'playing');
  await c.play(item('b'));
  assert.equal(fetches, 2);
  assert.equal(deferred.length, 0);
});

test('a header overrun retries once with a larger header slack, then plays', async () => {
  const calls = [];
  let n = 0;
  const { c } = rig({
    fetchAudio: (it, o) => { calls.push(o.headerSlack || 0); return Promise.resolve(new ArrayBuffer(4)); },
    decode: async () => { n += 1; if (n === 1) { const e = new Error('truncated before audio'); e.code = 'truncated'; throw e; } return { buf: 1 }; },
  });
  await c.play(item('a'));
  assert.deepEqual(calls, [0, 1024 * 1024]);
  assert.equal(c.getState().status, 'playing');
});

test('a second header overrun is an error, not a loop', async () => {
  let fetches = 0;
  const { c } = rig({
    fetchAudio: () => { fetches += 1; return Promise.resolve(new ArrayBuffer(4)); },
    decode: async () => { const e = new Error('truncated before audio'); e.code = 'truncated'; throw e; },
  });
  await c.play(item('a'));
  assert.equal(fetches, 2);
  assert.equal(c.getState().status, 'error');
});

test('m4a over 6 MB is not fetched: error toobig', async () => {
  let fetches = 0;
  const { c } = rig({ fetchAudio: () => { fetches += 1; return Promise.resolve(new ArrayBuffer(4)); } });
  await c.play({ id: 'big', name: 'big.m4a', ext: 'm4a', size: 20e6 });
  assert.equal(fetches, 0);
  assert.equal(c.getState().status, 'error');
  assert.equal(c.getState().error, 'toobig');
});

test('stop(leave) (VOX screen left) hands a paused main back; stop(main) does not', async () => {
  const a = rig();
  const p = a.c.play(item('a')); a.deferred[0].res(new ArrayBuffer(1)); await p;
  a.c.stop('leave');
  assert.deepEqual(a.log, ['pause', 'resume']);
  assert.equal(a.c.getState().status, 'idle');
});
