// Loop Studio — SP-16 project / scene / package READER.
//
// Read-only counterpart of the writers: `.prj` (project), `.scn` (one scene),
// `.tpkg` (project + bundled samples) in, plain data out. Pure ESM on platform
// primitives only (DecompressionStream, DataView), so it runs in node:test and
// in browsers. The project tree is parsed by the vendored PAIR ValueTree codec (ember/); the zip, pattern,
// arrangement and slice codecs are the ones the writers/verifier already trust.
//
// ── What it returns ───────────────────────────────────────────────────────
// RAW leaves only. Nothing is converted or guessed: `volume` stays the unit's
// integer (never dB), `pan` stays the integer, sample positions stay frames of
// the file's own rate. A leaf the file lacks is `undefined` (older projects
// miss some). Everything the preview cannot emulate is named in `notEmulated`.
//
// All indices are ZERO-BASED (scene slot, pattern index, pad/track index,
// arrangement scene/pattern), exactly as stored. The unit's UI shows them +1.
//
//   readSp16File(bytes, fileName) -> {
//     kind: 'prj' | 'scn' | 'tpkg', name,
//     bpm (projectBpm), swingRate, masterVolume, sceneIndex, patternIndex,
//     playArrangement (bPlayArrangement),
//     arrangement: { length, rows:[{row, scene, pattern, repeats, bpm}] } | null,   // project-level
//     scenes: [{ slot, name, bpm (raw, 0 = inherit), effectiveBpm, colourIndex, empty,
//                assignMode, notEmulated:[], tracks:[16 pads], patterns:[...],
//                arrangement: { length, rows } | null }],   // rows of the project arrangement that play this scene
//     samples?: Map(relPath -> Uint8Array)   // .tpkg / .scn only
//     warnings: []
//   }
//
// A bad or unreadable file NEVER throws: it yields `scenes: []` and a warning.
//
// ── What is NOT claimed ───────────────────────────────────────────────────
// - Per step the reader decodes the coordinate, an optional slice, the velocity lock (`velocity`, 0..127, only when the
//   step holds one) and the probability / condition value (`prob` 1..45, absent = none). Steps 64..255 of a
//   long pattern (Length 64 + `sp16appPatternLength`, steps in `sp16appSteps`) come back in `extEvents`; `realLength` is
//   the length a reader applies. `appMutes` / `appSolos` (bool[16]) are the `sp16appMutes/Solos` masks, present only when
//   the saved flag is set. A pad's `ampEnv` holds the raw AmpEnvelopeData leaves.
// - Per step also (keys only when locked, see stepExtras): pitch (cents), hold (raw), stepOffset, retrigCount / retrigSpeed,
//   volume / pan / send locks, and `trig` 'half' | 'param' for non-FULL triggers; extension steps (64..255) carry their slice too.
//   Per pad also: `ampEnv.volumeIndex / bSync / bRetriggerMode / attackCurveType / releaseCurveType`, `seq` (SequencerData:
//   offset, retriggerCount, retriggerSpeed, stepShiftArea, transpose), `lfo` (raw LfoData leaves), `instrument`.
// - Not decoded: FX lock lanes, pad pitch envelopes, per-pad output routing beyond `assign`. A preview built on it is APPROXIMATE.
// - `effectiveBpm` (scene bpm 0 = inherit the project bpm) is INFERRED from the writers' conventions, not proven on a unit.
// - `triggerMode === 'Gate'`, `trackMode`, and the `instrument` values `Midi` / `Thru` are taken from observed strings
//   and are UNVERIFIED; they only feed `notEmulated` labels.
// - Legacy 112-byte step records (older firmware, factory demos) are APPROXIMATE: only the coordinate pair is read and a
//   zero-filled empty record cannot be told apart from a real hit, so such patterns carry `legacy: true` and
//   consumers must not play them.
// - `.tpkg` / `.scn` members are inflated eagerly by `readSp16Zip` (every WAV is held in memory at once); that is a
//   known cost on phones, not yet lazy.

import { parse } from './ember/prj/valuetree.mjs';
import { unwrapContainer } from './ember/prj/container.mjs';
import { platformInflate } from './ember/compression.js';
import { parseNodeName } from './ember/scene/banks.mjs';
import { readSceneFx, PROJECT_FX } from './sp16-fx.js';
import { readSp16Zip, readZipTolerant } from './sp16-zip-read.js';
import { stripProjectExt as stripExt } from './sp16-names.js';
import { SCN_SPID_MEMBER, fillScnSampleRefs, readUidSpidUrls } from './sp16-scn-sources.js';
import { decodeArrangementSections, SP16_ARRANGEMENT_BYTES } from './sp16-arrangement-codec.js';
import { ARRANGEMENT_ROWS, MAX_SCENES, PADS_PER_SCENE, SCENES_PER_BANK, VLTRGZIP_MAGIC } from './sp16-format/constants.js';
import { adaptNode, leafValue, kid, asBool, inflateZlib } from './sp16-reader-tree.js';
import { readPad } from './sp16-reader-pad.js';
import { readPatterns, readFollow } from './sp16-reader-pattern.js';

export { parseSampleRef, resolveSamplePath } from './sp16-sample-ref.js';
export { STEP_LOCK, triggerTypeOf } from './sp16-reader-pattern.js';

const PAD_COUNT = PADS_PER_SCENE;

const TEXT = new TextDecoder('latin1');

async function readArrangement(root, warnings) {
  const node = root.containers.find((c) => /^ArrangementData\d*$/.test(c.key));
  if (!node) return null;
  const length = leafValue(node, 'length');
  const sections = node.leafByKey.get('Sections');
  if (!sections || sections.type !== 'binary') return { length: Number.isInteger(length) ? length : 0, rows: [] };
  try {
    const raw = await inflateZlib(sections.var.value);
    if (raw.byteLength !== SP16_ARRANGEMENT_BYTES) throw new RangeError(`Sections is ${raw.byteLength} bytes`);
    const count = Number.isInteger(length) ? Math.max(0, Math.min(length, ARRANGEMENT_ROWS)) : 0;
    const rows = decodeArrangementSections(raw, { length: count })
      .map((r, i) => ({ row: i, scene: r.sceneIndex, pattern: r.patternIndex, repeats: r.repeats, bpm: r.bpm }));
    return { length: count, rows };
  } catch (error) {
    warnings.push(`arrangement: ${error.message}`);
    return { length: Number.isInteger(length) ? length : 0, rows: [], unreadable: true };
  }
}

const realIndex = (extra, stock) => (Number.isInteger(extra) && extra >= SCENES_PER_BANK && extra < MAX_SCENES ? extra : stock);

/** Parses an INFLATED ProjectData blob. */
async function readProjectBlob(inflated, { kind, name, warnings }) {
  const root = adaptNode(parse(inflated));
  const arrangement = await readArrangement(root, warnings);
  const projectBpm = leafValue(root, 'projectBpm');
  const projectFx = Object.fromEntries(PROJECT_FX.map((d) => [d.leaf, leafValue(root, d.leaf)])); // master leaves the FX page shows (sp16-fx.js PROJECT_FX)
  const scenes = [];
  const named = root.containers.map((c) => ({ c, p: parseNodeName(c.key) })).filter((x) => x.p?.kind === 'scene').sort((a, b) => a.p.index - b.p.index);
  // Banks B-D: EMBER16 counts scenes upward from 0 while the node exists, so a scene past a gap is invisible; so is it here.
  // (Bank A is not required to be complete for the reader: a short synthetic project stays readable, with a warning below.)
  const present = new Set(named.map((x) => x.p.index));
  let visibleTop = 16;
  while (present.has(visibleTop)) visibleTop += 1;
  const hidden = new Set([...present].filter((i) => i >= visibleTop));
  if (hidden.size) warnings.push(
    `scenes ${[...hidden].map((i) => i + 1).join(', ')} are invisible to EMBER16: a scene before them is missing (banks must be contiguous)`);
  if (named.some((x) => x.p.index >= 16) && named.filter((x) => x.p.index < 16)
    .length < 16) warnings.push('bank A holds fewer than 16 scenes: EMBER16 will not load banks B-D');
  const sceneNodes = named.filter((x) => !hidden.has(x.p.index)).map((x) => x.c);
  for (const scene of sceneNodes) {
    const slot = parseNodeName(scene.key).index;
    const routing = kid(scene, 'RoutingData');
    const tracks = [];
    for (let t = 0; t < PAD_COUNT; t += 1) {
      const track = kid(scene, `TrackData${t}`);
      if (!track) {
        warnings.push(`scene ${slot}: TrackData${t} missing`);
        tracks.push({ notEmulated: [], sample: null });
        continue;
      }
      tracks.push(readPad(track, kid(routing, `TrackRoutingData${t}`), warnings, `scene ${slot} pad ${t}`));
    }
    const patterns = await readPatterns(scene, slot, warnings);
    const sceneNotes = [];
    for (const fx of ['SendFx', 'MasterFx']) {
      const type = leafValue(kid(scene, fx), 'effectType');
      if (type !== undefined && type !== 'Off') sceneNotes.push(`${fx}:${type}`);
    }
    const sceneBpm = leafValue(scene, 'bpm');
    const hasSample = tracks.some((p) => p.sample);
    const hasEvents = patterns.some((p) => p.events.length > 0);
    const rows = arrangement ? arrangement.rows.filter((r) => r.scene === slot) : [];
    const sceneFollow = readFollow(leafValue(scene, 'sp16xFollow'));
    scenes.push({
      slot,
      name: leafValue(scene, 'name') ?? '',
      ...(sceneFollow ? { follow: sceneFollow } : {}),
      bpm: sceneBpm,
      effectiveBpm: sceneBpm > 0 ? sceneBpm : projectBpm,
      colourIndex: leafValue(scene, 'colourIndex'),
      empty: !hasSample && !hasEvents,
      assignMode: leafValue(routing, 'assignMode'),
      notEmulated: sceneNotes,
      // insert / bus FX, sends, outputs as data (the FX page)
      fx: readSceneFx(scene, { kid, leaf: (n, name) => n?.leafByKey.get(name)?.var, projectBoth: leafValue(root, 'sp16BusFx') === 'BOTH', project: projectFx }),
      tracks,
      patterns,
      arrangement: arrangement && rows.length ? { length: rows.length, rows } : null,
    });
  }
  return {
    kind,
    name,
    bpm: projectBpm,
    swingRate: leafValue(root, 'swingRate'),
    masterVolume: leafValue(root, 'masterVolume'),
    sceneIndex: realIndex(leafValue(root, 'sp16xSceneIndex'), leafValue(root, 'sceneIndex')), // stock holds index & 15 when the real start scene is 16..63
    patternIndex: realIndex(leafValue(root, 'sp16xPatternIndex'), leafValue(root, 'patternIndex')),
    playArrangement: asBool(leafValue(root, 'bPlayArrangement')),
    arrangement,
    scenes,
  };
}

/** Every member of a `.tpkg` / `.scn` ({ name, data }), read like readSp16File reads them (strict, then tolerant for device archives). */
export async function readSp16Members(bytes) {
  const errors = [];
  const members = await readSp16Zip(bytes, errors);
  return errors.some((e) => /data descriptor/.test(e)) ? readZipTolerant(bytes, []) : members;
}

/** `vltrgzip`-wrapped blob, or the bare ValueTree some factory/demo projects ship as (starts `ProjectData\0`). */
async function inflateProject(blob) {
  return (await unwrapContainer(blob, { inflate: platformInflate })).payload;
}

function failure(kind, name, message) {
  return {
    kind, name, bpm: undefined, swingRate: undefined, masterVolume: undefined, sceneIndex: undefined, patternIndex: undefined,
      playArrangement: undefined, arrangement: null, scenes: [], warnings: [message],
  };
}

function detectKind(bytes, fileName) {
  const ext = /\.(prj|scn|tpkg)$/i.exec(String(fileName || ''))?.[1]?.toLowerCase();
  if (ext) return ext;
  if (bytes.length > 8 && TEXT.decode(bytes.subarray(0, 8)) === VLTRGZIP_MAGIC) return 'prj';
  return 'tpkg';
}

/**
 * Reads a `.prj`, `.scn` or `.tpkg`. Never throws: problems land in `warnings`.
 * @param {Uint8Array|ArrayBuffer} input
 * @param {string} [fileName] decides the kind (extension), else sniffed
 */
export async function readSp16File(input, fileName = '') {
  const name = stripExt(fileName);
  let bytes;
  try {
    bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  } catch (error) {
    return failure('prj', name, `unreadable input: ${error.message}`);
  }
  const kind = detectKind(bytes, fileName);
  const warnings = [];
  try {
    let blob = bytes;
    let samples;
    let spid = null;
    if (kind === 'tpkg' || kind === 'scn') {
      const zipErrors = [];
      let members = await readSp16Zip(bytes, zipErrors);
      if (zipErrors.some((e) => /data descriptor/.test(e))) {
        // Device-written archives: re-read tolerantly; the strict reader's policy errors no longer apply.
        const tolerant = await readZipTolerant(bytes, warnings);
        members = tolerant;
        warnings.push('ZIP: read tolerantly (data descriptors; CRCs unchecked)');
      } else zipErrors.forEach((e) => warnings.push(e));
      const prj = members.find((m) => /\.prj$/i.test(m.name));
      if (!prj) return { ...failure(kind, name, 'no .prj member in the archive'), warnings: [...warnings, 'no .prj member in the archive'] };
      blob = prj.data;
      samples = new Map();
      members.forEach((m) => { if (m !== prj && !/\.dat$/i.test(m.name)) samples.set(m.name, m.data); });
      spid = kind === 'scn' ? members.find((m) => m.name === SCN_SPID_MEMBER) : null;
    }
    let inflated = await inflateProject(blob);
    if (spid) {
      // A .scn exported without samples: its pad refs live only in uid.spid (TrackData<t> <- SourceId<t>).
      try {
        inflated = fillScnSampleRefs(inflated, await readUidSpidUrls(spid.data), { memberNames: [...samples.keys()] }).inflated;
      } catch (error) { warnings.push(`uid.spid unreadable, pad refs from the .prj only (${error.message})`); }
    }
    const result = await readProjectBlob(inflated, { kind, name, warnings });
    if (samples) result.samples = samples;
    result.warnings = warnings;
    return result;
  } catch (error) {
    return { ...failure(kind, name, `${kind}: ${error.message}`), warnings: [...warnings, `${kind}: ${error.message}`] };
  }
}
