// SP-16 preview, EMBER view: static page tables (page names, tile order, list rows, dock labels). Labels and order only, no logic.
// Names and order follow the public EMBER16 manual (screen map, TRACK MENU, UTILITY). `live: false` rows are drawn dim in their real place.

/** Page ids kept on the EMBER nav stack. Views owned by Sp16Preview (OPEN list, FOLDERS, FAVORITES, VOX, ARRANGER) are not on the stack. */
export const PAGE_TITLES = {
  home: 'HOME',
  project: 'PROJECT',
  utility: 'UTILITY',
  display: 'DISPLAY',
  apps: 'APPS',
  tools: 'TOOLS',
  about: 'ABOUT',
  trackmenu: 'TRACK MENU',
  sequence: 'SEQUENCE',
  scenemanager: 'SCENE MANAGER',
  mixer: 'MIXER',
  fx1: 'FX1',
  fx2: 'FX2',
  fx3: 'FX3',
  busfx: 'MASTER/SEND FX',
  output: 'OUTPUT SETTING',
  playback: 'PLAYBACK',
  amp: 'AMP ENVELOPE',
  lfo: 'LFO',
  tracksetting: 'TRACK SETTING',
  browse: 'BROWSE',
  sampling: 'SAMPLING/EDIT',
};

/** Titles of the Sp16Preview views that EMBER draws with the classic body or its own ARRANGER page. */
export const VIEW_TITLES = {
  load: 'OPEN', folders: 'FOLDERS', favorites: 'FAVORITES', vox: 'VOX', arranger: 'ARRANGER',
};

/** The four header page buttons, in EMBER order. `page` is what a tap does when live. */
export const HEADER_BUTTONS = [
  { id: 'track-setting', label: 'TRACK SETTING', short: 'TRACK', live: true },
  { id: 'mixer', label: 'MIXER', short: 'MIXER', live: true },
  { id: 'arranger', label: 'ARRANGER', short: 'ARRANGER', live: true },
  { id: 'utility', label: 'UTILITY', short: 'UTILITY', live: true },
];

/** TRACK MENU tiles in selector order (the order the selector walks and wraps). `strip` marks the full-width SEQUENCE strip. */
export const TRACK_MENU_TILES = [
  { id: 'browse', label: 'BROWSE', live: true, row: 'top' },
  { id: 'sampling-edit', label: 'SAMPLING/EDIT', live: true, row: 'top' },
  { id: 'playback', label: 'PLAYBACK', live: true, row: 'chain' },
  { id: 'amp-envelope', label: 'AMP ENVELOPE', live: true, row: 'chain' },
  { id: 'fx1', label: 'FX1', live: true, row: 'chain' },
  { id: 'fx2', label: 'FX2', live: true, row: 'chain' },
  { id: 'fx3', label: 'FX3', live: true, row: 'chain' },
  { id: 'sequence', label: 'SEQUENCE', live: true, row: 'strip' },
  { id: 'mixer', label: 'MIXER', live: true, row: 'chain' },
  { id: 'lfo', label: 'LFO', live: true, row: 'stack' },
  { id: 'mod', label: 'MOD', live: false, row: 'stack' },
];

// List rows. kind: 'go' opens a nav page, 'act' runs a named action, 'view' is the VIEW switch, 'dim' is not built yet.
/** PROJECT menu, EMBER order. */
export const PROJECT_ROWS = [
  { id: 'create-new', label: 'CREATE NEW', kind: 'dim' },
  { id: 'open', label: 'OPEN', kind: 'act' },
  { id: 'save', label: 'SAVE', kind: 'act' },
  { id: 'save-as', label: 'SAVE AS', kind: 'dim' },
  { id: 'delete', label: 'DELETE', kind: 'dim' },
  { id: 'save-as-package', label: 'SAVE AS PACKAGE', kind: 'dim' },
  { id: 'render-audio', label: 'RENDER AUDIO', kind: 'dim' },
];

/** UTILITY list, EMBER group order. TOOLS holds what only this preview has. */
export const UTILITY_ROWS = [
  { id: 'project-setting', label: 'PROJECT SETTING', kind: 'dim' },
  { id: 'machine-setting', label: 'MACHINE SETTING', kind: 'dim' },
  { id: 'network-audio', label: 'NETWORK AUDIO', kind: 'dim' },
  { id: 'display', label: 'DISPLAY', kind: 'go', page: 'display' },
  { id: 'apps', label: 'APPS', kind: 'go', page: 'apps' },
  { id: 'tools', label: 'TOOLS', kind: 'go', page: 'tools' },
  { id: 'information', label: 'INFORMATION', kind: 'dim' },
];

const DISPLAY_ROWS = [
  { id: 'view', label: 'VIEW', kind: 'view' },
];

const APPS_ROWS = [
  { id: 'about', label: 'ABOUT', kind: 'go', page: 'about' },
  { id: 'files', label: 'FILES', kind: 'dim' },
  { id: 'chop', label: 'CHOP', kind: 'dim' },
];

const TOOLS_ROWS = [
  { id: 'folders', label: 'FOLDERS', kind: 'act' },
  { id: 'favorites', label: 'FAVORITES', kind: 'act' },
  { id: 'vox', label: 'VOX', kind: 'act' },
  { id: 'auto-tweak', label: 'AUTO TWEAK', kind: 'act' },
  { id: 'auto-arr', label: 'AUTO ARR', kind: 'act' },
  { id: 'to-arrange', label: 'TO ARRANGE', kind: 'act' },
];

/** The list that belongs to a list page (null for pages that are not lists). */
export function rowsFor(page) {
  return {
    project: PROJECT_ROWS, utility: UTILITY_ROWS, display: DISPLAY_ROWS, apps: APPS_ROWS, tools: TOOLS_ROWS,
  }[page] || null;
}

/** Number of focus stops on a page (list rows, TRACK MENU tiles, the 16 HOME tracks). */
export function focusCount(page) {
  if (page === 'home') return 16;
  if (page === 'trackmenu') return TRACK_MENU_TILES.length;
  if (page === 'scenemanager') return 16; // the 16 scene cells of the shown bank
  return rowsFor(page)?.length || 0;
}

/** HOME dock labels (knobs 1-6). `lock`: the unit draws these labels red (a step can lock them). `short`: phone text. */
export const HOME_DOCK = [
  { id: 'volume', label: 'VOLUME', short: 'VOLUME', lock: true },
  { id: 'pan', label: 'PAN', short: 'PAN', lock: true },
  { id: 'pitch', label: 'PITCH', short: 'PITCH', lock: false },
  { id: 'time-stretch', label: 'TIME STRETCH', short: 'STRETCH', lock: false },
  { id: 'loop', label: 'LOOP', short: 'LOOP', lock: false },
  { id: 'trigger-mode', label: 'TRIGGER MODE', short: 'TRIG', lock: false },
];

/** ARRANGER dock labels (knobs 1-6). */
export const ARRANGER_DOCK = [
  { id: 'scene', label: 'SCENE', field: 'scene' },
  { id: 'pattern', label: 'PATTERN', field: 'pattern' },
  { id: 'repeat', label: 'REPEAT', field: 'repeats' },
  { id: 'bpm', label: 'BPM', field: 'bpm' },
  { id: 'headphones', label: 'HEADPHONES', short: 'HP', field: null }, // the unit's knob 5: no headphone bus here, drawn dim
  { id: 'move', label: 'MOVE ROW', short: 'MOVE', field: null }, // knob 6 (the unit's MASTER, which has no level here): turning moves the focused row
];

/** The two names of the view switch. */
export const VIEW_MODES = ['classic', 'ember'];
export const VIEW_LABELS = { classic: 'CLASSIC', ember: 'EMBER' };

/** The PROJECT SAVE row: live only with something to save, and not while a save runs or after it finished (same rule as the classic SAVE soft key). */
export const saveRowLive = ({ canSaveTempo, editedAny, tempoSaving, tempoSaved }) => !!canSaveTempo && !!editedAny && !tempoSaving && !tempoSaved;
