// Loop Studio — SP-16 `.scn` sample index (`uid.spid`) -> pad sample refs.
//
// A scene the unit exports WITHOUT its samples keeps every `TrackData<t>/PlaybackData/audioSourceUrl` empty in the
// `.prj` member; the refs live only in `uid.spid` (`ScenePackId` with `SourceId0..15`, PAD order, each `url` =
// the card path, e.g. `$Int0/%Smp/<rel>`). This module copies `SourceId<t>.url` into `TrackData<t>` wherever the
// track's own ref is empty, so the reader (direct open) and the transplant (send to a project slot / FAV export)
// see the same 16 refs. A url whose file is bundled in the archive (same basename as a member) becomes the
// package-local `$Int0/%Tmp/<basename>` instead, the form both resolvers match against members.
// Pure ESM (DecompressionStream via the scn writer), runs in node:test and browsers.
import {
  applyPatches, encodeStringField, parseTlv, unwrapVltrgzip, SCN_MAX_PADS, SCN_TEMP_NAMESPACE,
} from './sp16-scn-writer.js';
import { VLTRGZIP_MAGIC } from './sp16-format/constants.js';
import { MARKER } from './sp16-format/enums.js';

export const SCN_SPID_MEMBER = 'uid.spid';

const isVltrgzip = (b) => b.length >= 8 && String.fromCharCode(...b.subarray(0, 8)) === VLTRGZIP_MAGIC;

/** `uid.spid` member bytes (vltrgzip or bare ValueTree) -> string[16] (`''` for an empty SourceId). Throws on a bad blob. */
export async function readUidSpidUrls(blob) {
  const bytes = blob instanceof Uint8Array ? blob : new Uint8Array(blob || []);
  const root = parseTlv(isVltrgzip(bytes) ? await unwrapVltrgzip(bytes) : bytes);
  if (root.key !== 'ScenePackId') throw new Error(`uid.spid root is "${root.key}", expected ScenePackId`);
  const urls = Array(SCN_MAX_PADS).fill('');
  for (let t = 0; t < SCN_MAX_PADS; t += 1) {
    const url = root.containerByKey.get(`SourceId${t}`)?.leafByKey.get('url')?.value;
    if (typeof url === 'string') urls[t] = url;
  }
  return urls;
}

/**
 * Fills empty pad refs of every `SceneData*` in an inflated `ProjectData` from `urls` (TrackData<t> <- urls[t]).
 * Non-empty refs are never touched. `memberNames` (archive member names) turns a bundled sample into `$Int0/%Tmp/<base>`.
 * @returns {{ inflated: Uint8Array, filled: number }} the input buffer itself when nothing changed
 */
export function fillScnSampleRefs(inflated, urls, { memberNames } = {}) {
  const root = parseTlv(inflated);
  const bundled = new Set([...(memberNames || [])].map((n) => String(n).split('/').pop()));
  const patches = [];
  for (const scene of root.containers.filter((c) => /^SceneData\d+$/.test(c.key))) {
    for (let t = 0; t < SCN_MAX_PADS; t += 1) {
      const url = urls?.[t];
      if (!url) continue;
      const leaf = scene.containerByKey.get(`TrackData${t}`)?.containerByKey.get('PlaybackData')?.leafByKey.get('audioSourceUrl');
      if (!leaf || leaf.type !== MARKER.STRING || leaf.value !== '') continue;
      const base = url.replace(/\\/g, '/').split('/').pop();
      patches.push({ start: leaf.fieldStart, end: leaf.end, bytes: encodeStringField(bundled.has(base) ? `${SCN_TEMP_NAMESPACE}/${base}` : url) });
    }
  }
  return patches.length ? { inflated: applyPatches(inflated, patches), filled: patches.length } : { inflated, filled: 0 };
}
