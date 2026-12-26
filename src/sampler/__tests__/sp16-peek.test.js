import assert from 'node:assert/strict';
import test from 'node:test';
import { pickPeekPattern, peekTracks, createPeekController, makePeekDeps, PEEK_MEMORY_BUDGET_BYTES, PEEK_DECODE_WAIT_MS } from '../sp16-peek.js';
import { parseSampleRef } from '../sp16-project-reader.js';

const pad = (name) => ({ volume: 100, pan: 0, sample: parseSampleRef(`$Int0/%Smp/a/${name}.wav`) });
const empty = { notEmulated: [], sample: null };
const mkScene = (slot, pads, patterns) => ({
  slot, name: `s${slot}`, tracks: Array.from({ length: 16 }, (_, i) => pads[i] || empty), patterns, effectiveBpm: 120,
});
const pat = (index, length, tracks, extra = {}) => ({
  index, length, events: tracks.flatMap((t) => [0, 4, 8, 12].map((s) => ({ trackIndex: t, stepIndex: s }))),
  trackMutes: Array(16).fill(false), trackSolos: Array(16).fill(false), ...extra,
});
const PADS = { 0: pad('kick'), 1: pad('hat'), 2: pad('snare'), 3: pad('bass') };

test('pickPeekPattern: highest energy wins', () => {
  const s = mkScene(0, PADS, [pat(0, 16, [0]), pat(1, 16, [0, 1, 2]), pat(2, 16, [0, 1])]);
  assert.equal(pickPeekPattern(s).index, 1);
});

test('pickPeekPattern: ties go to the longer pattern, then the lower index', () => {
  const s = mkScene(0, PADS, [pat(0, 16, [0, 1]), pat(1, 32, [0, 1]), pat(2, 32, [0, 1])]);
  // 32-step patterns have half the density; make the energy tie exact with identical shapes instead
  const same = mkScene(0, PADS, [pat(3, 16, [0, 1]), pat(1, 16, [0, 1])]);
  assert.equal(pickPeekPattern(same).index, 1, 'equal energy and length: lower index');
  const longer = { ...s, patterns: [pat(0, 16, [0, 1]), { ...pat(1, 32, [0, 1]), events: pat(0, 16, [0, 1]).events.concat(pat(0, 16, [0, 1]).events.map((e) => ({ ...e, stepIndex: e.stepIndex + 16 }))) }] };
  assert.equal(pickPeekPattern(longer).index, 1, 'equal energy: the longer pattern');
});

test('pickPeekPattern: skips legacy patterns', () => {
  const s = mkScene(0, PADS, [pat(0, 16, [0]), pat(1, 16, [0, 1, 2, 3], { legacy: true })]);
  assert.equal(pickPeekPattern(s).index, 0);
  assert.equal(pickPeekPattern(mkScene(0, PADS, [pat(1, 16, [0], { legacy: true })])), null);
});

test('pickPeekPattern: prefers a non-break pattern over a higher-energy break', () => {
  // a break = no kick; give the busy one no kick pad
  const pads = { 0: pad('kick'), 5: pad('pad'), 6: pad('lead'), 7: pad('fx'), 8: pad('vox') };
  const s = mkScene(0, pads, [pat(0, 16, [5, 6, 7, 8]), pat(1, 16, [0, 5])]);
  const pick = pickPeekPattern(s);
  assert.equal(pick.index, 1);
  assert.notEqual(pick.cls, 'break');
});

test('pickPeekPattern: only breaks left -> still picks one; empty scene -> null', () => {
  const pads = { 5: pad('pad'), 6: pad('lead') };
  assert.equal(pickPeekPattern(mkScene(0, pads, [pat(0, 16, [5]), pat(1, 16, [5, 6])])).index, 1);
  assert.equal(pickPeekPattern(mkScene(0, PADS, [])), null);
  assert.equal(pickPeekPattern(mkScene(0, PADS, [{ index: 0, length: 16, events: [] }])), null);
  assert.equal(pickPeekPattern(null), null);
});

test('peekTracks: pads with events, audible and with a sample', () => {
  const s = mkScene(0, PADS, [pat(0, 16, [0, 1, 2, 9]), pat(1, 16, [0, 3], { trackMutes: Array.from({ length: 16 }, (_, i) => i === 3) })]);
  assert.deepEqual(peekTracks(s, 0), [0, 1, 2], 'track 9 has events but no sample');
  assert.deepEqual(peekTracks(s, 1), [0], 'a muted pad is skipped');
  assert.deepEqual(peekTracks(s, 7), []);
  assert.deepEqual(peekTracks(s, 0, { samples: undefined, members: undefined }), [0, 1, 2], 'with a project the player source rule agrees for library refs');
});

// ── controller ──────────────────────────────────────────────────────────────

function harness({ scenes, status = 200, pkg = null, parsedExtra = {}, decoded = true, playResult = true, pauseResult = true } = {}) {
  const log = [];
  const states = [];
  const parsed = { scenes: scenes || [mkScene(0, PADS, [pat(0, 16, [0, 1]), pat(1, 16, [0, 1, 2])])], bpm: 120, ...parsedExtra };
  const gates = { project: null, preload: null };
  const player = {
    cfg: null,
    stop: () => log.push('player.stop'),
    setProject: (p) => log.push(`setProject:${p.fileKey}`),
    prime: () => { log.push('prime'); return Promise.resolve(true); },
    preloadScene: async (slot, o) => { log.push(`preload:${slot}:${o.tracks.join(',')}:${o.timeoutMs}:${o.wait}`); if (gates.preload) await gates.preload; },
    getDecoded: () => (decoded ? { channels: [], sampleRate: 44100 } : null),
    play: async (o) => { log.push(`play:${o.sceneSlot}:${o.patternIndex}:${o.arr}:${o.preload}`); return playResult; },
    setMainOut: (v) => log.push(`level:${v}`),
    dispose: () => log.push('player.dispose'),
    revive: () => log.push('player.revive'),
  };
  const calls = { project: 0, bytes: [], read: 0, signals: [] };
  const deps = {
    createPlayer: (cfg) => { player.cfg = cfg; log.push('createPlayer'); return player; },
    fetchProject: async (rootId, path, opts) => {
      calls.project += 1; calls.signals.push(opts.signal);
      if (gates.project) await gates.project;
      return pkg || { status, bytes: status === 200 ? new Uint8Array(4) : null, members: new Set(['a.wav']) };
    },
    fetchBytes: async (params, opts) => { calls.bytes.push({ params, opts }); return { status, bytes: status === 200 ? new Uint8Array(4) : null }; },
    readFile: async () => { calls.read += 1; return parsed; },
    pauseMain: () => { log.push('pauseMain'); return pauseResult; },
    resumeMain: () => log.push('resumeMain'),
    onState: (s) => states.push(s),
  };
  return { deps, log, states, calls, player, gates, parsed };
}
const tpkg = (key = 'a') => ({ key, item: { rootId: 'r', path: `${key}.tpkg`, name: `${key}.tpkg`, kind: 'tpkg', size: 5000 }, slot: 0 });
const prj = (key = 'p') => ({ key, item: { rootId: 'r', path: `${key}.prj`, name: `${key}.prj`, kind: 'prj', size: 900 }, slot: null });

test('controller: state sequence idle -> loading -> loading(label) -> playing, player wired per contract', async () => {
  const h = harness();
  const c = createPeekController(h.deps);
  assert.equal(c.getState().status, 'idle');
  await c.peek(tpkg('a'));
  assert.deepEqual(h.states.map((s) => s.status), ['loading', 'loading', 'playing']);
  const s = c.getState();
  assert.equal(s.entryKey, 'a'); assert.equal(s.patternIndex, 1); assert.equal(s.label, 'P02 PEAK');
  assert.equal(h.player.cfg.memoryBudgetBytes, PEEK_MEMORY_BUDGET_BYTES);
  assert.equal(PEEK_MEMORY_BUDGET_BYTES, 64 * 1024 * 1024);
  assert.ok(h.log.includes(`preload:0:0,1,2:${PEEK_DECODE_WAIT_MS}:true`));
  assert.ok(h.log.includes('play:0:1:false:false'));
  assert.ok(h.log.indexOf('pauseMain') < h.log.findIndex((l) => l.startsWith('play:')), 'main paused just before the peek audio');
  assert.equal(h.calls.signals[0].aborted, false);
});

test('controller: package rule: .tpkg uses the package route; a prj uses op=file; a missing members list falls back to the file', async () => {
  const h = harness();
  const c = createPeekController(h.deps);
  await c.peek(tpkg('a'));
  assert.equal(h.calls.project, 1); assert.equal(h.calls.bytes.length, 0);
  assert.ok(h.log.includes('setProject:r:a.tpkg'));
  await c.peek(prj('p'));
  assert.equal(h.calls.project, 1); assert.equal(h.calls.bytes[0].params.op, 'file'); assert.equal(h.calls.bytes[0].opts.priority, true);
  const h2 = harness({ pkg: { status: 200, bytes: new Uint8Array(4), members: null } });
  await createPeekController(h2.deps).peek(tpkg('z'));
  assert.equal(h2.calls.bytes[0].params.op, 'file', 'no members: the whole file');
  const big = { key: 'b', item: { rootId: 'r', path: 'b.scn', name: 'b.scn', kind: 'scn', size: 5 * 1024 * 1024 }, slot: 0 };
  const h3 = harness();
  await createPeekController(h3.deps).peek(big);
  assert.equal(h3.calls.project, 1, 'a large .scn is a package');
});

test('controller: a 401 gives error locked (and nothing is paused)', async () => {
  const h = harness({ status: 401 });
  const c = createPeekController(h.deps);
  await c.peek(tpkg('a'));
  assert.equal(c.getState().status, 'error'); assert.equal(c.getState().error, 'locked');
  assert.equal(h.log.includes('pauseMain'), false);
  const h2 = harness({ status: 401 });
  const c2 = createPeekController(h2.deps);
  await c2.peek(prj('p'));
  assert.equal(c2.getState().error, 'locked');
});

test('controller: empty scenes, unplayable scene, silent decode, failed read', async () => {
  const none = harness({ parsedExtra: { scenes: [] } });
  const c1 = createPeekController(none.deps); await c1.peek(prj('p'));
  assert.equal(c1.getState().error, 'empty');
  const noPat = harness({ scenes: [mkScene(0, PADS, [])] });
  const c2 = createPeekController(noPat.deps); await c2.peek(prj('p'));
  assert.equal(c2.getState().error, 'empty');
  const silent = harness({ decoded: false });
  const c3 = createPeekController(silent.deps); await c3.peek(prj('p'));
  assert.equal(c3.getState().error, 'silent');
  assert.equal(silent.log.some((l) => l.startsWith('play:')), false, 'nothing decoded: nothing plays');
  const bad = harness(); bad.deps.readFile = async () => { throw new Error('x'); };
  const c4 = createPeekController(bad.deps); await c4.peek(prj('p'));
  assert.equal(c4.getState().error, 'load');
  const miss = harness({ status: 500 });
  const c5 = createPeekController(miss.deps); await c5.peek(prj('p'));
  assert.equal(c5.getState().error, 'load');
});

test('controller: a slot that is not in the file falls back to the first non-empty scene; an empty slot skips', async () => {
  const scenes = [{ ...mkScene(0, PADS, []), empty: true }, mkScene(3, PADS, [pat(0, 16, [0, 1])])];
  const h = harness({ scenes });
  await createPeekController(h.deps).peek({ ...prj('p'), slot: 9 });
  assert.ok(h.log.includes('play:3:0:false:false'));
});

test('controller: switching aborts the old peek and ignores its stale result', async () => {
  const h = harness();
  let release;
  h.gates.project = new Promise((r) => { release = r; });
  const c = createPeekController(h.deps);
  const first = c.peek(tpkg('a'));
  await new Promise((r) => setImmediate(r));
  const sigA = h.calls.signals[0];
  h.gates.project = null;
  await c.peek(tpkg('b'));
  assert.equal(sigA.aborted, true, 'the old peek signal was aborted');
  release();
  await first;
  assert.equal(c.getState().entryKey, 'b'); assert.equal(c.getState().status, 'playing');
  assert.equal(h.log.filter((l) => l.startsWith('play:')).length, 1, 'the stale peek never played');
  assert.equal(h.log.filter((l) => l === 'pauseMain').length, 1);
});

test('controller: pauseMain / resumeMain semantics', async () => {
  const a = harness(); const ca = createPeekController(a.deps);
  await ca.peek(tpkg('a'));
  await ca.peek(tpkg('b')); // switching never pauses twice
  assert.equal(a.log.filter((l) => l === 'pauseMain').length, 1);
  ca.stop('user');
  assert.equal(a.log.filter((l) => l === 'resumeMain').length, 1);
  ca.stop('user');
  assert.equal(a.log.filter((l) => l === 'resumeMain').length, 1, 'resumes once');
  assert.equal(ca.getState().status, 'idle');

  const m = harness(); const cm = createPeekController(m.deps);
  await cm.peek(tpkg('a')); cm.stop('main');
  assert.equal(m.log.includes('resumeMain'), false, 'stop(main) never resumes');
  cm.stop('user');
  assert.equal(m.log.includes('resumeMain'), false, 'the flag was cleared by stop(main)');

  const n = harness({ pauseResult: false }); const cn = createPeekController(n.deps);
  await cn.peek(tpkg('a')); cn.stop('user');
  assert.equal(n.log.includes('resumeMain'), false, 'main was not playing: nothing to resume');
});

test('controller: a peek that fails after pausing main resumes it; play() false is a load error', async () => {
  const h = harness({ playResult: false });
  const c = createPeekController(h.deps);
  await c.peek(tpkg('a'));
  assert.equal(c.getState().error, 'load');
  assert.deepEqual(h.log.filter((l) => l === 'pauseMain' || l === 'resumeMain'), ['pauseMain', 'resumeMain']);
});

test('controller: stop during loading cancels it; toggle stops the same row, switches otherwise', async () => {
  const h = harness();
  let release;
  h.gates.project = new Promise((r) => { release = r; });
  const c = createPeekController(h.deps);
  const p = c.peek(tpkg('a'));
  await new Promise((r) => setImmediate(r));
  c.stop('user');
  release(); await p;
  assert.equal(c.getState().status, 'idle');
  assert.equal(h.log.some((l) => l.startsWith('play:')), false);
  h.gates.project = null;
  await c.toggle(tpkg('a')); assert.equal(c.getState().status, 'playing');
  await c.toggle(tpkg('a')); assert.equal(c.getState().status, 'idle');
  await c.toggle(tpkg('a')); await c.toggle(tpkg('b')); assert.equal(c.getState().entryKey, 'b');
});

test('controller: parse cache: second peek of the same file does not refetch or reparse; capped at 8; embedded samples are never cached', async () => {
  const h = harness();
  const c = createPeekController(h.deps);
  await c.peek(tpkg('a')); await c.peek(tpkg('a'));
  assert.equal(h.calls.project, 1); assert.equal(h.calls.read, 1);
  for (let i = 0; i < 9; i += 1) await c.peek(tpkg(`f${i}`));
  const before = h.calls.project;
  await c.peek(tpkg('a')); // evicted (9 newer entries)
  assert.equal(h.calls.project, before + 1);
  await c.peek(tpkg('f8'));
  assert.equal(h.calls.project, before + 1, 'recent entry still cached');
  const emb = harness({ parsedExtra: { samples: new Map([['x.wav', new Uint8Array(2)]]) } });
  const ce = createPeekController(emb.deps);
  await ce.peek(prj('p')); await ce.peek(prj('p'));
  assert.equal(emb.calls.read, 2, 'a parse carrying sample bytes is not cached');
});

test('controller: loadBytes serves package samples from memory and library samples with a priority signal', async () => {
  const h = harness({ parsedExtra: { samples: new Map([['k.wav', new Uint8Array([9])]]) } });
  const c = createPeekController(h.deps);
  await c.peek(prj('p'));
  const meta = { rootId: 'r', pkgPath: 'p.tpkg' };
  assert.deepEqual([...await h.player.cfg.loadBytes({ kind: 'pkg', rel: 'k.wav' }, 'k', meta)], [9]);
  await h.player.cfg.loadBytes({ kind: 'lib', ref: 'ref1' }, 'k', meta);
  await h.player.cfg.loadBytes({ kind: 'pkgmember', name: 'm.wav' }, 'k', meta);
  assert.deepEqual(h.calls.bytes.slice(-2).map((b) => b.params.op), ['sample', 'pkgmember']);
  assert.equal(h.calls.bytes.at(-1).opts.priority, true);
  assert.ok(h.calls.bytes.at(-1).opts.signal);
});

test('controller: prime is synchronous into the player; setLevel is remembered; dispose / revive', async () => {
  const h = harness();
  const c = createPeekController(h.deps);
  c.setLevel(0.5);
  const p = c.prime();
  assert.ok(h.log.includes('prime'), 'player.prime() ran in the same tick');
  assert.equal(await p, true);
  assert.ok(h.log.includes('level:0.5'));
  c.setLevel(0.7); assert.ok(h.log.includes('level:0.7'));
  await c.peek(tpkg('a'));
  c.dispose();
  assert.ok(h.log.includes('player.dispose')); assert.equal(c.getState().status, 'idle');
  assert.equal(h.log.includes('resumeMain'), false, 'dispose never resumes');
  const n = h.states.length;
  await c.peek(tpkg('b'));
  assert.equal(h.states.length, n, 'a disposed controller ignores peeks');
  assert.equal(await c.prime(), false);
  c.revive();
  assert.ok(h.log.includes('player.revive'));
  await c.peek(tpkg('b'));
  assert.equal(c.getState().status, 'playing');
});

test('makePeekDeps: the real wiring exposes the four deps', () => {
  const d = makePeekDeps({ libraryKey: 'K' });
  for (const k of ['createPlayer', 'fetchProject', 'fetchBytes', 'readFile']) assert.equal(typeof d[k], 'function');
});

test('controller: stop(leave) (list / screen left) hands a paused main back, once; stop(main) still does not', async () => {
  const a = harness(); const ca = createPeekController(a.deps);
  await ca.peek(tpkg('a'));
  ca.stop('leave');
  assert.equal(a.log.filter((l) => l === 'resumeMain').length, 1, 'leaving the list must not strand the main transport paused');
  ca.stop('leave');
  assert.equal(a.log.filter((l) => l === 'resumeMain').length, 1, 'resumes once');
  const m = harness(); const cm = createPeekController(m.deps);
  await cm.peek(tpkg('a')); cm.stop('main');
  assert.equal(m.log.includes('resumeMain'), false);
});
