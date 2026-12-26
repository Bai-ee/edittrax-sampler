// SP-16 project format: sizes, counts and fixed strings, one definition each.
// Leaf module: imports only the vendored EMBER modules that already own a value, so every other file can import it.
// Each constant carries a one-line note on where the value comes from.
import { MAX_SCENES, MAX_PATTERNS, SLOTS_PER_BANK, BANK_COUNT } from '../ember/scene/banks.mjs';
import { STEP_BYTES, EMPTY_TRACK, EMPTY_STEP } from '../ember/pattern/step-word.mjs';
import { MAGIC } from '../ember/prj/container.mjs';

// Re-exported where the vendored EMBER code owns the value (do not redefine these here).
export { MAX_SCENES, MAX_PATTERNS, SLOTS_PER_BANK, BANK_COUNT, EMPTY_TRACK, EMPTY_STEP };
/** A scene or pattern slot index runs 0..63 (banks A-D, 16 slots each). */
export const SCENES_TOTAL = MAX_SCENES;
/** Bytes of one step record: 38 little-endian int32 words (ember `STEP_BYTES`). */
export const STEP_RECORD_BYTES = STEP_BYTES;
/** `vltrgzip` envelope magic (ember `MAGIC`). */
export const VLTRGZIP_MAGIC = MAGIC;

/** Pads (tracks) per scene: a scene carries exactly 16 TrackData blocks. */
export const PADS_PER_SCENE = 16;
/** Scenes in one bank, and scenes a single-bank export may use. Bank B-D scenes start at this index. */
export const SCENES_PER_BANK = SLOTS_PER_BANK;
/** Patterns an exported scene may hold (the writer and compiler cap at one bank of patterns). */
export const PATTERNS_PER_EXPORT_SCENE = 16;
/** Steps in a PatternData.Steps grid per track (the unit's maximum pattern length). */
export const STEPS_PER_PATTERN = 64;
/** Bytes of a legacy (older firmware, factory demo) step record; only its coordinate pair is read. */
export const LEGACY_STEP_RECORD_BYTES = 112;

/** Rows in ArrangementData.Sections (observed in native files). */
export const ARRANGEMENT_ROWS = 999;
/** Bytes per arrangement row: u8 scene, u8 pattern, u16 repeats, f32 bpm (layout offsets in enums.js). */
export const ARRANGEMENT_ROW_BYTES = 8;

/** Sample rate and depth the unit loads without error (24-bit fails to load on the device). */
export const SP16_SAMPLE_RATE = 44100;

/** Characters kept of a song or project name (the writer's own cap; no device limit is known). */
export const NAME_MAX_CHARS = 40;

/** Warn when sample PCM exceeds this many MB. A guess: the unit's real limit is unverified. */
export const RAM_WARN_MB = 200;
export const RAM_WARN_BYTES = RAM_WARN_MB * 1024 * 1024;

/** Sample reference namespaces inside a project (`<namespace>/<relative path>`). */
export const SAMPLE_NS_INTERNAL = '$Int0/%Smp';
export const SAMPLE_NS_EXTERNAL = '$Ext0/%Smp';
/** Package-local temporary samples: resolved to members of the .tpkg / .scn archive. */
export const SAMPLE_NS_TEMP = '$Int0/%Tmp';
/** Where the unit installs a scene's bundled samples on import. */
export const SAMPLE_NS_IMPORTED = `${SAMPLE_NS_INTERNAL}/[Imported]`;
/** Namespaces the reader recognises, in its lookup order. */
export const SAMPLE_NAMESPACES_KNOWN = Object.freeze([SAMPLE_NS_INTERNAL, SAMPLE_NS_TEMP, SAMPLE_NS_EXTERNAL]);
