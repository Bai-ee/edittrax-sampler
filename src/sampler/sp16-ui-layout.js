// Loop Studio SP-16 PREVIEW unit: the panel layout table (desktop and phone) and the box functions that place every control.
import { clamp } from './sp16-ui-format.js';

// ── panel layout: ONE table, every control's box as percent of the unit canvas (re-measure here, nowhere else) ──
// Canvas 1260x760. The unit canvas IS the device body: every number below is a measurement of the reference photo's body
// (photo x 85..1185, y 100..725) divided by the body size, so a control lands where it sits on the real panel.
// Boxes are top-left x/y plus w/h; round parts are boxes with w == h in canvas px; caption / text-only parts have x/y = their CENTRE.
// The left column (MODE / HOLD / LED list / touch strip) is gone: x is remapped linearly from the pad block rightwards (pads start at the MAIN OUT margin).
// Repeated parts (pads, key row, step keys, bar keys, encoders) are an origin + pitch, expanded by the box functions below.
export const UNIT_W = 1260;
export const UNIT_H = 760;
export const LAYOUT = {
  mainOut: { x: 6.042, y: 7.605, w: 3.371, h: 5.589 },
  filterFrame: { x: 11.4, y: 5.44, w: 36.22, h: 10.88, lowX: 36.9, highX: 89.6, divX: 76.5 },
  drive: { x: 13.615, y: 7.678, w: 3.09, h: 5.124 },
  overLed: { x: 19.658, y: 10.4, w: 1, h: 0.576 },
  overCap: { x: 20.158, y: 12.4 },
  lpCutoff: { x: 23.214, y: 7.678, w: 3.09, h: 5.124 },
  lpResonance: { x: 32.714, y: 7.678, w: 3.09, h: 5.124 },
  hpCutoff: { x: 42.314, y: 7.678, w: 3.09, h: 5.124 },
  activeKey: { x: 48.913, y: 8.93, w: 1.967, h: 3.261 },
  activeCap: { x: 49.896, y: 15.2 },
  usbCap: { x: 83.975, y: 6.88 },
  usbStop: { x: 82.992, y: 9.09, w: 1.967, h: 3.261 },
  usbLink: { x: 86.548, y: 10.72, w: 2.474, h: 0.16 },
  wakeUp: { x: 81.996, y: 14.16, w: 4.057, h: 1.84 },
  powerBlock: { x: 90.259, y: 7.6, w: 5.196, h: 10 },
  backCap: { x: 90.704, y: 20.16 },
  backKey: { x: 89.418, y: 22.24, w: 3.167, h: 2.88 },
  homeCap: { x: 95.603, y: 20.16 },
  homeKey: { x: 94.807, y: 22.28, w: 1.592, h: 2.639 },
  jog: { x: 89.548, y: 31.841, w: 6.368, h: 10.558 },
  badge: { x: 88.428, y: 58.88, w: 8.907, h: 8 },
  lcd: { x: 47.26, y: 18.24, w: 39.585, h: 37.2 },
  lengthPlate: { x: 90.308, y: 74.64, w: 5.146, h: 1.92 },
  pads: { x: 6.042, y: 18.64, w: 7.719, h: 10, dx: 9.52, dy: 12.512 },
  keyRow: { y: 70.08, h: 3.68, keys: [
    { x: 6.141, w: 7.669 },
    { x: 15.641, w: 7.669 },
    { x: 25.092, w: 7.719 },
    { x: 34.592, w: 7.719 },
    { x: 48.052, w: 4.354 },
    { x: 57.503, w: 4.948 },
    { x: 64.331, w: 5.196 },
    { x: 71.308, w: 5.047 },
    { x: 80.956, w: 5.146 },
    { x: 90.259, w: 5.196 },
  ] },
  stepKeys: { x: 5.364, y: 81.44, w: 3.55, h: 10.16, dx: 4.588, gap: 0, noY: 79.04, noH: 1.76 },
  barKeys: { x: 80.956, y: 84.4, w: 2.9, h: 7.04, dx: 3.857, ledX: 0.15, ledY: 81.6, ledW: 2.701, ledH: 0.88, noY: 79.12, noH: 1.76 },
  encoders: { x: 50.328, y: 59.462, w: 4.027, h: 6.676, dx: 6.65 },
};
const r3 = (v) => Math.round(v * 1000) / 1000;
/** Absolute-position style for a layout box (percent of the unit). */
export function boxStyle(b) {
  return {
    left: `${b.x}%`,
    top: `${b.y}%`,
    ...(b.w != null ? { width: `${b.w}%` } : {}),
    ...(b.h != null ? { height: `${b.h}%` } : {}),
  };
}
/** Pad cell box by grid position (row 0 = top, col 0 = left). `layoutBoxes` is the active layout (default: desktop). */
export const padBox = (row, col, layoutBoxes = LAYOUT) => ({
  x: r3(layoutBoxes.pads.x + col * layoutBoxes.pads.dx), y: r3(layoutBoxes.pads.y + row * layoutBoxes.pads.dy), w: layoutBoxes.pads.w, h: layoutBoxes.pads.h,
});
/**
 * Key row box for key i (0..9): TRACK MUTE SLICE SCALE | SHIFT REC STOP PLAY | SCENE PATTERN, each key has its own measured x / width (phone keys
 * also carry their own y / h).
 */
export function keyRowBox(i, layoutBoxes = LAYOUT) {
  const k = layoutBoxes.keyRow;
  const key = k.keys[i];
  return { x: key.x, y: key.y ?? k.y, w: key.w, h: key.h ?? k.h };
}
/** Step key box (i = 0..15) and its number cap box. Desktop: one row. Phone (stepKeys.cols set): `cols` per row, rows `rowDy` apart. */
export function stepKeyBox(i, layoutBoxes = LAYOUT) {
  const s = layoutBoxes.stepKeys;
  if (s.cols) return { x: r3(s.x + (i % s.cols) * s.dx), y: r3(s.y + Math.floor(i / s.cols) * s.rowDy), w: s.w, h: s.h };
  return { x: r3(s.x + i * s.dx + Math.floor(i / 4) * s.gap), y: s.y, w: s.w, h: s.h };
}
export function stepNoBox(i, layoutBoxes = LAYOUT) {
  const s = layoutBoxes.stepKeys;
  if (s.cols) return { x: r3(s.x + (i % s.cols) * s.dx), y: r3(s.noY + Math.floor(i / s.cols) * s.rowDy), w: s.w, h: s.noH };
  return { x: r3(s.x + i * s.dx + Math.floor(i / 4) * s.gap), y: s.noY, w: s.w, h: s.noH };
}
/** Bar key (i = 0..3) and its LED. */
export const barKeyBox = (i,
  layoutBoxes = LAYOUT) => ({ x: r3(layoutBoxes.barKeys.x + i * layoutBoxes.barKeys.dx), y: layoutBoxes.barKeys.y, w: layoutBoxes.barKeys.w,
  h: layoutBoxes.barKeys.h });
/** Number cap above bar key i. */
export const barNoBox = (i,
  layoutBoxes = LAYOUT) => ({ x: r3(layoutBoxes.barKeys.x + i * layoutBoxes.barKeys.dx), y: layoutBoxes.barKeys.noY,
  w: layoutBoxes.barKeys.w, h: layoutBoxes.barKeys.noH });
export const barLedBox = (i, layoutBoxes = LAYOUT) => ({
  x: r3(layoutBoxes.barKeys.x + i * layoutBoxes.barKeys.dx + layoutBoxes.barKeys.ledX), y: layoutBoxes.barKeys.ledY,
    w: layoutBoxes.barKeys.ledW, h: layoutBoxes.barKeys.ledH,
});
/** Encoder i (0..5), centred on its x. */
export const encoderBox = (i, layoutBoxes = LAYOUT) => ({
  x: r3(layoutBoxes.encoders.x + i * layoutBoxes.encoders.dx - layoutBoxes.encoders.w / 2), y: layoutBoxes.encoders.y,
    w: layoutBoxes.encoders.w, h: layoutBoxes.encoders.h,
});

// ── PHONE layout (C Drawer): one screen, drawn at 1:1 CSS px (no unit scaling), sized from the real layer ──
// Top to bottom: nav row (SCENE PATTERN BACK HOME, 4 equal keys), the LCD, mode row (TRACK MUTE SLICE SCALE, 4 equal keys), pads 4x4, and the SEQUENCE drawer
// docked at the bottom. The drawer peek holds a handle zone, LENGTH + bar keys 1-4 and the transport (SHIFT REC STOP PLAY); pulled up it covers the pads with
// the 16 step keys (4x4, same footprint as the pads) and the CLASSIC / EMBER switch. Hidden on phone: MAIN OUT, DRIVE, OVER, filter frame + knobs, ACTIVE,
// USB STOP / link / WAKE UP, power block, jog, model badge, the 6 encoders, the step / pad / bar number captions (numbers move into the keys).
// Boxes are percent of the unit like LAYOUT, so the same box helpers draw both. `phoneLayout(W, H)` takes the available CSS px of the scroll area.
// Spacing grid 4 / 8 / 12 / 16 / 20, side margins 12.
export const PHONE_TRANSPORT_H = 52;
// HOME screen stack inside the LCD glass (CSS px, top to bottom): topbar, header row (PROJECT BPM SCENE PATTERN STEP), the 4x4 track tiles, then the
// bottom block (TRACK tab + soft keys on one row, then the param row). The LCD bezel (6px padding + 1px border) is PHONE_LCD.bezel on each side pair.
export const PHONE_LCD = { bezel: 14, topbar: 32, header: 28, bottom: 58, gridPad: 4, gridGap: 4, minTile: 28 };
/** Heights of the HOME stack for an LCD box of `lcdH` CSS px (bezel included); `fits` is true when nothing overlaps and the tiles are tall enough. */
export function phoneHomeBlocks(lcdH) {
  const c = PHONE_LCD;
  const inner = lcdH - c.bezel;
  const gridH = inner - c.topbar - c.header - c.bottom;
  const tileH = (gridH - c.gridPad * 2 - c.gridGap * 3) / 4;
  return { inner, topbar: c.topbar, header: c.header, gridH, tileH, bottom: c.bottom, sum: c.topbar + c.header + gridH + c.bottom,
    fits: gridH > 0 && tileH >= c.minTile };
}
const PH = {
  m: 12, g: 8, padGap: 8, keyH: 44, minKey: 44, handleH: 44, barH: 44, bottomPad: 12, maxLcd: 400, targetPads: 216, minPads: 200,
};
PH.minLcdLandscape = 440;
// EMBER on a phone: HOME needs 4 tiles of 52 (strip, two-line name), the two-row dock and the two header rows, so its LCD is never shorter than this.
PH.minLcdEmber = 480;
PH.peekH = PH.handleH + PH.barH + PH.g + PHONE_TRANSPORT_H + PH.bottomPad;
PH.minLcd = PHONE_LCD.bezel + PHONE_LCD.topbar + PHONE_LCD.header + PHONE_LCD.bottom + PHONE_LCD.gridPad * 2 + PHONE_LCD.gridGap * 3 + 4 * PHONE_LCD.minTile;
/** The nav row (above the LCD) and the mode row (under it), left to right: indexes into the key row, or 'back' / 'home'. */
export const PHONE_NAV_KEYS = [8, 9, 'back', 'home'];
export const PHONE_MODE_KEYS = [0, 1, 2, 3];
/** A pad this narrow (CSS px) cannot hold the number plate and the SL/EN text side by side: the badge becomes a dot. */
export const PAD_BADGE_COMPACT_W = 80;
export const padBadgeCompact = (padW) => padW < PAD_BADGE_COMPACT_W;
export function phoneLayout(W, H, ember = false) {
  const { m, g } = PH;
  const cw = W - m * 2;
  const fixed = m + PH.keyH + g + g + PH.keyH + g + g + PH.peekH;
  const rest = Math.max(0, H - fixed);
  // a landscape phone scrolls: the LCD keeps a usable height instead of being squeezed to the layer
  const minLcd = Math.max(W > H ? Math.max(PH.minLcd, PH.minLcdLandscape) : PH.minLcd, ember ? PH.minLcdEmber : 0);
  const lcdH = clamp(rest - PH.targetPads, minLcd, Math.max(PH.maxLcd, minLcd));
  const padsH = Math.max(PH.minPads, rest - lcdH); // a tall phone: the extra goes to the pads
  const navY = m;
  const lcdY = navY + PH.keyH + g;
  const modeY = lcdY + lcdH + g;
  const padsY = modeY + PH.keyH + g;
  const drawerTop = padsY + padsH + g; // closed: the peek starts here and runs to the bottom of the unit
  const Hu = drawerTop + PH.peekH;
  const PX = (v) => r3((v / W) * 100);
  const PY = (v) => r3((v / Hu) * 100);
  const padW = (cw - PH.padGap * 3) / 4;
  const padH = (padsH - PH.padGap * 3) / 4;
  // open drawer: the 4x4 step keys (>= 44 tall, never taller than the pads) plus the gap above the bar row; the drawer top then reaches the pads' top edge
  const stepKeyH = Math.max(PH.minKey, Math.floor((padsH - PH.padGap * 3) / 4));
  const stepsH = stepKeyH * 4 + PH.padGap * 3;
  return {
    W, H: Hu, lcdPx: { w: cw, h: lcdH }, padPx: { w: padW, h: padH },
    navRow: { x: PX(m), y: PY(navY), w: PX(cw), h: PY(PH.keyH) },
    lcd: { x: PX(m), y: PY(lcdY), w: PX(cw), h: PY(lcdH) },
    modeRow: { x: PX(m), y: PY(modeY), w: PX(cw), h: PY(PH.keyH) },
    pads: { x: PX(m), y: PY(padsY), w: PX(padW), h: PY(padH), dx: PX(padW + PH.padGap), dy: PY(padH + PH.padGap) },
    // drawer, CSS px: peekH is its closed height; pulled up it grows by `travel` (the steps grid + one gap), `stepsH` is the grid height, `stepKeyH` one key
    drawer: { top: drawerTop, peekH: PH.peekH, travel: stepsH + g, stepsH, stepKeyH, handleH: PH.handleH, barH: PH.barH, gap: g },
  };
}
/** Which layout fits the layer: a narrow portrait layer (or any layer under 520 wide) gets the phone unit. */
export const layoutKeyFor = (w, h) => ((w < 700 && h > w) || w < 520 || (h < 520 && w < 900) ? 'phone' : 'desktop');
