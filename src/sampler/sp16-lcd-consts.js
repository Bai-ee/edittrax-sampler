// SP-16 preview: small constants and one-line helpers shared by Sp16Preview and the two LCD views (classic and EMBER).
export const two = (n) => String(n).padStart(2, '0');
/** File name without its extension (one short alphanumeric suffix). */
export const fileBase = (name) => String(name || '').replace(/\.[A-Za-z0-9]+$/, '');
export const TRACKS = 16; // tracks of a scene
export const BLOCK_STEPS = 64; // steps of one pattern block (a pattern is up to 4 blocks)
// How long an on-screen message (OSD) stays up: three tiers. Short = a quick confirmation or knob readout, normal = information, long = an error or warning.
export const OSD_SHORT_MS = 1800;
export const OSD_NORMAL_MS = 3500;
export const OSD_LONG_MS = 6000;
export const OSD_DEFAULT_MS = OSD_SHORT_MS; // when the caller gives no time
export const dash = '--';
// Tooltips are off across this tool (see LoopStudio.jsx SR_ONLY): accessible names are visually hidden text, never title / aria-label.
export const SR_ONLY = {
  position: 'absolute', width: 1, height: 1, padding: 0, margin: -1, overflow: 'hidden', clip: 'rect(0 0 0 0)', whiteSpace: 'nowrap', border: 0,
};
export const FAV_WINDOW_MIN = 100; // FAVORITES renders every row up to this many, then only the visible window
export const FAV_LIST_H = 200; // FAVORITES list viewport (px) before it is measured
export const FAV_SLOTS = 16; // slots of a folder (a master project holds 16 scenes)
export const PEEK_ERRORS = { locked: 'LIBRARY LOCKED', load: 'COULD NOT LOAD', empty: 'NO PATTERN TO PREVIEW', silent: 'NO SOUND LOADED' };
// Hardware order: top row is pads 13-16, bottom row is pads 1-4.
export const PAD_ORDER = [12, 13, 14, 15, 8, 9, 10, 11, 4, 5, 6, 7, 0, 1, 2, 3];
export const KIND_CODES = { stretch: 'ST', gate: 'GT', slices: 'SL', fx: 'FX', mode: 'MD', velocity: 'VL', envelope: 'EN' };
export const NOT_IN_PREVIEW = 'NOT IN PREVIEW';
