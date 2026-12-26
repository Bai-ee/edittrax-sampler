// Loop Studio: the two generated .scn members, the uid.spid sample index and the 68-byte .wav.dat sidecar.

import { PADS_PER_SCENE } from './sp16-format/constants.js';
import { concat } from './sp16-bytes.js';
import { encodeDoubleField, encodeIntField, encodeStringField, keyBytes } from './sp16-tlv.js';

/** The SP-16 has 16 pads; a scene always carries exactly 16 TrackData blocks. */
export const SCN_MAX_PADS = PADS_PER_SCENE;
/** Every `.wav.dat` sidecar is exactly this long — the unit's `SampleAdjunctData`. */
export const SCN_ADJUNCT_BYTES = 68;

// ── Generated members ────────────────────────────────────────────────────

/**
 * The `ScenePackId` manifest: 16 `SourceId` records in PAD order, each holding
 * the sample's exact byte `size`, its `adjunctSize` (68 with a `.wav.dat`, else
 * 0) and the INSTALL `url` the unit copies it to. Empty pads carry 0/0/"".
 * Sizes must match the zip members exactly.
 */
export function buildUidSpid(records) {
  const rows = [];
  for (let i = 0; i < SCN_MAX_PADS; i += 1) {
    const rec = records[i] || null;
    rows.push(concat([
      keyBytes(`SourceId${i}`),
      new Uint8Array([0x01, 0x03]), // 3 leaves
      keyBytes('size'), encodeIntField(rec ? rec.size : 0),
      keyBytes('adjunctSize'), encodeIntField(rec ? rec.adjunctSize : 0),
      keyBytes('url'), encodeStringField(rec ? rec.url : ''),
      new Uint8Array([0x00]), // no containers
    ]));
  }
  return concat([
    keyBytes('ScenePackId'),
    new Uint8Array([0x00, 0x01, SCN_MAX_PADS]), // no leaves, 16 containers
    ...rows,
  ]);
}

/**
 * A `SampleAdjunctData` sidecar (always 68 bytes): the per-sample analysis the
 * unit would otherwise have to guess. `bar` = the loop's length in bars, `bpm`
 * = the tempo the grid actually used, `sampleNum` = exact frame count. Writing
 * real values here is what gives MT stretch a source tempo to work from.
 */
export function buildSampleAdjunct({ bar, bpm, sampleNum }) {
  const bytes = concat([
    keyBytes('SampleAdjunctData'),
    new Uint8Array([0x01, 0x03]),
    keyBytes('bar'), encodeDoubleField(bar),
    keyBytes('bpm'), encodeDoubleField(bpm),
    keyBytes('sampleNum'), encodeIntField(sampleNum),
    new Uint8Array([0x00]),
  ]);
  if (bytes.length !== SCN_ADJUNCT_BYTES) {
    throw new Error(`SampleAdjunctData is ${bytes.length} bytes, expected ${SCN_ADJUNCT_BYTES}`);
  }
  return bytes;
}
