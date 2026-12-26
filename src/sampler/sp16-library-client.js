'use client';

// Loop Studio — browser client for the read-only SP-16 library route (app/api/sp16-library/route.js).
// Every request carries the library key in `x-sp16-library-key` (localStorage `loop.sp16LibraryKey`, never NEXT_PUBLIC).
// probe: 200 = on and unlocked, 401 = on but locked (wrong or missing key), 404 / network error = off.
import { useEffect, useState } from 'react';
import { edition } from './sp16-edition.js';

export const SP16_LIBRARY_ENDPOINT = '/api/sp16-library';
export const SP16_KEY_STORAGE = 'loop.sp16LibraryKey';
const MAX_CONCURRENT_FETCHES = 4;
// The public edition has no server library: every call in this file answers off / 404 without a request (no /api/sp16-library traffic).
const PUBLIC_EDITION = edition === 'public';

export function readStoredKey() {
  try { return window.localStorage.getItem(SP16_KEY_STORAGE) || ''; } catch { return ''; }
}

export function storeKey(key) {
  try {
    if (key) window.localStorage.setItem(SP16_KEY_STORAGE, key);
    else window.localStorage.removeItem(SP16_KEY_STORAGE);
  } catch { /* storage blocked: the key lives for this view only */ }
}

const queue = [];
let running = 0;
function pump() {
  while (running < MAX_CONCURRENT_FETCHES && queue.length) {
    const job = queue.shift();
    job.detach();
    running += 1;
    job.run().finally(() => { running -= 1; pump(); });
  }
}
function abortError() {
  const e = new Error('aborted');
  e.name = 'AbortError';
  return e;
}
/**
 * Runs `task` (a (signal) => Promise) with at most MAX_CONCURRENT_FETCHES in flight.
 * opts.priority: the job jumps ahead of every waiting normal job (a PEEK must not wait behind a warm-up).
 * opts.signal: aborted while queued = the job is dropped and the promise rejects with an AbortError; once running, the
 * task receives the signal and is expected to cancel its own fetch.
 */
export function limited(task, { signal, priority = false } = {}) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) { reject(abortError()); return; }
    const job = {
      run: () => task(signal).then(resolve, reject),
      detach: () => { if (signal) signal.removeEventListener('abort', job.onAbort); },
      onAbort: () => {
        const i = queue.indexOf(job);
        if (i >= 0) { queue.splice(i, 1); reject(abortError()); }
      },
    };
    if (signal) signal.addEventListener('abort', job.onAbort, { once: true });
    if (priority) {
      let at = 0;
      while (at < queue.length && queue[at].priority) at += 1; // behind earlier priority jobs, ahead of normal ones
      job.priority = true;
      queue.splice(at, 0, job);
    } else queue.push(job);
    pump();
  });
}

export function libraryUrl(params) {
  const qs = new URLSearchParams(params);
  return `${SP16_LIBRARY_ENDPOINT}?${qs.toString()}`;
}

async function rawProbe(key) {
  try {
    const res = await fetch(libraryUrl({ op: 'probe' }), { headers: key ? { 'x-sp16-library-key': key } : {}, cache: 'no-store' });
    if (res.status === 200) return { state: 'open' };
    if (res.status === 401) return { state: 'locked' };
    return { state: 'off' };
  } catch { return { state: 'off', transient: true }; }
}

// The entry probe (stored key, no argument) runs once per page load and is shared by the ARRANGE key and the preview.
// A probe with an explicit key (unlock) always hits the network and refreshes the shared result. A network error is not remembered.
let entryProbe = null;

/** @returns {Promise<'open'|'locked'|'off'>} */
export function probeLibrary(key) {
  if (PUBLIC_EDITION) return Promise.resolve('off');
  if (key === undefined) {
    if (!entryProbe) {
      const p = rawProbe(readStoredKey()).then((r) => { if (r.transient && entryProbe === p) entryProbe = null; return r.state; });
      entryProbe = p;
    }
    return entryProbe;
  }
  return rawProbe(key).then((r) => { if (!r.transient) entryProbe = Promise.resolve(r.state); return r.state; });
}

/** Drops the stored key and the remembered probe result (the next entry probe asks the server again). */
export function forgetKey() {
  storeKey('');
  entryProbe = null;
}

/** @returns {Promise<{status:number, roots:Array}>} */
export async function listLibrary(key = readStoredKey(), opts = {}) {
  if (PUBLIC_EDITION) return { status: 404, roots: [] };
  try {
    const res = await fetch(libraryUrl(opts && opts.fresh ? { op: 'list', fresh: '1' } : { op: 'list' }), { headers: key ? { 'x-sp16-library-key': key } : {}, cache: 'no-store' });
    if (!res.ok) return { status: res.status, roots: [] };
    const data = await res.json();
    const d = data?.defaultProject;
    const defaultProject = d && typeof d.rootId === 'string' && typeof d.path === 'string' ? { rootId: d.rootId, path: d.path } : null;
    return { status: 200, roots: Array.isArray(data?.roots) ? data.roots : [], defaultProject };
  } catch { return { status: 0, roots: [] }; }
}

/** The library metrics index (op=index). @returns {Promise<{status:number, index:object|null}>} 404 = no index built on this server. */
export async function fetchLibraryIndex(key = readStoredKey()) {
  if (PUBLIC_EDITION) return { status: 404, index: null };
  try {
    const res = await fetch(libraryUrl({ op: 'index' }), { headers: key ? { 'x-sp16-library-key': key } : {}, cache: 'no-store' });
    if (!res.ok) return { status: res.status, index: null };
    const data = await res.json();
    return { status: 200, index: data && Array.isArray(data.roots) ? data : null };
  } catch { return { status: 0, index: null }; }
}

/** Fetches bytes (rate-limited). Resolves { status, bytes|null, headers? }. opts: { signal, priority } (see limited); an aborted fetch resolves { status: 0, bytes: null, aborted: true }. */
export function fetchLibraryBytes(params, key = readStoredKey(), opts = {}) {
  if (PUBLIC_EDITION) return Promise.resolve({ status: 404, bytes: null });
  const { signal, priority } = opts || {};
  return limited(async (sig) => {
    try {
      const res = await fetch(libraryUrl(params), { headers: key ? { 'x-sp16-library-key': key } : {}, ...(sig ? { signal: sig } : {}) });
      if (!res.ok) return { status: res.status, bytes: null };
      return { status: 200, bytes: new Uint8Array(await res.arrayBuffer()), headers: res.headers };
    } catch { return sig?.aborted ? { status: 0, bytes: null, aborted: true } : { status: 0, bytes: null }; }
  }, { signal, priority }).catch(() => ({ status: 0, bytes: null, aborted: true }));
}

/**
 * The bare .prj of a .tpkg / .scn plus the package's audio member names (x-sp16-members), without downloading the package.
 * @returns {Promise<{status:number, bytes:Uint8Array|null, members:Set<string>|null}>} members null = the server did not list them (caller falls back to the whole file)
 */
export async function fetchPackageProject(rootId, path, key = readStoredKey(), opts = {}) {
  const r = await fetchLibraryBytes({ op: 'pkg', root: rootId, path }, key, opts);
  let members = null;
  try {
    const raw = r.headers?.get('x-sp16-members');
    if (raw !== null && raw !== undefined) members = new Set(JSON.parse(decodeURIComponent(raw)));
  } catch { members = null; }
  return { status: r.status, bytes: r.bytes, members };
}

/** The ARRANGE LCD shows its SP-16 key only when the library is enabled here: probe 200 or 401. 404 / network error hides it. */
export function useSp16LibraryAvailable(enabled = true) {
  const [available, setAvailable] = useState(false);
  useEffect(() => {
    if (!enabled) return undefined;
    let alive = true;
    probeLibrary().then((s) => { if (alive) setAvailable(s !== 'off'); });
    return () => { alive = false; };
  }, [enabled]);
  return available;
}
