// Loop Studio — SP-16 PREVIEW VOX: picks store + "SAVE VOX TO SP16" planner. Pure helpers take injected storage / fetch / decode / post
// (tested under node:test); makeVoxSaveDeps wires the real browser pieces. The server (/api/sp16-vox) writes ONLY to the server library SP16/VOX folder.
//
// Pipeline per pick, sequential: plan (skip reasons) -> fetch FULL file -> decode to 44.1 kHz planar float (single resample) ->
// encode 16-bit WAV (TPDF dither when the source was deeper than 16-bit or was resampled) -> POST.
import { fetchSampleAudio } from './sp16-samples-client.js';
import { decodePcmPartial } from './sp16-vox-pcm.js';
import { wavPartsPcm16Dither } from './wav-encode.js';
import { isPcmExt } from './sp16-vox-ui.js';
import { readStoredKey } from './sp16-library-client.js';
import { edition, libraryWord } from './sp16-edition.js';

export const VOX_PICKS_KEY = 'loop.sp16VoxPicks';
export const VOX_PICKS_CAP = 200;
export const VOX_SAVE_SRC_CAP = 64 * 1024 * 1024; // source file bytes (the server caps the 16-bit result at 64 MB too)
export const VOX_SAVE_MAX_MS = 12 * 60 * 1000;
export const VOX_PHONE_FLOAT_CAP = 96 * 1024 * 1024; // decoded float bytes a phone may hold
export const VOX_OUT_CAP = 64 * 1024 * 1024; // the server's cap on the 16-bit result
export const VOX_SAVE_SR = 44100;
const SAVE_EXTS = new Set(['wav', 'aif', 'aiff', 'mp3', 'm4a']);

// ---------- picks store: [{ id, n (name), proj, z (bytes), ms, savedAs?, savedAt? }] ----------
// savedAs ("<folder>/<file>") marks a pick already written to the server library: SAVE skips it until it is un-picked and picked again.

/** The stored shape of a pick for a prepared index row. */
export const pickFromItem = (item) => ({ id: item.id, n: item.name, proj: item.project || '', z: item.size || 0, ms: item.ms || 0 });

const cleanPick = (p) => (p && typeof p.id === 'string' && /^[0-9a-f]{16}$/.test(p.id) && typeof p.n === 'string'
  ? {
    id: p.id, n: p.n, proj: typeof p.proj === 'string' ? p.proj : '', z: Number.isFinite(p.z) ? p.z : 0, ms: Number.isFinite(p.ms) ? p.ms : 0,
    ...(typeof p.savedAs === 'string' && p.savedAs ? { savedAs: p.savedAs.slice(0, 200), savedAt: Number.isFinite(p.savedAt) ? p.savedAt : 0 } : {}),
  }
  : null);

export function readPicks(storage) {
  try {
    const raw = JSON.parse(storage?.getItem(VOX_PICKS_KEY) || '[]');
    const seen = new Set();
    const out = [];
    for (const p of Array.isArray(raw) ? raw : []) {
      const c = cleanPick(p);
      if (c && !seen.has(c.id)) { seen.add(c.id); out.push(c); }
      if (out.length >= VOX_PICKS_CAP) break;
    }
    return out;
  } catch { return []; }
}

export function writePicks(storage, picks) {
  try { storage?.setItem(VOX_PICKS_KEY, JSON.stringify(picks.slice(0, VOX_PICKS_CAP))); return true; } catch { return false; }
}

export const isPicked = (picks, id) => picks.some((p) => p.id === id);

/** Toggles a pick. At the cap a new pick is refused: { picks (unchanged), on:false, full:true }. */
export function togglePick(picks, item) {
  if (isPicked(picks, item.id)) return { picks: picks.filter((p) => p.id !== item.id), on: false, full: false };
  if (picks.length >= VOX_PICKS_CAP) return { picks, on: false, full: true };
  return { picks: [...picks, pickFromItem(item)], on: true, full: false };
}

/** Picks -> [{ pick, item|null, missing }]; MISSING = not in the current index, or the file's size changed (it was moved or replaced). */
export function pickRows(picks, items) {
  const byId = new Map(items.map((it) => [it.id, it]));
  return picks.map((pick) => {
    const item = byId.get(pick.id) || null;
    const missing = !item || (pick.z > 0 && item.size > 0 && item.size !== pick.z);
    return { pick, item: missing ? null : item, missing };
  });
}

// ---------- save planning ----------

/** Original basename with a .wav extension. */
export const saveFileName = (name) => `${String(name || 'VOX').replace(/\.[A-Za-z0-9]{1,5}$/, '') || 'VOX'}.wav`;

/** Project folder for a pick: its project, else the last folder of its path, else LOOSE (the server sanitizes the rest). */
export function saveProject(pick, item) {
  const raw = pick?.proj || item?.project || String(item?.dir || '').split('/').filter(Boolean).pop() || '';
  const clean = String(raw).normalize('NFKD').replace(/[^A-Za-z0-9 _()-]+/g, '_').replace(/^[ _-]+|[ _-]+$/g, '');
  return !clean || /backup/i.test(raw) ? 'LOOSE' : raw; // the server refuses "backup" paths and empty names
}

/** Bytes of the 16-bit WAV a source will become (44.1 kHz, at most 2 channels). */
export const predictOutBytes = (ms, ch) => Math.ceil(ms * (VOX_SAVE_SR / 1000)) * Math.min(2, Math.max(1, ch || 2)) * 2 + 44;
const floatBytes = (frames, ch) => frames * Math.min(2, Math.max(1, ch || 2)) * 4;

/** Skip reason (shown to the user) or null when the pick can be saved. Duration-based checks need ms; the rest wait for the decode. */
export function planSkip(item, { phone = false } = {}) {
  if (!item) return 'MISSING';
  if (!SAVE_EXTS.has(item.ext)) return 'NOT AUDIO';
  if (item.size > VOX_SAVE_SRC_CAP) return 'TOO BIG';
  if (item.ms > VOX_SAVE_MAX_MS) return 'TOO LONG';
  if (item.ms > 0) {
    if (predictOutBytes(item.ms, item.ch) > VOX_OUT_CAP) return 'TOO LONG FOR SP16';
    if (phone && floatBytes(Math.ceil((item.ms * VOX_SAVE_SR) / 1000), item.ch) > VOX_PHONE_FLOAT_CAP) return 'TOO BIG FOR PHONE';
  }
  return null;
}

/** Same checks on the decoded audio (when the index had no duration). */
export function planSkipDecoded(channels, { phone = false } = {}) {
  const frames = channels?.[0]?.length || 0;
  if (frames * Math.min(2, channels.length) * 2 + 44 > VOX_OUT_CAP) return 'TOO LONG FOR SP16';
  if (phone && floatBytes(frames, channels.length) > VOX_PHONE_FLOAT_CAP) return 'TOO BIG FOR PHONE';
  return null;
}

/** Bit-exact 16-bit WAV for native 16-bit sources: x * 32768 undoes the decoder's / 32768 (no 0x7fff rescale, no dither). */
function encodeWavPcm16Exact({ channels, sampleRate }) {
  const nc = Math.min(2, channels.length);
  const frames = channels[0].length;
  const out = new Uint8Array(44 + frames * nc * 2);
  const v = new DataView(out.buffer);
  const tag = (o, t) => { for (let i = 0; i < 4; i += 1) v.setUint8(o + i, t.charCodeAt(i)); };
  tag(0, 'RIFF'); v.setUint32(4, 36 + frames * nc * 2, true); tag(8, 'WAVE'); tag(12, 'fmt ');
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, nc, true); v.setUint32(24, sampleRate, true);
  v.setUint32(28, sampleRate * nc * 2, true); v.setUint16(32, nc * 2, true); v.setUint16(34, 16, true); tag(36, 'data'); v.setUint32(40, frames * nc * 2, true);
  let o = 44;
  for (let f = 0; f < frames; f += 1) {
    for (let c = 0; c < nc; c += 1) {
      const x = Math.round(channels[c][f] * 32768);
      v.setInt16(o, x > 32767 ? 32767 : x < -32768 ? -32768 : x, true);
      o += 2;
    }
  }
  return out;
}

/** Decoded planar float -> WAV bytes (parts for a Blob). Dither only when the word length drops (source > 16-bit) or the audio was resampled. */
export function encodeVoxWav({ channels, sampleRate = VOX_SAVE_SR, bits = 0, resampled = false }) {
  if (bits > 0 && bits <= 16 && !resampled && sampleRate === VOX_SAVE_SR) return [encodeWavPcm16Exact({ channels, sampleRate })];
  return wavPartsPcm16Dither({ channelData: channels, sampleRate });
}

/**
 * Saves entries one at a time. Never throws for a single item: each ends as saved / failed / skipped.
 * @param {Array<{pick, item|null}>} entries
 * @param {object} deps
 * @param {(item) => Promise<ArrayBuffer>} deps.fetchFull
 * @param {(bytes:ArrayBuffer, item) => Promise<{channels:Float32Array[], sampleRate:number, bits:number, resampled:boolean}>} deps.decode
 * @param {(args:{id, name, project, parts:Array}) => Promise<{file:string, folder:string}>} deps.post  throws Error(reason) on failure
 * @param {(p:{index:number, total:number, id:string}) => void} [onProgress]  called before each item
 * @param {(r:object) => void} [onResult]  called as each item finishes (so a caller that goes away mid-run keeps the saved markers)
 * @param {{phone?:boolean, shouldStop?:() => boolean}} [opts]
 * @returns {Promise<Array<{id, status:'saved'|'already'|'failed'|'skipped', reason?:string, file?:string, folder?:string}>>}
 */
export async function runSaveVox(entries, deps, onProgress = () => {}, { phone = false, shouldStop = () => false, onResult = () => {} } = {}) {
  const results = [];
  for (let i = 0; i < entries.length; i += 1) {
    if (shouldStop()) break;
    const { pick, item } = entries[i];
    onProgress({ index: i + 1, total: entries.length, id: pick.id });
    const done = (r) => { results.push(r); onResult(r); };
    if (pick.savedAs) { done({ id: pick.id, status: 'already', file: pick.savedAs }); continue; }
    const skip = planSkip(item, { phone });
    if (skip) { done({ id: pick.id, status: 'skipped', reason: skip }); continue; }
    try {
      let bytes = await deps.fetchFull(item);
      const dec = await deps.decode(bytes, item);
      bytes = null; // the compressed source is no longer needed while the float audio is encoded
      const late = planSkipDecoded(dec.channels, { phone });
      if (late) { done({ id: pick.id, status: 'skipped', reason: late }); continue; }
      const parts = encodeVoxWav(dec);
      const out = await deps.post({ name: saveFileName(item.name), project: saveProject(pick, item), parts });
      done({ id: pick.id, status: 'saved', file: out?.file, folder: out?.folder });
    } catch (err) {
      done({ id: pick.id, status: 'failed', reason: String(err?.message || 'FAILED').toUpperCase().slice(0, 40) });
    }
  }
  return results;
}

/** Short status line: "SAVED 3 TO server library SP16/VOX", or "SAVED 18, 2 FAILED" (reasons live in the row tags). */
export function saveSummary(results) {
  const saved = results.filter((r) => r.status === 'saved').length;
  const already = results.filter((r) => r.status === 'already').length;
  const bad = results.filter((r) => r.status === 'failed' || r.status === 'skipped').length;
  if (!results.length) return { text: '', ok: true, sticky: false };
  if (!bad) return { text: saved ? `SAVED ${saved} TO ${libraryWord} SP16/VOX` : 'ALREADY SAVED', ok: true, sticky: false };
  return { text: `${saved ? `SAVED ${saved}, ` : ''}${bad} FAILED`, ok: false, sticky: true };
}

// ---------- real wiring (browser) ----------

const POST_ERRORS = {
  401: 'LOCKED', 403: 'REFUSED', 404: 'SAVE OFF', 408: 'TIMED OUT', 409: 'BUSY', 413: 'TOO BIG', 415: 'REFUSED', 422: 'BAD WAV', 400: 'BAD NAME', 503: `${libraryWord} OFF`, 507: 'VOX FULL',
};

async function resampleTo44k(channels, sampleRate) {
  const OAC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
  const len = channels[0].length;
  const buf = new OAC(channels.length, 1, sampleRate).createBuffer(channels.length, len, sampleRate);
  channels.forEach((d, c) => buf.copyToChannel(d, c));
  const off = new OAC(channels.length, Math.max(1, Math.ceil((len * VOX_SAVE_SR) / sampleRate)), VOX_SAVE_SR);
  const src = off.createBufferSource();
  src.buffer = buf;
  src.connect(off.destination);
  src.start();
  const out = await off.startRendering();
  return Array.from({ length: out.numberOfChannels }, (_, c) => out.getChannelData(c));
}

export function makeVoxSaveDeps({ key = readStoredKey() } = {}) {
  return {
    fetchFull: (item) => fetchSampleAudio(item.id, { key }),
    decode: async (bytes, item) => {
      const OAC = typeof window !== 'undefined' ? (window.OfflineAudioContext || window.webkitOfflineAudioContext) : null;
      if (!OAC) throw new Error('no audio');
      if (isPcmExt(item.ext)) {
        const dec = decodePcmPartial(bytes, { maxSeconds: VOX_SAVE_MAX_MS / 1000 });
        if (dec.sampleRate === VOX_SAVE_SR) return { channels: dec.channels, sampleRate: VOX_SAVE_SR, bits: dec.bits, resampled: false };
        return { channels: await resampleTo44k(dec.channels, dec.sampleRate), sampleRate: VOX_SAVE_SR, bits: dec.bits, resampled: true };
      }
      // mp3 / m4a: decode on a 44.1 kHz context so the browser does the one resample. Lossy source: always dithered (bits 0).
      const buf = await new OAC(2, 1, VOX_SAVE_SR).decodeAudioData(bytes);
      return { channels: Array.from({ length: Math.min(2, buf.numberOfChannels) }, (_, c) => buf.getChannelData(c)), sampleRate: VOX_SAVE_SR, bits: 0, resampled: true };
    },
    post: async ({ name, project, parts }) => {
      if (edition === 'public') throw new Error(POST_ERRORS[404] || 'SERVER 404'); // no server storage in the public edition: no request
      const headers = { 'content-type': 'audio/wav' };
      if (key) headers['x-sp16-library-key'] = key;
      const res = await fetch(`/api/sp16-vox?name=${encodeURIComponent(name)}&project=${encodeURIComponent(project)}`, { method: 'POST', headers, body: new Blob(parts, { type: 'audio/wav' }) });
      if (!res.ok) throw new Error(POST_ERRORS[res.status] || `SERVER ${res.status}`);
      const j = await res.json().catch(() => null);
      if (!j?.ok) throw new Error('SERVER ERROR');
      return j;
    },
  };
}
