// Loop Studio — SP-16 PREVIEW sample helpers: header sniff, sample source rule, load guard, decode cache eviction.

import { resolveSamplePath } from './sp16-project-reader.js';
import { containerOf, chunksOf } from './audio-header.js';

/** Native sample rate of a WAV or AIFF file from its header; 0 when unknown. */
export function sniffSampleRate(bytes) {
  try {
    const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    if (bytes.length < 16) return 0;
    const kind = containerOf(bytes);
    if (kind === 'wav') {
      for (const { id, size, body } of chunksOf(bytes, { little: true })) {
        if (id === 'fmt ' && size >= 8) return v.getUint32(body + 4, true);
      }
    } else if (kind === 'aiff') {
      for (const { id, size, body } of chunksOf(bytes, { little: false })) {
        if (id === 'COMM' && size >= 18) {
          const o = body + 8; // channels(2) frames(4) bits(2), then the 80-bit extended rate
          const exp = v.getUint16(o, false) & 0x7fff;
          const mant = v.getUint32(o + 2, false);
          return Math.round(mant * 2 ** (exp - 16383 - 31));
        }
      }
    }
  } catch { /* fall through */ }
  return 0;
}

/**
 * Where a pad's sample comes from.
 *  { kind:'pkg', rel }  bytes live in project.samples (a .tpkg/.scn); rel is the Map key
 *  { kind:'pkgmember', name } the package stays on the server; the member is fetched with op=pkgmember (members = Set of names)
 *  { kind:'lib', ref }  the library route's op=sample (a $Int0/%Smp or $Ext0/%Smp ref)
 *  null                 cannot be placed (empty pad, %Tmp, unknown namespace) -> the pad shows the missing mark
 */
export function sampleSourceFor(pad, samples, members) {
  const hit = resolveSamplePath(pad?.sample, { tpkgSamples: samples, tpkgMembers: members });
  if (hit.where === 'package') return { kind: 'pkg', rel: hit.key };
  if (hit.where === 'pkgmember') return { kind: 'pkgmember', name: hit.name };
  if (hit.where === 'library' && (pad.sample.namespace === '$Int0/%Smp' || pad.sample.namespace === '$Ext0/%Smp')) return { kind: 'lib', ref: hit.ref };
  return null;
}

/**
 * True when a pad is a SAMPLE track the preview may play. MIDI and THRU tracks (`trackMode` Midi / Thru, or `instrument` Midi / Thru on
 * files without a trackMode) send MIDI or pass live input on the unit; they often keep a stale `audioSourceUrl` that must never sound.
 * A pad with no trackMode at all (older files, synthetic data) counts as a sample track.
 */
export function padPlays(pad) {
  if (!pad) return false;
  if (pad.trackMode !== undefined && pad.trackMode !== null && pad.trackMode !== 'Sample') return false;
  if (pad.trackMode === undefined && (pad.instrument === 'Midi' || pad.instrument === 'Thru')) return false;
  return true;
}

/** Short pad label: the sample file name without extension, else null. */
export function padSampleName(pad) {
  const s = pad?.sample;
  if (!s || !s.relPath) return null;
  return s.relPath.split('/').pop().replace(/\.[A-Za-z0-9]+$/, '');
}

/** Generation counter: bump() invalidates every token handed out before it; isCurrent(token) is false for stale ones. */
export function createGuard() {
  let g = 0;
  return { bump: () => { g += 1; return g; }, current: () => g, isCurrent: (t) => t === g };
}

/**
 * Scheduler clock repair. A throttled (background) tab can leave `nextTime` far behind `now`; firing every missed step
 * in one burst is audible. When it lags by more than one lookahead, restart `lead` seconds ahead instead.
 */
export function resyncNextTime(nextTime, now, lookahead, lead = 0.02) {
  return now - nextTime > lookahead ? now + lead : nextTime;
}

/** Bytes of decoded PCM as Float32 (what the AudioBuffer holds). */
export function pcmBytes(buffer) {
  return buffer ? buffer.length * buffer.numberOfChannels * 4 : 0;
}

/**
 * Which decoded entries to drop to get under `budgetBytes`: least recently used first, never a protected key
 * (displayed or queued scenes). entries: [{ key, bytes, lastUsed }]. Returns the keys to evict.
 */
export function planEviction(entries, budgetBytes, protectedKeys = new Set()) {
  let total = entries.reduce((n, e) => n + e.bytes, 0);
  const out = [];
  for (const e of entries.filter((x) => !protectedKeys.has(x.key)).sort((a, b) => a.lastUsed - b.lastUsed)) {
    if (total <= budgetBytes) break;
    out.push(e.key);
    total -= e.bytes;
  }
  return out;
}

/** The ArrayBuffer to hand decodeAudioData (it detaches what it gets). `owned` bytes that fill their buffer are passed as-is; views are copied. */
export function decodableBuffer(bytes, owned = false) {
  if (owned && bytes.byteOffset === 0 && bytes.byteLength === bytes.buffer.byteLength) return bytes.buffer;
  return bytes.slice().buffer;
}
