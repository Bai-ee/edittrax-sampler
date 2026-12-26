// SP-16 PREVIEW player: the sample cache. Keys, fetch + decode with generation guards, the byte budget (LRU eviction,
// pinned scenes kept) and scene preloads. Shares the player state (sp16-preview-player.js).

import { ACT } from './ember/scene/follow.mjs';
import { dropStretchBuffer } from './sp16-stretch.js';
import { PAD_COUNT, followTarget } from './sp16-preview-sequencer.js';
import { sniffSampleRate, sampleSourceFor, pcmBytes, planEviction, decodableBuffer } from './sp16-preview-samples.js';

const LOAD_RETRY_MS = 3000; // sequencer-driven retry spacing for a sample whose load failed

export function createSampleCache({ state, loadBytes, onEvent, memoryBudgetBytes, projGen, cache, status, ready, pin, ensureCtx }) {
  const keyFor = (src) => {
    if (src.kind === 'pkg') return `pkg:${state.project.fileKey}:${src.rel}`;
    if (src.kind === 'pkgmember') return `pkgm:${state.project.fileKey}:${src.name}`;
    return `lib:${state.project.rootId}:${src.ref}`;
  };

  const sourceOf = (scene, track) => sampleSourceFor(scene?.tracks?.[track], state.project?.samples, state.project?.members);
  const setStatus = (key, s) => { status.set(key, s); onEvent({ type: 'sample', key, status: s }); };

  const pinnedKeys = () => {
    const out = new Set();
    if (!state.project) return out;
    const slots = new Set([pin.displayed, pin.queued, pin.playing, ...pin.arr].filter((x) => x !== null && x !== undefined));
    for (const slot of slots) {
      const scene = state.project.scenes.find((s) => s.slot === slot);
      for (let t = 0; scene && t < PAD_COUNT; t += 1) {
        const src = sourceOf(scene, t);
        if (src) out.add(keyFor(src));
      }
    }
    return out;
  };

  const enforceBudget = () => {
    const entries = [...ready].map(([key, e]) => ({ key, bytes: e.bytes + (e.revBytes || 0), lastUsed: e.lastUsed }));
    for (const key of planEviction(entries, memoryBudgetBytes, pinnedKeys())) {
      const e = ready.get(key);
      if (state.ctx && e) { dropStretchBuffer(state.ctx, e.buffer); dropStretchBuffer(state.ctx, e.rev); } // the worklet's PCM copy goes with it
      ready.delete(key); cache.delete(key); status.delete(key);
    }
  };

  // The key and the generation are fixed when the request is made; a result that lands after setProject / dispose is dropped.
  // A load that ends without a buffer (network blip, 429, ctx not ready) is NOT kept: the next pad press retries it (`force`),
  // while the sequencer waits LOAD_RETRY_MS so a really missing sample is not re-requested every step.
  const failedAt = new Map();
  const loadSample = (src, key, { force = false } = {}) => {
    if (cache.has(key)) return cache.get(key);
    if (!force && failedAt.has(key) && Date.now() - failedAt.get(key) < LOAD_RETRY_MS) return Promise.resolve(null);
    const gen = projGen.current();
    const live = () => !state.disposed && projGen.isCurrent(gen);
    const meta = { rootId: state.project.rootId, fileKey: state.project.fileKey, pkgPath: state.project.pkgPath };
    setStatus(key, 'loading');
    const p = (async () => {
      let bytes = null;
      try { bytes = await loadBytes(src, key, meta); } catch { bytes = null; }
      if (!live()) return null;
      if (!bytes || !bytes.byteLength) { setStatus(key, 'missing'); return null; }
      const c = await ensureCtx();
      if (!live()) return null;
      if (!c) { setStatus(key, 'missing'); return null; }
      try {
        const fileRate = sniffSampleRate(bytes);
        const buffer = await c.decodeAudioData(decodableBuffer(bytes, src.kind !== 'pkg'));
        if (!live()) return null;
        setStatus(key, 'ok');
        return { buffer, fileRate: fileRate || buffer.sampleRate };
      } catch {
        if (live()) setStatus(key, 'failed');
        return null;
      }
    })();
    cache.set(key, p);
    p.then((e) => {
      if (e) { failedAt.delete(key); return; }
      if (live() && cache.get(key) === p) { cache.delete(key); failedAt.set(key, Date.now()); }
    });
    return p;
  };

  const loadReady = (src, opts) => {
    const key = keyFor(src);
    const gen = projGen.current();
    return loadSample(src, key, opts).then((e) => {
      if (e && !state.disposed && projGen.isCurrent(gen) && !ready.has(key)) {
        state.clock += 1;
        ready.set(key, { ...e, bytes: pcmBytes(e.buffer), revBytes: 0, lastUsed: state.clock });
        enforceBudget();
      }
      return e;
    });
  };

  // `tracks` limits the fetch + decode to those pad indices; `timeoutMs` caps a `wait`.
  const preload = (scene, { wait = false, tracks = null, timeoutMs = 6000 } = {}) => {
    const only = Array.isArray(tracks) ? new Set(tracks) : null;
    const jobs = [];
    for (let t = 0; t < PAD_COUNT; t += 1) {
      if (only && !only.has(t)) continue;
      const src = sourceOf(scene, t);
      if (src) jobs.push(loadReady(src));
    }
    if (!wait) return Promise.resolve();
    let timer;
    return Promise.race([Promise.all(jobs), new Promise((r) => { timer = setTimeout(r, timeoutMs); })]).finally(() => clearTimeout(timer));
  };

  // Follow actions: the scenes a rule of this scene can hand over to start decoding when the scene arrives (the same bank, or the GOTO target), so
  // the move is not silent.
  const preloadFollowTargets = (scene) => { // only a target that is known ahead (NEXT / PREV / FIRST / LAST / GOTO); a random pick loads when it is chosen
    const rule = scene?.follow;
    if (!rule || !state.project || rule.act === ACT.RANDOM || rule.act === ACT.OTHER || rule.act === ACT.STOP) return;
    const find = (i) => state.project.scenes.find((sc) => sc.slot === i);
    const next = followTarget(rule, scene.slot, (i) => !!find(i),
      (i) => (find(i)?.patterns || []).some((pt) => !pt.legacy && ((pt.events || []).length > 0 || (pt.extEvents || []).length > 0)), () => 0);
    const target = next === null ? null : find(next);
    if (target && target.slot !== scene.slot && !target.empty) preload(target);
  };
  return { keyFor, sourceOf, enforceBudget, failedAt, loadReady, preload, preloadFollowTargets };
}
