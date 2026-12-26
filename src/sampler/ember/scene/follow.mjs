// From pair (commit 889c7bf). Copyright (C) 2026 Bai-ee. SPDX-License-Identifier: AGPL-3.0-only
// Follow actions: pack/unpack and an approximate simulator.
// Spec: docs/P0-SPEC.md 3.1, 3.4.
//
// Rule int (VERIFIED in spec): act | bars<<7 | count<<8 | chance<<16 | target<<24
//   act: 0 OFF 1 NEXT 2 PREV 3 FIRST 4 LAST 5 RANDOM 6 OTHER 7 GOTO 8 STOP (else OFF)
//   count 1..64 (default 1), chance 1..100 (default 100), target 0..63 (GOTO)
//   bars: only meaningful on scene rules. An OFF rule is omitted (property removed).
// sp16xFollowTracks: 16 rules, 4 bytes little endian each, track 0 first, 64 bytes.
//
// INFERRED: the spec gives only the shifts. We treat `bars` as a single bit (bit 7),
//   act as bits 0..6, count as 8 bits, chance as 8 bits, target as bits 24..30
//   (so the int stays non-negative). Spec does not say what an unpacked count of 0
//   or chance of 0 means; we read them as the defaults (1 / 100).
// INFERRED: simulator details marked below (pass length, chance-fail handling at
//   boundaries, which slots count as "used").
import { makeRng } from '../util/rng.mjs';

export const ACT = Object.freeze({ OFF: 0, NEXT: 1, PREV: 2, FIRST: 3, LAST: 4, RANDOM: 5, OTHER: 6, GOTO: 7, STOP: 8 });
export const ACT_NAMES = Object.freeze(Object.keys(ACT));

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

export function normalizeRule(r = {}) {
  let act = typeof r.act === 'string' ? ACT[r.act.toUpperCase()] : r.act;
  if (!Number.isInteger(act) || act < 0 || act > 8) act = 0;
  return {
    act,
    bars: !!r.bars,
    count: clamp(Math.trunc(r.count ?? 1) || 1, 1, 64),
    chance: clamp(Math.trunc(r.chance ?? 100) || 100, 1, 100),
    target: clamp(Math.trunc(r.target ?? 0) || 0, 0, 63),
  };
}

/** Pack a rule to an int, or null when the rule is OFF (caller omits the property). */
export function packFollow(rule) {
  const r = normalizeRule(rule);
  if (r.act === ACT.OFF) return null;
  return (r.act | (r.bars ? 1 << 7 : 0) | (r.count << 8) | (r.chance << 16) | (r.target << 24)) >>> 0;
}

/** Unpack an int (or null/undefined = property absent) to a rule. */
export function unpackFollow(v) {
  if (v === null || v === undefined) return normalizeRule({ act: 0 });
  const n = v >>> 0;
  let act = n & 0x7f;
  if (act > 8) act = 0;
  return {
    act,
    bars: ((n >>> 7) & 1) === 1,
    count: clamp((n >>> 8) & 0xff, 1, 64),
    chance: clamp((n >>> 16) & 0xff, 1, 100),
    target: (n >>> 24) & 0x3f,
  };
}

/** 16 rules -> Uint8Array(64), or null when every rule is OFF (property not written). */
export function packFollowTracks(rules) {
  const out = new Uint8Array(64);
  const dv = new DataView(out.buffer);
  let any = false;
  for (let t = 0; t < 16; t++) {
    const p = packFollow(rules?.[t] ?? { act: 0 });
    if (p !== null) { dv.setUint32(t * 4, p, true); any = true; }
  }
  return any ? out : null;
}

/** 64 bytes -> 16 rules. Wrong length -> 16 OFF rules (INFERRED: treat as unreadable). */
export function unpackFollowTracks(bytes) {
  const rules = [];
  const ok = bytes && bytes.length === 64;
  const dv = ok ? new DataView(bytes.buffer ?? new Uint8Array(bytes).buffer, bytes.byteOffset ?? 0, 64) : null;
  for (let t = 0; t < 16; t++) rules.push(unpackFollow(ok ? dv.getUint32(t * 4, true) : 0));
  return rules;
}

function bankSlots(scene, used) {
  const base = scene & ~15;
  const out = [];
  for (let s = base; s < base + 16; s++) if (used.has(s)) out.push(s);
  return out;
}

/** Next scene for an act, or null = nothing to go to / keep playing. STOP is handled by caller. */
function resolveTarget(rule, scene, used, rng) {
  const slots = bankSlots(scene, used);
  const idx = slots.indexOf(scene);
  const others = slots.filter((s) => s !== scene);
  switch (rule.act) {
    case ACT.NEXT: return slots.length > 1 ? slots[(idx + 1) % slots.length] : null;
    case ACT.PREV: return slots.length > 1 ? slots[(idx - 1 + slots.length) % slots.length] : null;
    case ACT.FIRST: return slots.length ? slots[0] : null;
    case ACT.LAST: return slots.length ? slots[slots.length - 1] : null;
    case ACT.RANDOM: return slots.length ? slots[Math.floor(rng() * slots.length)] : null;
    case ACT.OTHER: return others.length ? others[Math.floor(rng() * others.length)] : null;
    case ACT.GOTO: return used.has(rule.target) ? rule.target : null;
    default: return null;
  }
}

/**
 * Approximate playback of scene follow rules.
 *
 * rules:      Map / object / array: sceneIndex -> rule ({act,bars,count,chance,target}); missing = OFF.
 * startScene: 0..63
 * bars:       number of bars to simulate
 * opts:
 *   used      iterable of scene indexes that "have steps" (default: startScene plus every scene
 *             named in rules or targeted by GOTO). INFERRED: the spec says NEXT etc. go "over slots
 *             that have steps"; here `used` stands in for that.
 *   passBars  bars per pass of a scene (number, or fn(scene) -> number). Default 4. INFERRED:
 *             the spec does not give the pattern length that makes up a pass; the integrator
 *             should pass the real pattern length in bars.
 *   rng       () => [0,1); default seeded makeRng(1).
 *
 * Returns an array of scene indexes, one per bar played (length <= bars; shorter when STOP fires).
 *
 * Rule timing (spec 3.4): decided at the start of a pass, handed over at its end. A rule fires on
 * every COUNT-th pass (or COUNT bars when `bars` is set, INFERRED: fires at the end of the pass in
 * which the bar total reaches COUNT), then rolls CHANCE; a failed roll plays COUNT more and rolls
 * again. Counters reset on arrival in a scene. Scene rules go to the same pattern number, which this
 * scene-level model does not track. Arrangement and pattern/track rules are out of scope.
 */
export function simulateFollow(rules, startScene, bars, opts = {}) {
  const get = (s) => {
    const r = rules instanceof Map ? rules.get(s) : rules?.[s];
    return normalizeRule(r ?? { act: 0 });
  };
  const rng = opts.rng ?? makeRng(1);
  const passBars = typeof opts.passBars === 'function' ? opts.passBars : () => opts.passBars ?? 4;

  let used;
  if (opts.used) used = new Set(opts.used);
  else {
    used = new Set([startScene]);
    const keys = rules instanceof Map ? [...rules.keys()] : Object.keys(rules ?? {}).map(Number);
    for (const k of keys) {
      used.add(k);
      const r = get(k);
      if (r.act === ACT.GOTO) used.add(r.target);
    }
  }

  const seq = [];
  let scene = startScene;
  let passes = 0;     // passes played since arrival or last failed roll
  let barsHere = 0;   // bars played since arrival or last failed roll
  while (seq.length < bars) {
    const pb = Math.max(1, passBars(scene));
    const rule = get(scene);
    for (let b = 0; b < pb && seq.length < bars; b++) seq.push(scene);
    passes += 1;
    barsHere += pb;
    if (rule.act === ACT.OFF) continue;
    const due = rule.bars ? barsHere >= rule.count : passes >= rule.count;
    if (!due) continue;
    if (rng() * 100 >= rule.chance) { passes = 0; barsHere = 0; continue; } // failed roll: COUNT more passes
    if (rule.act === ACT.STOP) return seq;
    const next = resolveTarget(rule, scene, used, rng);
    if (next === null) continue; // nothing to go to = keep playing (counters keep running)
    if (next !== scene) { scene = next; }
    passes = 0;
    barsHere = 0;
  }
  return seq;
}

export { makeRng };
