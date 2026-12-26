// SP-16 preview, EMBER view: the ARRANGER table rows (No., POSITION, LENGTH, SCENE, PATTERN, REPEAT, BPM). Pure: reads rows and scenes, writes nothing.
import { two } from './sp16-lcd-consts.js';
const STEPS_PER_BAR = 16;

/** Bars one pass of a pattern lasts (a long pattern counts all its bars); 1 when the scene or pattern is missing. */
export function patternBars(scene, patternIndex) {
  const p = scene?.patterns?.find((x) => x.index === patternIndex);
  const len = Number.isInteger(p?.realLength) && p.realLength > 0 ? p.realLength : Number.isInteger(p?.length) && p.length > 0 ? p.length : STEPS_PER_BAR;
  return Math.max(1, Math.ceil(Math.min(len, 256) / STEPS_PER_BAR));
}

/**
 * One display row per arrangement row. `rows`: [{ row, scene, pattern, repeats, bpm }], `scenesBySlot`: Map slot -> scene.
 * position = the bar the row starts on (1-based, running total), length = bars of the row (pattern bars x repeats).
 */
export function arrangerTable(rows, scenesBySlot) {
  let bar = 1;
  return rows.map((r, i) => {
    const scene = scenesBySlot.get(r.scene);
    const pattern = Number.isInteger(r.pattern) ? r.pattern : 0;
    const repeats = Math.max(1, r.repeats || 1);
    const length = patternBars(scene, pattern) * repeats;
    const out = {
      key: i, row: r.row ?? i, no: two(i + 1), position: String(bar).padStart(3, '0'), length: String(length), scene: two(r.scene + 1),
        sceneName: scene?.name || '',
      pattern: two(pattern + 1), repeat: String(repeats), bpm: r.bpm > 0 ? Number(r.bpm).toFixed(1) : '--',
    };
    bar += length;
    return out;
  });
}

/** The index (in the shown rows) whose file row is `fileRow`, or -1. */
export const focusIndexOf = (rows, fileRow) => rows.findIndex((r) => (r.row ?? -1) === fileRow);

export const ROW_BPM_MIN = 40;
const ROW_BPM_MAX = 300;
const round1 = (v) => Math.round(v * 10) / 10;

/** The tempo a row plays at: its own BPM, else the nearest earlier row's, else `fallback` (the scene / project tempo). */
export function rowTempo(rows, i, fallback) {
  for (let k = i; k >= 0; k -= 1) if (rows[k]?.bpm > 0) return rows[k].bpm;
  return Number.isFinite(fallback) && fallback > 0 ? fallback : 120;
}

/**
 * Row BPM one knob click on: 1 BPM a click (fine = 0.1). "--" (0, keep the tempo) starts from the tempo the row plays at;
 * turning below ROW_BPM_MIN goes back to "--", as on the unit where "--" is the lowest value.
 */
export function rowBpmStep(rows, i, delta, { fine = false, fallback } = {}) {
  const cur = rows[i]?.bpm > 0 ? rows[i].bpm : 0;
  if (!cur) return delta > 0 ? round1(Math.min(ROW_BPM_MAX, Math.max(ROW_BPM_MIN, rowTempo(rows, i - 1, fallback)))) : 0;
  const next = round1(cur + delta * (fine ? 0.1 : 1));
  if (next < ROW_BPM_MIN) return 0;
  return Math.min(ROW_BPM_MAX, next);
}
