// SP-16 preview: the project master settings of the MASTER/SEND FX page (send RETURN level, MASTER volume, SOFT LIMIT). Pure: texts and the
// fx-project op a step makes (sp16-fx-edit.js writes it into ProjectData; sp16-fx-play.js plays RETURN and SOFT LIMIT).
import { PROJECT_FX, clampInt } from './sp16-fx.js';

const STEP = 8; // a coarse step; SHIFT steps by 1
const projectDef = (leaf) => PROJECT_FX.find((d) => d.leaf === leaf) || null;

/** The value a project setting has in a scene's FX model (the file's value, or the default when the leaf is missing). */
function projectValue(fx, leaf) {
  const def = projectDef(leaf);
  const v = fx?.project?.[leaf];
  if (!def) return null;
  if (def.kind === 'bool') return typeof v === 'boolean' ? v : def.def;
  return Number.isFinite(v) ? v : def.def;
}

/** Display text: "100", "ON" / "OFF". */
export const projectText = (fx, leaf) => { const v = projectValue(fx, leaf); return typeof v === 'boolean' ? (v ? 'ON' : 'OFF') : String(v ?? '--'); };

/** The op one step makes (`delta` +1 / -1; a bool toggles), or null when nothing changes. */
export function projectStepOp(fx, leaf, delta, fine = false) {
  const def = projectDef(leaf);
  if (!def || !fx) return null;
  const cur = projectValue(fx, leaf);
  if (def.kind === 'bool') return { op: 'fx-project', key: leaf, value: !cur };
  const value = clampInt(cur + Math.sign(delta) * (fine ? 1 : STEP), def.min, def.max);
  return value === cur ? null : { op: 'fx-project', key: leaf, value };
}

/** The LCD message after a change. */
export function projectOsd(leaf, value) {
  const def = projectDef(leaf);
  if (!def) return '';
  if (def.kind === 'bool') return `${def.label} ${value ? 'ON' : 'OFF'} (PROJECT)`;
  if (leaf === 'masterVolume') return `${def.label} VOL ${value} OF ${def.max} (SAVED, THE UNIT KNOB SETS THE LEVEL)`;
  return `${def.label} ${value} OF ${def.max} (PROJECT)`;
}
