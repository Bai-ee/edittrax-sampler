// Leaf module (no imports): SP-16 export timing constants shared by the planner (arranger-autocreate-build) and the export engine,
// so the planner can model the compiler's arithmetic without pulling the export engine into its bundle.
// The unit's sample rate. sp16-audio-helpers.js exports it as DEFAULT_SAMPLE_RATE for the fallback uses (context or file reports none).
export const SP16_MT_SAMPLE_RATE = 44100;
export const STEPS_PER_BEAT = 4; // 16th steps (4/4)
export const BEATS_PER_BAR = 4;
export const STEPS_PER_BAR = STEPS_PER_BEAT * BEATS_PER_BAR;
/** Tempo used when a scene, project or tick carries none. */
export const DEFAULT_BPM = 120;
/** SP-16 shows tempo to 1 decimal: the export writes (and renders at) the rounded tempo, never a detected 130.0070037841797. */
export const roundBpm1 = (bpm) => Math.round(Number(bpm) * 10) / 10;
