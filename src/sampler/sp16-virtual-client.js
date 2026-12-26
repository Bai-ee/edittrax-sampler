// Browser client for SEND TO VIRTUAL SP16 (POST /api/sp16-virtual): uploads the built .tpkg bytes with the library key.
// Pure helpers; the caller passes fetch/key so they run in node tests.
import { edition, libraryWord } from './sp16-edition.js';
export const SP16_VIRTUAL_ENDPOINT = '/api/sp16-virtual';
// The public edition has no server storage: every call here answers "off" without a request (no /api traffic).
const PUBLIC_EDITION = edition === 'public';

const ERROR_TEXT = {
  401: 'LIBRARY LOCKED: ENTER THE KEY IN SP-16 PREVIEW',
  404: 'VIRTUAL SP16 IS OFF ON THIS SERVER',
  403: 'REFUSED: OPEN THIS PAGE FROM THE SERVER ITSELF',
  409: 'ANOTHER UPLOAD IS RUNNING',
  413: 'PACKAGE TOO BIG (1 GB CAP)',
  415: 'NOT A VALID .TPKG',
};

/** Uploads bytes; resolves { ok:true, file, bytes, rootId, path, inLibrary } (rootId/path null when no library root lists the file) or { ok:false, status, message }. Never throws. */
export async function sendToVirtualSp16(bytes, name, { key = '', fetchImpl = fetch, signal } = {}) {
  if (PUBLIC_EDITION) return virtualOff();
  try {
    const res = await fetchImpl(`${SP16_VIRTUAL_ENDPOINT}?name=${encodeURIComponent(String(name || 'EXPORT').replace(/\.tpkg$/i, ''))}`, {
      method: 'POST',
      headers: { 'content-type': 'application/zip', ...(key ? { 'x-sp16-library-key': key } : {}) },
      body: bytes,
      cache: 'no-store',
      ...(signal ? { signal } : {}),
    });
    let data = null;
    try { data = await res.json(); } catch { data = null; }
    if (res.ok && data?.ok && data.file) {
      const inLibrary = !!(data.rootId && data.path) && data.inLibrary !== false;
      return { ok: true, file: data.file, bytes: data.bytes, rootId: inLibrary ? data.rootId : null, path: inLibrary ? data.path : null, inLibrary };
    }
    const detail = data?.error && res.status !== 401 && res.status !== 404 ? `: ${String(data.error).toUpperCase()}` : '';
    return { ok: false, status: res.status, message: ERROR_TEXT[res.status] ? `${ERROR_TEXT[res.status]}` : `UPLOAD FAILED (${res.status})${detail}` };
  } catch (err) {
    return { ok: false, status: 0, message: `UPLOAD FAILED: ${String(err?.message || err).toUpperCase().slice(0, 60)}` };
  }
}

const virtualOff = () => ({ ok: false, status: 404, message: ERROR_TEXT[404] });

/** The LCD line shown after a successful send. A file no library root contains is still saved: say so, it is not a failure. */
export function savedText(file, { inLibrary = true } = {}) {
  return `SAVED VIRTUAL SP16/${file}${inLibrary ? '' : ' (NOT IN LIBRARY LIST)'}`;
}

const EDIT_ERROR_TEXT = {
  ...ERROR_TEXT,
  400: 'BAD TEMPO EDIT',
  404: 'VIRTUAL SP16 IS OFF OR THE SOURCE IS GONE',
  422: 'CANNOT SAVE THIS FILE (OPEN THE .TPKG)',
};

/**
 * SAVE TO VIRTUAL for a tempo edit: the server patches the bpm leaves of the library package at { rootId, path } and writes a NEW "<stem> EDIT" file.
 * `edits` = { projectBpm?, sceneBpm: { [slot]: bpm } }. Resolves { ok:true, file, rootId, path, inLibrary, indexing } or { ok:false, status, message }. Never throws.
 */
export async function saveTempoEditToVirtual({ rootId, path, edits }, { key = '', fetchImpl = fetch, signal } = {}) {
  if (PUBLIC_EDITION) return virtualOff();
  try {
    const res = await fetchImpl(SP16_VIRTUAL_ENDPOINT, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...(key ? { 'x-sp16-library-key': key } : {}) },
      body: JSON.stringify({ rootId, path, edits }),
      cache: 'no-store',
      ...(signal ? { signal } : {}),
    });
    let data = null;
    try { data = await res.json(); } catch { data = null; }
    if (res.ok && data?.ok && data.file) {
      const inLibrary = !!(data.rootId && data.path) && data.inLibrary !== false;
      return { ok: true, file: data.file, rootId: inLibrary ? data.rootId : null, path: inLibrary ? data.path : null, inLibrary, indexing: data.indexing };
    }
    const detail = data?.error && ![401, 404, 422].includes(res.status) ? `: ${String(data.error).toUpperCase().slice(0, 40)}` : '';
    return { ok: false, status: res.status, message: EDIT_ERROR_TEXT[res.status] && !detail ? EDIT_ERROR_TEXT[res.status] : `SAVE FAILED (${res.status})${detail}` };
  } catch (err) {
    return { ok: false, status: 0, message: `SAVE FAILED: ${String(err?.message || err).toUpperCase().slice(0, 60)}` };
  }
}

const PATTERN_ERROR_TEXT = {
  ...ERROR_TEXT,
  400: 'BAD EDIT',
  404: 'VIRTUAL SP16 IS OFF OR THE SOURCE IS GONE',
  422: 'CANNOT SAVE THIS EDIT',
};

/**
 * SAVE TO VIRTUAL for pattern edits: the server applies the compact edit list `ops` (see sp16-pattern-edit.js) to the project at { rootId, path }
 * (a .tpkg or .prj of the library) and writes a NEW "<stem> EDIT" .tpkg with the project and its samples. `edits` = optional tempo edits.
 * Resolves { ok:true, file, rootId, path, inLibrary, indexing, missing:[refs], samples } or { ok:false, status, message }. Never throws.
 */
export async function savePatternEditsToVirtual({ rootId, path, ops, edits }, { key = '', fetchImpl = fetch, signal } = {}) {
  if (PUBLIC_EDITION) return virtualOff();
  try {
    const res = await fetchImpl(SP16_VIRTUAL_ENDPOINT, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...(key ? { 'x-sp16-library-key': key } : {}) },
      body: JSON.stringify({ rootId, path, ops, ...(edits ? { edits } : {}) }),
      cache: 'no-store',
      ...(signal ? { signal } : {}),
    });
    let data = null;
    try { data = await res.json(); } catch { data = null; }
    if (res.ok && data?.ok && data.file) {
      const inLibrary = !!(data.rootId && data.path) && data.inLibrary !== false;
      return {
        ok: true, file: data.file, rootId: inLibrary ? data.rootId : null, path: inLibrary ? data.path : null, inLibrary, indexing: data.indexing, missing: Array.isArray(data.missing) ? data.missing : [], samples: data.samples ?? 0,
        unverified: Array.isArray(data.unverified) ? data.unverified : [], virtualOnly: !!data.virtualOnly, note: typeof data.note === 'string' ? data.note : '',
      };
    }
    if (data?.code === 'FX_REFUSED' || data?.code === 'TRACK_REFUSED') { // one FX / track op was refused: its reason, and which op (the caller drops it and keeps the rest)
      return { ok: false, status: res.status, code: 'FX_REFUSED', opIndex: Number.isInteger(data.opIndex) ? data.opIndex : null, message: `${data.code === 'TRACK_REFUSED' ? 'TRACK' : 'FX'} EDIT REFUSED: ${String(data.error || '').toUpperCase().slice(0, 90)}` };
    }
    const detail = data?.error && ![401, 404].includes(res.status) ? `: ${String(data.error).toUpperCase().slice(0, 40)}` : '';
    return { ok: false, status: res.status, message: PATTERN_ERROR_TEXT[res.status] && !detail ? PATTERN_ERROR_TEXT[res.status] : `SAVE FAILED (${res.status})${detail}` };
  } catch (err) {
    return { ok: false, status: 0, message: `SAVE FAILED: ${String(err?.message || err).toUpperCase().slice(0, 60)}` };
  }
}

/** The LCD line after a pattern-edit save: the file, how many referenced samples could not be bundled, and what is UNVERIFIED (long pattern, probability) or virtual-only (estimated sample sidecars). */
export function savedEditText(file, {
  inLibrary = true, missing = [], unverified = [], virtualOnly = false,
} = {}) {
  const miss = missing.length ? ` (${missing.length} SAMPLE${missing.length === 1 ? '' : 'S'} MISSING)` : '';
  const flags = [...unverified.map((u) => String(u).replace(/-/g, ' ').toUpperCase()), ...(virtualOnly ? ['VIRTUAL ONLY'] : [])];
  return `${savedText(file, { inLibrary })}${miss}${flags.length ? ` UNVERIFIED: ${flags.join(', ')}` : ''}`;
}

/**
 * SAVE TO USB backup: posts the saved .prj to the server library (VIRTUAL SP16/USB BACKUPS/<stick>/). Resolves { ok:true, file, path } or
 * { ok:false, status, message } (status 0 = the server or server library could not be reached). Never throws.
 */
export async function backupUsbSave(bytes, { stick, name }, { key = '', fetchImpl = fetch, signal } = {}) {
  if (PUBLIC_EDITION) return { ok: false, status: 404, message: `${libraryWord} BACKUP IS OFF HERE` };
  try {
    const q = new URLSearchParams({ usbBackup: '1', stick: String(stick || 'USB'), name: String(name || 'PROJECT.prj') });
    const res = await fetchImpl(`${SP16_VIRTUAL_ENDPOINT}?${q}`, {
      method: 'POST',
      headers: { 'content-type': 'application/octet-stream', ...(key ? { 'x-sp16-library-key': key } : {}) },
      body: bytes,
      cache: 'no-store',
      ...(signal ? { signal } : {}),
    });
    let data = null;
    try { data = await res.json(); } catch { data = null; }
    if (res.ok && data?.ok && data.file) return { ok: true, file: data.file, path: data.path };
    return { ok: false, status: res.status, message: res.status === 404 ? `${libraryWord} BACKUP IS OFF HERE` : `${libraryWord} BACKUP FAILED (${res.status})` };
  } catch {
    return { ok: false, status: 0, message: `${libraryWord} NOT REACHABLE` };
  }
}
