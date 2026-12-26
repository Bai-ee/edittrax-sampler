// Loop Studio — SP-16 `.scn` SCENE writer.
//
// A `.scn` is one clean scene (16 tracks, pad assignments, bundled samples)
// that imports into ANY project on the unit via Scene Manager. It replaces the
// old `.prj` export, whose artifact was a patched factory demo project (15
// scenes of leftover demo content, 48 demo patterns, inherited track state).
//
// ── Module tier ───────────────────────────────────────────────────────────
// Self-contained, like wav-encode.js/loop-engine.js: no React, no DOM, no Web
// Audio, no decoding. Everything here is bytes in / bytes out, so the whole
// writer runs under `node:test`. The two things it DOES need are the platform
// compression primitives (`CompressionStream` / `DecompressionStream`, present
// in modern Chromium AND in node) and — for the template — a `fetch`, which is
// injectable. Audio preparation (engine bytes, resampling to 44.1k, WAV
// encoding) belongs to the caller; this module takes finished WAV bytes.
//
// ── Container ─────────────────────────────────────────────────────────────
//   <name>.scn                      ZIP, members at archive ROOT, no folders
//   ├── "# <name>.prj"              scene blob   — "vltrgzip" + zlib, STORED
//   ├── uid.spid                    sample index — "vltrgzip" + zlib, STORED
//   ├── <loop>.wav                  the loops                    — DEFLATED
//   └── <loop>.wav.dat              68-byte SampleAdjunctData    — DEFLATED
// Compression methods mirror a real export from the unit exactly.
//
// ── TLV grammar (verified against a real exported scene, 48,928 bytes) ────
// Every node is `key\0` followed by a LEAF LIST then a CONTAINER LIST:
//
//   list      := 0x00                     (empty)
//              | 0x01 <count>             (count entries follow)
//   leaf      := key\0 0x01 <len8>  <type> <payload>      len8  = 1 + payload
//              | key\0 0x02 <len16le><type> <payload>     len16 = 1 + payload
//   container := key\0 <leafList> <leaves...> <contList> <containers...>
//
//   type 0x01 int32le · 0x02 true · 0x03 false · 0x04 f64le
//        0x05 ascii + NUL · 0x07 inline object · 0x08 compressed blob
//
// So a scene blob is one `ProjectData` (20 leaves + 1 container) holding one
// `SceneData<n>` (3 leaves + 24 containers: TrackData0..15, PatternData0..N,
// SendFx, MasterFx, RoutingData). The index suffix on `SceneData<n>` is the
// slot the scene was exported FROM; import re-slots it.
//
// ── Writing rule: FILL, never synthesize ─────────────────────────────────
// The writer patches leaf values inside a real exported scene and rebuilds the
// two tiny generated members (`uid.spid`, the `.dat` sidecars) from scratch —
// it never adds, removes or reorders a TLV block. Patches are collected as
// byte ranges against the ORIGINAL buffer and spliced in one pass, so a string
// field changing length can never shift a later patch's offsets, and every
// untouched byte survives verbatim.

import { buildZip } from './sp16-zip-write.js';
import { SAMPLE_NS_IMPORTED, SAMPLE_NS_TEMP } from './sp16-format/constants.js';
import { asciiLatin1 as ascii, crc32 } from './sp16-bytes.js';
import {
  applyPatches, encodeBoolField, encodeDoubleField, encodeIntField, encodeStringField, parseTlv,
} from './sp16-tlv.js';
import { buildSampleAdjunct, buildUidSpid, SCN_ADJUNCT_BYTES, SCN_MAX_PADS } from './sp16-scn-members.js';
import {
  deflateRaw, HEADER_BYTES, requireCompression, unwrapVltrgzip, wrapVltrgzip,
} from './sp16-vltrgzip.js';

export {
  applyPatches, encodeBoolField, encodeDoubleField, encodeIntField, encodeStringField, findContainer, findLeaf, parseTlv,
} from './sp16-tlv.js';
export { buildSampleAdjunct, buildUidSpid, SCN_ADJUNCT_BYTES, SCN_MAX_PADS } from './sp16-scn-members.js';
export { deflateZlib, isScnWriterSupported, unwrapVltrgzip, wrapVltrgzip } from './sp16-vltrgzip.js';

/** Public path of the shipped scene template (see scripts/sp16-extract-scene-template.mjs). */
const SCN_SCENE_TEMPLATE_URL = '/sp16/scene-template.bin';
/** Sample-reference namespace inside the scene blob: resolved to a zip member at import. */
export const SCN_TEMP_NAMESPACE = SAMPLE_NS_TEMP;
/** Where the unit installs a scene's bundled samples on import. */
export const SCN_INSTALL_NAMESPACE = SAMPLE_NS_IMPORTED;

// ── ZIP ──────────────────────────────────────────────────────────────────
// Built here rather than reusing `wav-encode.js`'s `buildStoreZip` because a
// `.scn` mirrors the unit's own compression choices per member: the two blobs
// STORED (they are already zlib streams), the WAV/.dat members DEFLATED.

/**
 * Builds the `.scn` archive from `entries: [{ name, data, deflated }]`, where
 * `deflated` (raw deflate bytes, from `deflateRaw`) selects method 8 and its
 * absence stores the member. `data` is always the UNCOMPRESSED bytes — crc and
 * uncompressed size come from it either way.
 */
export function buildScnZip(entries) {
  return buildZip(entries.map((e) => {
    const data = e.data instanceof Uint8Array ? e.data : new Uint8Array(e.data || []);
    const payload = e.deflated instanceof Uint8Array ? e.deflated : data;
    return { name: ascii(e.name), payload, method: e.deflated ? 8 : 0, crc: crc32(data), usize: data.length };
  }));
}

// ── Template ─────────────────────────────────────────────────────────────

/**
 * Fetches the shipped scene template (the raw `vltrgzip` scene blob extracted
 * from a real export — see `scripts/sp16-extract-scene-template.mjs`). Rejects
 * rather than returning a partial template: a half-read template would produce
 * a scene the unit rejects, which is worse than no export.
 */
export async function fetchScnSceneTemplate({ url = SCN_SCENE_TEMPLATE_URL, fetchImpl = fetch } = {}) {
  const res = await fetchImpl(url, { cache: 'force-cache' });
  if (!res.ok) throw new Error(`SP-16 scene template unavailable (${res.status})`);
  const bytes = new Uint8Array(await res.arrayBuffer());
  if (bytes.length < HEADER_BYTES) throw new Error('SP-16 scene template is empty');
  return bytes;
}

// ── Scene patching ───────────────────────────────────────────────────────

/**
 * Locates the single `SceneData<n>` inside a parsed scene blob and validates
 * the shape the patcher depends on: exactly one scene, exactly 16 tracks.
 */
export function readSceneShape(root) {
  const scenes = root.containers.filter((c) => /^SceneData\d*$/.test(c.key));
  if (scenes.length !== 1) throw new Error(`expected 1 SceneData block, found ${scenes.length}`);
  const scene = scenes[0];
  const tracks = [];
  for (let i = 0; i < SCN_MAX_PADS; i += 1) {
    const track = scene.containerByKey.get(`TrackData${i}`);
    if (!track) throw new Error(`template is missing TrackData${i}`);
    tracks.push(track);
  }
  const patterns = scene.containers.filter((c) => /^PatternData\d+$/.test(c.key));
  return { scene, tracks, patternCount: patterns.length };
}

// Writes ONE field on ONE block. Deliberately a DIRECT-child lookup, never a
// forward scan: the `.prj` writer searched forward from a block's start with no
// end bound, so a key missing from track i would silently land in track i+1.
function patchLeaf(patches, node, key, bytes) {
  const leaf = node.leafByKey.get(key);
  if (!leaf) throw new Error(`template block "${node.key}" is missing the "${key}" field`);
  patches.push({ start: leaf.fieldStart, end: leaf.end, bytes });
}

/**
 * Fills a template scene blob with `pads` and returns the patched, still
 * INFLATED bytes plus the shape it found. Per assigned pad it writes the
 * sample reference, the loop-playback contract (`Sample` / `OneShot` /
 * `bLoop` / `MT` stretch / exact length) and the pad `colourIndex`, which is
 * what finally carries Loop Studio's pad colors to the hardware. Unassigned
 * pads are cleared to an empty `Sample` track. Volume, pan, choke, envelope,
 * LFO and FX are deliberately NOT written — on a blank template they are
 * already factory defaults, and writing a value we don't mean is how the
 * `.prj` export ended up with uneven pad levels.
 */
function patchSceneBlob(sceneBytes, { sceneName, projectBpm, pads }) {
  const root = parseTlv(sceneBytes);
  const shape = readSceneShape(root);
  const byPad = new Map();
  pads.forEach((pad) => { byPad.set(Number(pad.padIndex), pad); });

  const patches = [];
  patchLeaf(patches, shape.scene, 'name', encodeStringField(sceneName));
  patchLeaf(patches, shape.scene, 'bpm', encodeDoubleField(projectBpm));

  shape.tracks.forEach((track, i) => {
    const pad = byPad.get(i) || null;
    const playback = track.containerByKey.get('PlaybackData');
    if (!playback) throw new Error(`template TrackData${i} is missing PlaybackData`);

    patchLeaf(patches, track, 'trackMode', encodeStringField('Sample'));
    patchLeaf(patches, track, 'triggerMode', encodeStringField('OneShot'));
    patchLeaf(patches, track, 'colourIndex', encodeIntField(pad && Number.isFinite(pad.colourIndex) ? pad.colourIndex : i));

    patchLeaf(patches, playback, 'audioSourceUrl', encodeStringField(pad ? `${SCN_TEMP_NAMESPACE}/${pad.filename}` : ''));
    patchLeaf(patches, playback, 'startSample', encodeIntField(0));
    patchLeaf(patches, playback, 'loopStartSample', encodeIntField(0));
    patchLeaf(patches, playback, 'lengthSample', encodeIntField(pad ? pad.frames : 0));
    patchLeaf(patches, playback, 'bLoop', encodeBoolField(!!pad));
    patchLeaf(patches, playback, 'bReverse', encodeBoolField(false));
    patchLeaf(patches, playback, 'pitchCent', encodeIntField(0));
    patchLeaf(patches, playback, 'stretchMode', encodeStringField(pad ? 'MT' : 'Off'));
  });

  return { bytes: applyPatches(sceneBytes, patches), shape };
}

// ── The export ───────────────────────────────────────────────────────────

/**
 * Builds a complete `.scn` scene package.
 *
 * `pads`: `[{ padIndex, filename, wavBytes, frames, bpm, colourIndex }]` — one
 * per ASSIGNED pad (0-15, at most 16). `filename` is the zip member basename
 * and must be unique per pad; `wavBytes` are finished, SP-16-ready WAV bytes
 * (the caller owns sample-rate conformance); `frames` is that WAV's exact frame
 * count; `bpm` is the tempo the loop was cut at.
 *
 * Resolves to `{ bytes, filename, members, patternCount }`. `patternCount` is
 * how many `PatternData` blocks the TEMPLATE carries — a blank scene has none,
 * and anything above zero means every export ships that scene's recorded
 * patterns, which the caller should surface.
 */
export async function buildScnBytes({
  templateBytes, sceneName, projectBpm, barsPerLoop, pads = [],
}) {
  requireCompression();
  const name = String(sceneName || '').trim();
  if (!name) throw new Error('a scene name is required');
  if (pads.length > SCN_MAX_PADS) throw new Error(`${pads.length} pads assigned, the SP-16 has ${SCN_MAX_PADS}`);
  if (!Number.isFinite(projectBpm) || projectBpm <= 0) throw new Error('a positive scene BPM is required');
  if (!Number.isFinite(barsPerLoop) || barsPerLoop <= 0) throw new Error('a positive bars-per-loop is required');

  const seen = new Set();
  pads.forEach((pad) => {
    const index = Number(pad.padIndex);
    if (!Number.isInteger(index) || index < 0 || index >= SCN_MAX_PADS) throw new Error(`pad index out of range: ${pad.padIndex}`);
    if (seen.has(index)) throw new Error(`pad ${index + 1} assigned twice`);
    seen.add(index);
    if (!pad.filename || !/\.wav$/i.test(pad.filename)) throw new Error(`pad ${index + 1} needs a .wav filename`);
    if (!(pad.wavBytes instanceof Uint8Array) || !pad.wavBytes.length) throw new Error(`pad ${index + 1} has no WAV bytes`);
    if (!Number.isFinite(pad.frames) || pad.frames <= 0) throw new Error(`pad ${index + 1} has no frame count`);
  });

  const templateScene = await unwrapVltrgzip(templateBytes);
  const { bytes: sceneBytes, shape } = patchSceneBlob(templateScene, {
    sceneName: name, projectBpm, pads,
  });

  const records = new Array(SCN_MAX_PADS).fill(null);
  pads.forEach((pad) => {
    records[Number(pad.padIndex)] = {
      size: pad.wavBytes.length,
      adjunctSize: SCN_ADJUNCT_BYTES,
      url: `${SCN_INSTALL_NAMESPACE}/${name}/${pad.filename}`,
    };
  });

  const [sceneBlob, uidBlob] = await Promise.all([
    wrapVltrgzip(sceneBytes),
    wrapVltrgzip(buildUidSpid(records)),
  ]);

  const ordered = [...pads].sort((a, b) => Number(a.padIndex) - Number(b.padIndex));
  const sampleMembers = await Promise.all(ordered.flatMap((pad) => {
    const adjunct = buildSampleAdjunct({
      bar: barsPerLoop, bpm: Number.isFinite(pad.bpm) ? pad.bpm : 0, sampleNum: pad.frames,
    });
    return [
      deflateRaw(pad.wavBytes).then((deflated) => ({ name: pad.filename, data: pad.wavBytes, deflated })),
      deflateRaw(adjunct).then((deflated) => ({ name: `${pad.filename}.dat`, data: adjunct, deflated })),
    ];
  }));

  const members = [
    { name: `# ${name}.prj`, data: sceneBlob },
    { name: 'uid.spid', data: uidBlob },
    ...sampleMembers,
  ];

  return {
    bytes: buildScnZip(members),
    filename: `${name}.scn`,
    members: members.map((m) => m.name),
    patternCount: shape.patternCount,
  };
}
