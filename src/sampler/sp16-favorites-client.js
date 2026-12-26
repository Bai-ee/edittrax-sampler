// Loop Studio: browser client for the SP-16 FAV folders store (app/api/sp16-favorites/route.js).
// Same library key header as the library client. Plain module (no React) so it also runs under node:test with a mocked fetch.

import { edition } from './sp16-edition.js';

export const SP16_FAVORITES_ENDPOINT = '/api/sp16-favorites';
// The public edition has no server storage: every call here answers "off" without a request (no /api traffic).
const PUBLIC_EDITION = edition === 'public';
const KEY_STORAGE = 'loop.sp16LibraryKey'; // the library client's key (not imported: that module pulls in React)

function readStoredKey() {
  try { return globalThis.localStorage?.getItem(KEY_STORAGE) || ''; } catch { return ''; }
}

function headers(key, json) {
  const h = {};
  if (key) h['x-sp16-library-key'] = key;
  if (json) h['content-type'] = 'application/json';
  return h;
}

async function parse(res) {
  let data = null;
  try { data = await res.json(); } catch { data = null; }
  return data;
}

/** @returns {Promise<{status:number, doc:object|null}>} 404 = FAV storage is off here, 401 = locked, 0 = network error. */
export async function fetchFavorites({ key = readStoredKey(), fetchImpl = globalThis.fetch } = {}) {
  if (PUBLIC_EDITION) return { status: 404, doc: null };
  try {
    const res = await fetchImpl(SP16_FAVORITES_ENDPOINT, { headers: headers(key), cache: 'no-store' });
    if (!res.ok) return { status: res.status, doc: null };
    const doc = await parse(res);
    return { status: 200, doc: doc && Array.isArray(doc.folders) ? doc : null };
  } catch { return { status: 0, doc: null }; }
}

async function post(op, payload, baseRev, key, fetchImpl) {
  if (PUBLIC_EDITION) return { status: 404, doc: null, code: null };
  try {
    const res = await fetchImpl(SP16_FAVORITES_ENDPOINT, {
      method: 'POST', headers: headers(key, true), cache: 'no-store', body: JSON.stringify({ ...payload, op, baseRev }),
    });
    const data = await parse(res);
    if (res.ok) return { status: 200, doc: data?.doc || null, result: data?.result || {} };
    return { status: res.status, doc: data?.doc || null, code: data?.code || null, error: data?.error || null };
  } catch { return { status: 0, doc: null, code: null }; }
}

/**
 * One write. `baseRev` is the rev the caller last saw. On a 409 REV mismatch it refetches and re-applies ONCE
 * (every op is id-based or deduped, so a re-apply is safe). 409 FULL / FOLDERS_FULL / STARS_FULL are returned, never retried.
 * @returns {Promise<{status:number, doc:object|null, result?:object, code?:string|null, error?:string|null, retried?:boolean}>}
 */
export async function favoritesOp(op, payload = {}, baseRev, { key = readStoredKey(), fetchImpl = globalThis.fetch } = {}) {
  const first = await post(op, payload, baseRev, key, fetchImpl);
  if (first.status !== 409 || first.code !== 'REV') return first;
  const fresh = first.doc ? { status: 200, doc: first.doc } : await fetchFavorites({ key, fetchImpl });
  if (!fresh.doc) return first;
  const second = await post(op, payload, fresh.doc.rev, key, fetchImpl);
  return { ...second, retried: true };
}

export const SP16_EXPORT_ENDPOINT = '/api/sp16-export';

/**
 * SAVE TO SP16: the server builds the folder's master .tpkg and writes it as a NEW file on the server library (never overwrites).
 * `target: 'virtual'` writes into the VIRTUAL SP16 folder instead (and the server re-indexes the library).
 * 404 = export is off here, 401 = locked, 409 code BUSY = another export is running, 0 = network error.
 * @returns {Promise<{status:number, ok:boolean, file?:string, bytes?:number, report?:{missing:Array, warnings:Array, ramMB:number|null}, error?:string|null, code?:string|null}>}
 */
export async function saveFolderToSp16(folderId, { key = readStoredKey(), fetchImpl = globalThis.fetch, target, onProgress } = {}) {
  if (PUBLIC_EDITION) return { status: 404, ok: false, error: null, code: null };
  try {
    const payload = target ? { op: 'exportFolder', folderId, target } : { op: 'exportFolder', folderId };
    if (onProgress) payload.stream = true; // the server answers NDJSON progress lines, then a { final: { status, body } } line
    const res = await fetchImpl(SP16_EXPORT_ENDPOINT, { method: 'POST', headers: headers(key, true), cache: 'no-store', body: JSON.stringify(payload) });
    let status = res.status;
    let data;
    if (onProgress && res.ok && res.body?.getReader && /ndjson/.test(res.headers?.get?.('content-type') || '')) {
      const final = await readProgressStream(res.body, onProgress);
      if (!final) return { status: 0, ok: false, error: 'network error', code: null };
      status = final.status;
      data = final.body;
    } else data = await parse(res);
    if (status >= 200 && status < 300 && data?.ok) return { status, ok: true, file: data.file, bytes: data.bytes, report: data.report, indexing: data.indexing, error: null };
    return { status, ok: false, error: data?.error || null, code: data?.code || null, report: data?.report };
  } catch { return { status: 0, ok: false, error: 'network error', code: null }; }
}

/** Reads NDJSON lines ({ e } progress, { final }) and returns the final { status, body } (null when the stream ended without one). */
async function readProgressStream(stream, onProgress) {
  const reader = stream.getReader();
  const dec = new TextDecoder();
  let buf = '';
  let final = null;
  const take = (line) => {
    if (!line.trim()) return;
    let o = null;
    try { o = JSON.parse(line); } catch { return; }
    if (o?.final) final = o.final;
    else if (o?.e) { try { onProgress(o.e); } catch { /* listener only */ } }
  };
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    let nl = buf.indexOf('\n');
    while (nl >= 0) { take(buf.slice(0, nl)); buf = buf.slice(nl + 1); nl = buf.indexOf('\n'); }
  }
  take(buf);
  return final;
}
