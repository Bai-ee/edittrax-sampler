// SP-16 preview, EMBER view: the dock map. The six cells under the screen (knobs 1-6) for the page on screen.
// `dockFor` is the ONE place that says which knob does what. A cell with `turn` ends in an existing edit function handed in through `ops`
// (this module never writes project data itself); a cell without `turn` is read-only and is drawn dim.
import { panLabel, pitchLabel, stretchLabel, triggerLabel, clamp } from './sp16-preview-ui.js';
import { HOME_DOCK, ARRANGER_DOCK } from './sp16-ember-pages.js';
import { sequenceDock } from './sp16-ember-seq-dock.js';
import { sceneManagerDock } from './sp16-ember-scene.js';

const DASH = '--';
const cell = (def, text, extra = {}) => ({
  id: def.id, label: def.label, short: def.short || def.label, text, ratio: null, lockable: !!def.lock, turn: null, ...extra,
});

/** HOME and TRACK MENU: the selected track's values (read-only). `volumeRaw` is the tweaked volume or null. */
export function homeDock(pad, volumeRaw = null) {
  const has = !!pad?.sample;
  const volume = volumeRaw !== null ? volumeRaw : Number.isFinite(pad?.volume) ? pad.volume : null;
  const texts = [
    volume === null ? DASH : String(volume),
    pad ? panLabel(pad.pan) : DASH,
    has ? pitchLabel(pad.pitchCent) : DASH,
    has ? stretchLabel(pad.stretchMode) : DASH,
    has ? (pad.bLoop ? 'ON' : 'OFF') : DASH,
    has ? triggerLabel(pad.triggerMode) : DASH,
  ];
  return HOME_DOCK.map((def, i) => cell(def, texts[i], { ratio: i === 0 && volume !== null ? clamp(volume / 127, 0, 1) : null }));
}

/** ARRANGER: the focused row's SCENE, PATTERN, REPEAT, BPM turn through `ops.arrStep(field, delta)`; MOVE ROW through `ops.arrMove(delta)` (up = earlier). */
export function arrangerDock(row, ops = {}, rowIndex = -1) {
  const texts = [
    row ? String(row.scene + 1).padStart(2, '0') : DASH,
    row ? String((Number.isInteger(row.pattern) ? row.pattern : 0) + 1).padStart(2, '0') : DASH,
    row ? String(Math.max(1, row.repeats || 1)) : DASH,
    row && row.bpm > 0 ? Number(row.bpm).toFixed(1) : DASH,
    DASH,
    row && rowIndex >= 0 ? `ROW ${rowIndex + 1}` : DASH,
  ];
  const turnOf = (def) => {
    if (!row) return null;
    if (def.id === 'move') return ops.arrMove ? (delta) => ops.arrMove(-delta) : null; // knob up moves the row up the list
    return def.field && ops.arrStep ? (delta) => ops.arrStep(def.field, delta) : null;
  };
  return ARRANGER_DOCK.map((def, i) => cell(def, texts[i], { turn: turnOf(def) }));
}

/**
 * The six dock cells for a page, or [] when the page has no dock (PROJECT, UTILITY and their sub-pages).
 * page: home | trackmenu | arranger | anything else. pad: the selected track's pad. row: the focused arranger row.
 */
export function dockFor({
  page, pad = null, volumeRaw = null, row = null, rowIndex = -1, ops = {}, seq = null, scene = null,
} = {}) {
  if (page === 'sequence') return seq || sequenceDock();
  if (page === 'home' || page === 'trackmenu') return homeDock(pad, volumeRaw);
  if (page === 'arranger') return arrangerDock(row, ops, rowIndex);
  if (page === 'scenemanager') return sceneManagerDock(scene);
  return [];
}

/** The small tab above the dock: what the knobs belong to. */
export function dockTab({ page, track = 0 } = {}) {
  if (page === 'arranger') return 'ARRANGER';
  if (page === 'sequence') return 'SEQUENCE';
  if (page === 'scenemanager') return 'SCENE MANAGER';
  if (page === 'home' || page === 'trackmenu') return `TRACK ${track + 1}`;
  return '';
}
