// Loop Studio — SP-16 PREVIEW "PEEK": tap a song in the PROJECT list and its peak pattern loops within about a second,
// without touching the loaded project. APPROXIMATE (it plays what the project reader decodes, like the main preview).
//
// Two layers:
//  1. PURE: pickPeekPattern (which pattern is "the song") and peekTracks (which pads that pattern needs decoded).
//  2. createPeekController: one second preview player (its own AudioContext, small memory budget) driven through injected deps,
//     so it is testable without WebAudio or network. makePeekDeps wires the real client, reader and player.
//
// Main-player rule: pauseMain() is called once, just before the peek audio starts. resumeMain() only runs when the user stops the
// peek (stop('user')) or the peek fails after pausing, and only if pauseMain() returned true. stop('main') never resumes.

import { createMainPauseSession } from './sp16-pause-main-session.js';
import { measurePatterns } from './sp16-auto-arrange.js';
import { audibleTracks, sampleSourceFor, createPreviewPlayer } from './sp16-preview-player.js';
import { readSp16File } from './sp16-project-reader.js';

export const PEEK_MEMORY_BUDGET_BYTES = 64 * 1024 * 1024;
export const PEEK_DECODE_WAIT_MS = 4000;
const PEEK_PARSE_CACHE_SIZE = 8;
const SCN_PACKAGE_MIN_BYTES = 1024 * 1024; // must match Sp16Preview.jsx (a .scn above this is a package with samples)
const EPS = 1e-9;

/**
 * The pattern that stands for the song: legacy (unproven) patterns are skipped, a non-break pattern beats a break,
 * then higher energy, then longer, then the lower index. Null when no playable pattern has events.
 * @returns {{index:number, cls:string}|null}
 */
export function pickPeekPattern(scene) {
  const playable = { ...scene, patterns: (scene?.patterns || []).filter((p) => !p?.legacy) };
  const list = measurePatterns(playable);
  if (!list.length) return null;
  const best = [...list].sort((a, b) => (
    (a.cls === 'break') - (b.cls === 'break')
    || (Math.abs(b.energy - a.energy) > EPS ? b.energy - a.energy : 0)
    || b.bars - a.bars
    || a.index - b.index
  ))[0];
  return { index: best.index, cls: best.cls };
}

/**
 * The pad indices to fetch + decode for a peek: audible tracks that have events in the pattern and a sample.
 * `project` ({ samples, members }) lets the check use the same source rule as the player; without it any pad with a sample ref counts.
 */
export function peekTracks(scene, patternIndex, project = null) {
  const pattern = scene?.patterns?.find((p) => p.index === patternIndex);
  if (!pattern) return [];
  const pads = scene.tracks || [];
  const audible = audibleTracks(pattern, pads);
  const used = new Set((pattern.events || []).map((e) => e.trackIndex));
  const out = [];
  for (let t = 0; t < audible.length; t += 1) {
    if (!used.has(t) || !audible[t]) continue;
    const has = project ? !!sampleSourceFor(pads[t], project.samples, project.members) : !!pads[t]?.sample;
    if (has) out.push(t);
  }
  return out;
}

const idleState = () => ({ status: 'idle', entryKey: null, patternIndex: null, cls: null, label: '' });
const peekLabel = (index, cls) => `P${String(index + 1).padStart(2, '0')} ${String(cls || '').toUpperCase()}`.trim();

/**
 * @param {object} deps
 * @param {(cfg:{loadBytes:Function, onEvent:Function, memoryBudgetBytes:number}) => object} deps.createPlayer  a createPreviewPlayer-shaped player
 * @param {(rootId:string, path:string, opts:{signal,priority}) => Promise<{status:number, bytes:Uint8Array|null, members:Set<string>|null}>} deps.fetchProject
 * @param {(params:object, opts:{signal,priority}) => Promise<{status:number, bytes:Uint8Array|null}>} deps.fetchBytes
 * @param {(bytes:Uint8Array, name:string) => Promise<object|null>} deps.readFile
 * @param {() => boolean} [deps.pauseMain]  pauses the main transport; true = it was playing and was paused
 * @param {() => void} [deps.resumeMain]
 * @param {(state:object) => void} [deps.onState]
 *
 * entry: { key, item:{rootId,path,name,kind,size}, slot|null } (null slot = the first non-empty scene).
 * state: { status:'idle'|'loading'|'playing'|'error', entryKey, patternIndex, cls, label, error?:'locked'|'load'|'empty'|'silent' }
 */
export function createPeekController({
  createPlayer, fetchProject, fetchBytes, readFile, pauseMain = () => false, resumeMain = () => {}, onState = () => {},
}) {
  let player = null;
  let disposed = false;
  let generation = 0;
  let abort = null; // AbortController of the live peek
  const mainPause = createMainPauseSession({ pauseMain, resumeMain });
  let level = null;
  let state = idleState();
  let cur = null; // { project, signal } read by the player's loadBytes
  const parseCache = new Map(); // fileKey -> { parsed, members } (only parses without embedded sample bytes)

  const emit = (next) => { state = next; onState({ ...state }); };

  const loadBytes = async (src, key, meta) => {
    if (src.kind === 'pkg') return cur?.project?.samples?.get(src.rel) || null;
    const opts = { signal: cur?.signal, priority: true };
    const params = src.kind === 'pkgmember'
      ? { op: 'pkgmember', root: meta.rootId, path: meta.pkgPath, name: src.name }
      : { op: 'sample', root: meta.rootId, ref: src.ref };
    const r = await fetchBytes(params, opts);
    return r?.bytes || null;
  };

  const ensurePlayer = () => {
    if (!player && !disposed) {
      player = createPlayer({ loadBytes, onEvent: () => {}, memoryBudgetBytes: PEEK_MEMORY_BUDGET_BYTES });
      if (level !== null && player.setMainOut) player.setMainOut(level);
    }
    return player;
  };

  const resumeIfPaused = () => mainPause.resumeIfPaused();

  const fail = (gen, error, entry) => {
    if (gen !== generation) return;
    try { player?.stop(); } catch { /* nothing playing */ }
    resumeIfPaused(); // a failed peek must not leave the main transport paused
    emit({ ...idleState(), status: 'error', entryKey: entry.key, error });
  };

  const parseEntry = async (entry, gen, signal) => {
    const { item } = entry;
    const fileKey = `${item.rootId}:${item.path}`;
    const hit = parseCache.get(fileKey);
    if (hit) { parseCache.delete(fileKey); parseCache.set(fileKey, hit); return { ...hit, fileKey }; }
    let bytes = null;
    let members = null;
    let readName = item.name;
    if (item.kind === 'tpkg' || (item.kind === 'scn' && item.size > SCN_PACKAGE_MIN_BYTES)) {
      const pkg = await fetchProject(item.rootId, item.path, { signal, priority: true });
      if (gen !== generation) return null;
      if (pkg.status === 401) return { error: 'locked' };
      if (pkg.bytes && pkg.members) { bytes = pkg.bytes; members = pkg.members; readName = String(item.name || '').replace(/\.(tpkg|scn)$/i, '.prj'); }
    }
    if (!bytes) {
      const res = await fetchBytes({ op: 'file', root: item.rootId, path: item.path }, { signal, priority: true });
      if (gen !== generation) return null;
      if (res.status === 401) return { error: 'locked' };
      bytes = res.bytes;
    }
    if (!bytes) return { error: 'load' };
    let parsed = null;
    try { parsed = await readFile(bytes, readName); } catch { parsed = null; }
    if (gen !== generation) return null;
    if (!parsed) return { error: 'load' };
    if (!parsed.scenes?.length) return { error: 'empty' };
    if (!parsed.samples) { // nothing heavy inside: keep it for the next tap
      parseCache.set(fileKey, { parsed, members });
      while (parseCache.size > PEEK_PARSE_CACHE_SIZE) parseCache.delete(parseCache.keys().next().value);
    }
    return { parsed, members, fileKey };
  };

  const api = {
    /** Call synchronously inside the tap: creates + resumes the peek player's AudioContext (iOS needs the gesture). */
    prime() {
      if (disposed) return Promise.resolve(false);
      const p = ensurePlayer();
      return p?.prime ? p.prime() : Promise.resolve(false);
    },

    async peek(entry) {
      if (disposed || !entry?.item) return;
      const gen = generation + 1;
      generation = gen;
      abort?.abort();
      const ac = new AbortController();
      abort = ac;
      const p = ensurePlayer();
      p.stop();
      emit({ ...idleState(), status: 'loading', entryKey: entry.key });
      let res;
      try { res = await parseEntry(entry, gen, ac.signal); } catch { res = { error: 'load' }; }
      if (gen !== generation) return;
      if (!res) return;
      if (res.error) { fail(gen, res.error, entry); return; }
      const { parsed, members, fileKey } = res;
      const wanted = Number.isInteger(entry.slot) ? parsed.scenes.find((s) => s.slot === entry.slot && !s.empty) : null;
      const scene = wanted || parsed.scenes.find((s) => !s.empty);
      const pick = scene ? pickPeekPattern(scene) : null;
      if (!pick) { fail(gen, 'empty', entry); return; }
      const { item } = entry;
      const project = {
        scenes: parsed.scenes, samples: parsed.samples, members: members || parsed.members, pkgPath: members ? item.path : undefined,
        rootId: item.rootId, fileKey, bpm: parsed.bpm, arrangement: null,
      };
      cur = { project, signal: ac.signal };
      p.setProject(project);
      const tracks = peekTracks(scene, pick.index, project);
      const label = peekLabel(pick.index, pick.cls);
      emit({ ...idleState(), status: 'loading', entryKey: entry.key, patternIndex: pick.index, cls: pick.cls, label });
      if (tracks.length) await p.preloadScene(scene.slot, { wait: true, tracks, timeoutMs: PEEK_DECODE_WAIT_MS });
      if (gen !== generation) return;
      if (!tracks.some((t) => p.getDecoded(scene.slot, t))) { fail(gen, 'silent', entry); return; }
      mainPause.pause();
      const ok = await p.play({
        sceneSlot: scene.slot, patternIndex: pick.index, arr: false, preload: false,
      });
      if (gen !== generation || ok === null) return;
      if (!ok) { fail(gen, 'load', entry); return; }
      emit({
        ...idleState(), status: 'playing', entryKey: entry.key, patternIndex: pick.index, cls: pick.cls, label,
      });
    },

    /** Tap on the playing / loading row stops it (user stop); any other tap (or a retry after an error) peeks. */
    toggle(entry) {
      if (state.entryKey === entry?.key && (state.status === 'playing' || state.status === 'loading')) { api.stop('user'); return Promise.resolve(); }
      return api.peek(entry);
    },

    /**
     * reason 'user' (a stop tap) and 'leave' (the list / screen was left) resume the main transport if the peek paused it;
     * 'main' (main took over: PLAY, a load) never does.
     */
    stop(reason = 'user') {
      generation += 1;
      abort?.abort();
      abort = null;
      try { player?.stop(); } catch { /* nothing playing */ }
      if (reason === 'user' || reason === 'leave') resumeIfPaused(); else mainPause.forget();
      if (state.status !== 'idle') emit(idleState());
    },

    /** MAIN OUT mirror, 0..1. */
    setLevel(v) { level = v; if (player?.setMainOut) player.setMainOut(v); },

    getState() { return { ...state }; },

    /** Unmount: stops the peek (no resume), closes the player's context. */
    dispose() {
      if (disposed) return;
      generation += 1;
      abort?.abort();
      abort = null;
      mainPause.forget();
      disposed = true;
      try { player?.dispose(); } catch { /* closed */ }
      state = idleState();
    },

    /** Re-arms a disposed controller (React strict mode runs the unmount cleanup, then mounts again). */
    revive() {
      disposed = false;
      if (player?.revive) player.revive();
    },
  };
  return api;
}

/**
 * The real wiring for createPeekController. `libraryKey`: the SP-16 library key, a function returning it, or undefined
 * (= the stored key). The caller adds pauseMain / resumeMain / onState.
 */
export function makePeekDeps({ libraryKey } = {}) {
  const key = () => (typeof libraryKey === 'function' ? libraryKey() : libraryKey);
  return {
    createPlayer: (cfg) => createPreviewPlayer(cfg),
    // The client module pulls in react (its hook), so it loads on first use and the pure parts of this file stay import-light.
    fetchProject: async (rootId, path, opts) => (await import('./sp16-library-client.js')).fetchPackageProject(rootId, path, key(), opts),
    fetchBytes: async (params, opts) => (await import('./sp16-library-client.js')).fetchLibraryBytes(params, key(), opts),
    readFile: (bytes, name) => readSp16File(bytes, name),
  };
}
