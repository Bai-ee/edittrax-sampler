// Client for the read-only /api/sp16-samples route. The key goes in a header only, never in a URL.
import { readStoredKey } from './sp16-library-client.js';
import { edition } from './sp16-edition.js';

const BASE = '/api/sp16-samples';
// The public edition has no server storage: every call here answers "off" without a request (no /api traffic).
const PUBLIC_EDITION = edition === 'public';

function headersFor(key) {
  return key ? { 'x-sp16-library-key': key } : {};
}

// Returns the parsed index ({v, builtAt, dirs, projects, items}) or { error: 'locked' | 'off' | 'net' }.
export async function fetchSampleIndex(scope, key = readStoredKey()) {
  if (PUBLIC_EDITION) return { error: 'off' };
  try {
    const res = await fetch(`${BASE}?op=index&scope=${encodeURIComponent(scope)}`, { headers: headersFor(key), cache: 'no-cache' });
    if (res.status === 401) return { error: 'locked' };
    if (res.status === 404) return { error: 'off' };
    if (!res.ok) return { error: 'net' };
    return await res.json();
  } catch {
    return { error: 'net' };
  }
}

// Ranged audio fetch -> ArrayBuffer. rangeEnd is an inclusive last byte; maxBytes caps an unranged read.
export async function fetchSampleAudio(id, { signal, maxBytes, rangeEnd, key = readStoredKey() } = {}) {
  if (PUBLIC_EDITION) throw new Error('sample audio 404');
  const headers = headersFor(key);
  const last = Number.isFinite(rangeEnd) ? rangeEnd : (Number.isFinite(maxBytes) ? maxBytes - 1 : null);
  if (last !== null) headers.range = `bytes=0-${last}`;
  const res = await fetch(`${BASE}?op=audio&id=${encodeURIComponent(id)}`, { headers, signal });
  if (!res.ok) throw new Error(`sample audio ${res.status}`);
  return res.arrayBuffer();
}

// Display path for an item: dir/name with the project table resolved by the index (never an absolute path).
export function sampleDisplayPath(index, item) {
  const dir = index?.dirs?.[item.d] ?? '';
  return dir ? `${dir}/${item.n}` : item.n;
}
