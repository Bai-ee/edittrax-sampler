// From pair (commit 889c7bf). Copyright (C) 2026 Bai-ee. SPDX-License-Identifier: AGPL-3.0-only
// Per-pattern mute / solo memory (sp16appMutes, sp16appSolos). Spec: docs/P0-SPEC.md 3.6.
// Value = int: bit 16 "saved" flag OR the 16-bit track mask (track 0 = bit 0).
// Without bit 16 the stored value is ignored by EMBER16.
//
// INFERRED: we always set the saved flag when writing, even for an all-clear mask, so a pattern
//   that is explicitly "nothing muted" is distinguishable from "no memory". Spec only says the
//   flag marks "saved".
// INFERRED: bits 17+ are ignored on read and never written.
// NOT HANDLED (spec 3.6 says keep, do not invent): stock PatternData TrackMutes/TrackSolos
//   bool lists and scene TrackData muteSetting/soloSetting. Those are separate stock leaves;
//   see sceneBoolsFromMask for a helper to derive the 16 scene bools from a mask.

export const SAVED_FLAG = 1 << 16;
export const TRACK_MASK = 0xffff;

function toMask(v) {
  if (typeof v === 'number') return v & TRACK_MASK;
  let m = 0;
  for (let t = 0; t < 16; t++) if (v?.[t]) m |= 1 << t;
  return m;
}

/** bool[16] or 16-bit mask -> int with the saved flag. */
export function packMuteMask(tracksOrMask) {
  return (SAVED_FLAG | toMask(tracksOrMask)) >>> 0;
}

/**
 * int (or undefined when property absent) -> { saved, mask, tracks: bool[16] }.
 * Not saved -> { saved:false, mask:0, tracks all false } (value ignored).
 */
export function unpackMuteMask(v) {
  const n = typeof v === 'number' ? v >>> 0 : 0;
  const saved = (n & SAVED_FLAG) !== 0;
  const mask = saved ? n & TRACK_MASK : 0;
  const tracks = [];
  for (let t = 0; t < 16; t++) tracks.push((mask >> t & 1) === 1);
  return { saved, mask, tracks };
}

/** Both properties for one pattern; null entries are omitted by the caller (no memory). */
export function packPatternMutes({ mutes, solos } = {}) {
  const out = {};
  if (mutes !== undefined && mutes !== null) out.sp16appMutes = packMuteMask(mutes);
  if (solos !== undefined && solos !== null) out.sp16appSolos = packMuteMask(solos);
  return out;
}

export function unpackPatternMutes(props = {}) {
  return { mutes: unpackMuteMask(props.sp16appMutes), solos: unpackMuteMask(props.sp16appSolos) };
}

/** The 16 scene bools (muteSetting / soloSetting per TrackData) for the start state. */
export function sceneBoolsFromMask(tracksOrMask) {
  const m = toMask(tracksOrMask);
  return Array.from({ length: 16 }, (_, t) => (m >> t & 1) === 1);
}
