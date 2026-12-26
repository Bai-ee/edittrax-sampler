// SP-16 boot (loading) sequence: pure timing and state helpers (no DOM, no React). Sp16Boot.jsx owns the DOM side.
// The sequence plays once per page session (sessionStorage flag) while the project loads, then hands over to the live unit.

export const BOOT_FLAG = 'sp16.bootPlayed';
export const MIN_MS = 2800; // the bar never reaches READY sooner than this, so a cached load still reads as a boot
export const SWEEP_MS = 2400; // the key cascade spans this long, bottom-left to top-right
export const READY_HOLD_MS = 350; // READY shows this long before the LCD fades
export const FADE_MS = 300; // LCD overlay fade and unit un-dim
export const ABORT_FADE_MS = 200; // a failed or idle load hands over faster
export const IDLE_GRACE_MS = 5000; // library open, nothing loading and the load state unchanged this long (slow index, or nothing to open): no boot
export const SAMPLE_CAP_MS = 9000; // a parsed project does not wait longer than this for slow sample decodes (they keep loading behind the live unit)
export const MAX_MS = 30000; // safety cap: never hold the overlay longer than this
export const TIMED_FALLBACK_MS = 6000; // no progress signal at all: the bar eases toward 90% over this long

// True when the boot has not played yet in this page session. `storage` is sessionStorage (or a stand-in); a blocked store plays it.
export function shouldPlayBoot(storage) {
  try { return !storage || storage.getItem(BOOT_FLAG) !== '1'; } catch { return true; }
}

export function markBootPlayed(storage) {
  try { storage?.setItem(BOOT_FLAG, '1'); } catch { /* private mode: it just plays again next time */ }
}

// "SAMPLES 3/8" (the preview's own sample line) -> { done, total } | null
export function parseSampleProgress(text) {
  const m = /^SAMPLES (\d+)\/(\d+)$/.exec(String(text || ''));
  if (!m) return null;
  const total = Number(m[2]);
  return total > 0 ? { done: Math.min(Number(m[1]), total), total } : null;
}

// A load message that is neither empty nor a LOADING line is the unit's own error state (LOAD FAILED, EMPTY, ...).
export function isLoadFailure(loadMsg) {
  const m = String(loadMsg || '');
  return m !== '' && !/^LOADING/.test(m);
}

// Real load progress 0..1 from what the unit already knows, or null while nothing has started.
// in: { lock: checking|open|locked|off, listBusy, loadMsg, loaded (project parsed), samples: { done, total } | null }
export function realProgress(s) {
  if (s.loaded) {
    const p = s.samples && s.samples.total > 0 ? s.samples.done / s.samples.total : 1;
    return 0.6 + 0.4 * Math.max(0, Math.min(1, p));
  }
  if (/^LOADING/.test(String(s.loadMsg || ''))) return 0.3;
  if (s.lock === 'open') return s.listBusy ? 0.15 : 0.2;
  return s.lock === 'checking' ? 0.05 : null;
}

// What the boot does next. 'wait' | 'ready' (load finished) | 'abort' (failure, locked / off, or nothing to load).
// in: realProgress inputs + { elapsedMs (since the boot began), quietMs (since the load state last changed) }
export function bootDecision(s) {
  if (isLoadFailure(s.loadMsg)) return 'abort';
  if (s.lock === 'locked' || s.lock === 'off') return 'abort';
  if (s.loaded) {
    const done = !s.samples || s.samples.done >= s.samples.total || s.elapsedMs >= SAMPLE_CAP_MS;
    return done ? 'ready' : 'wait';
  }
  const nothingComing = s.lock === 'open' && !s.listBusy && !/^LOADING/.test(String(s.loadMsg || ''));
  if (nothingComing && s.quietMs >= IDLE_GRACE_MS) return 'abort';
  if (s.elapsedMs >= MAX_MS) return 'abort';
  return 'wait';
}

const easeOut = (t) => 1 - (1 - t) * (1 - t);
const clamp01 = (x) => Math.max(0, Math.min(1, x));

// The bar fill 0..1: follows the real progress but is paced so it cannot finish before MIN_MS, never moves backwards.
// `real` null = no signal: a timed fill that stops at 0.9 until the load is done.
export function barValue({ real, elapsedMs, prev = 0, finished = false }) {
  if (finished) return 1;
  const paced = easeOut(clamp01(elapsedMs / MIN_MS));
  const timed = 0.9 * easeOut(clamp01(elapsedMs / TIMED_FALLBACK_MS));
  const target = real === null || real === undefined ? timed : Math.min(real, paced) * 0.97;
  return Math.max(prev, clamp01(target));
}

// May the boot show READY yet? (decision ready and the minimum time is up)
export function canShowReady(decision, elapsedMs) {
  return decision === 'ready' && elapsedMs >= MIN_MS;
}

// Cascade timing. rects: [{ x, y, w, h }] (any one coordinate space). Returns one delay (ms) per rect:
// bottom-left first, top-right last, spread over sweepMs. Ties keep their input order (stable).
export function cascadeDelays(rects, sweepMs = SWEEP_MS) {
  if (!rects.length) return [];
  const minX = Math.min(...rects.map((r) => r.x + r.w / 2));
  const maxX = Math.max(...rects.map((r) => r.x + r.w / 2));
  const minY = Math.min(...rects.map((r) => r.y + r.h / 2));
  const maxY = Math.max(...rects.map((r) => r.y + r.h / 2));
  const sx = maxX - minX || 1;
  const sy = maxY - minY || 1;
  const rank = rects.map((r, i) => ({ i, v: ((r.x + r.w / 2 - minX) / sx + (1 - (r.y + r.h / 2 - minY) / sy)) / 2 }));
  const lo = Math.min(...rank.map((r) => r.v));
  const span = Math.max(...rank.map((r) => r.v)) - lo || 1;
  const out = new Array(rects.length);
  for (const r of rank) out[r.i] = Math.round(((r.v - lo) / span) * sweepMs);
  return out;
}

// "Dec 25 2026"
export function buildDateLabel(d = new Date()) {
  const mo = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][d.getMonth()];
  return `${mo} ${d.getDate()} ${d.getFullYear()}`;
}
