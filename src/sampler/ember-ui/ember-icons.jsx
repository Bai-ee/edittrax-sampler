'use client';

// SP-16 preview, EMBER view: our own icon set. Drawn for this project on a 24px grid (1.5-2px strokes, currentColor); the shapes name
// the function (a clipped wave for the limiter, two reels for the tape echo), not any product's artwork. Nothing here is traced from
// another unit, app or website.
//
// One geometry, three looks, chosen by `data-ico` on #sp16-ember-screen (EMBER_ICON_STYLE below, one constant to flip):
//   thin   hairline strokes, round ends
//   bold   heavier strokes, round ends
//   lcd    heavy strokes, square ends, hard edges and filled accents: closest to a small LCD glyph (the default)
import React from 'react';
import { EMBER_ICONS_CSS } from './ember-icons-css.js';
export { EMBER_ICONS_CSS };

export const EMBER_ICON_STYLE = 'lcd';

// Shapes of class "f" are accents: filled (translucent) in the lcd style, plain strokes otherwise.
const F = 'f';
const dot = (cx, cy, r = 1.2) => <circle cx={cx} cy={cy} r={r} className={F} />;

const ICONS = {
  // ---- page buttons and chrome ----
  project: <><path d="M3.5 7.5V19h17V9h-8l-2-2.5z" className={F} /><path d="M8 13.5h8" /></>,
  back: <path d="M14.5 5L7.5 12l7 7M8 12h12" />,
  'track-setting': <><path d="M3.5 8h17M3.5 16h17" /><path d="M8 4.5v7" /><path d="M16 12.5v7" /></>,
  mixer: <><path d="M6 4v16M12 4v16M18 4v16" /><rect x="3.5" y="13" width="5" height="3.5" className={F} /><rect x="9.5" y="6.5" width="5"
    height="3.5" className={F} /><rect x="15.5" y="10" width="5" height="3.5" className={F} /></>,
  arranger: <><rect x="3.5" y="4.5" width="9" height="4" className={F} /><rect x="9.5" y="10" width="11" height="4"
    className={F} /><rect x="3.5" y="15.5" width="6" height="4" className={F} /></>,
  utility: <><circle cx="12" cy="12" r="3.2" /><path d="M12 3.5v3M12 17.5v3M3.5 12h3M17.5 12h3M6 6l2.1 2.1M15.9 15.9L18 18M18 6l-2.1 2.1M8.1 15.9L6 18" /></>,
  chevron: <path d="M9 5.5l6.5 6.5L9 18.5" />,
  close: <path d="M5.5 5.5l13 13M18.5 5.5l-13 13" />,
  bypass: <><path d="M12 3.5v8" /><path d="M7 6.8a7.5 7.5 0 1 0 10 0" /></>,
  off: <><circle cx="12" cy="12" r="8" /><path d="M6.4 17.6L17.6 6.4" /></>,
  // ---- track menu tiles ----
  browse: <><circle cx="10.5" cy="10.5" r="6" className={F} /><path d="M15 15l5.5 5.5" /></>,
  'sampling-edit': <><path d="M3.5 12h2.5l1.5-5 3 10 3-12 2 8 1.5-3h3.5" /></>,
  playback: <path d="M8 5l11 7-11 7z" className={F} />,
  'amp-envelope': <path d="M3.5 19.5L8 5.5l4 7h5l3.5 7" />,
  fx: <><path d="M12 3.5l2 6.5 6.5 2-6.5 2-2 6.5-2-6.5L3.5 12 10 10z" className={F} /></>,
  lfo: <path d="M3 12c3-9 6-9 9 0s6 9 9 0" />,
  mod: <><circle cx="6" cy="7" r="2.5" /><circle cx="18" cy="17" r="2.5" /><path d="M8.5 7H14a3 3 0 0 1 3 3v4.5" /></>,
  sequence: <><rect x="3.5" y="9" width="3.5" height="6" /><rect x="8.5" y="9" width="3.5" height="6" className={F} /><rect x="13.5" y="9"
    width="3.5" height="6" /><rect x="18.5" y="9" width="2" height="6" /></>,
  // ---- effects (picker, FX page header) ----
  reverb: <><path d="M5 9v6" /><path d="M9 7.5a6 6 0 0 1 0 9" /><path d="M13 5.5a9.5 9.5 0 0 1 0 13" /><path d="M17 3.5a13 13 0 0 1 0 17" /></>,
  delay: <><path d="M5 5v14" /><path d="M10 8v8" /><path d="M15 10.5v3" /><path d="M19.5 11.5v1" /></>,
  'tape-echo': <><circle cx="7.5" cy="10" r="3.5" /><circle cx="16.5" cy="10"
    r="3.5" /><path d="M5 18.5h14" />{dot(7.5, 10)}{dot(16.5, 10)}<path d="M7.5 13.5l-2.5 5M16.5 13.5l2.5 5" /></>,
  'filter-lp': <path d="M3 7.5h9c3 0 4 2.5 5 6s1.5 3.5 4 3.5" />,
  'filter-hp': <path d="M3 17c3 0 3.5-1 4.5-3.5S10 7.5 13 7.5h8" />,
  'filter-bp': <path d="M3 18h4c3 0 3-12 5-12s2 12 5 12h4" />,
  'ring-mod': <><circle cx="9" cy="12" r="5.5" /><circle cx="15" cy="12" r="5.5" /></>,
  tremolo: <><path d="M4 11v2M7 9v6M10 6v12M13 4v16M16 7v10M19 10v4" /></>,
  'auto-pan': <><path d="M3.5 12h17" /><path d="M7.5 8l-4 4 4 4M16.5 8l4 4-4 4" />{dot(12, 12, 1.6)}</>,
  'auto-wah': <><path d="M3.5 16c4 0 4-11 8.5-11s4.5 11 8.5 11" /><path d="M7 20.5h10M9.5 18.5l-2.5 2 2.5 2M14.5 18.5l2.5 2-2.5 2" /></>,
  limiter: <><path d="M3 6h18" /><path d="M3 18c2.5 0 2.5-12 5-12h8c2.5 0 2.5 12 5 12" className={F} /></>,
  compressor: <><path d="M12 3.5v6M9 7l3 3 3-3M12 20.5v-6M9 17l3-3 3 3M4 12h16" /></>,
  'chan-eq': <><path d="M5 14v5M9.5 8v11M14 11v8M18.5 5v14" /></>,
  'param-eq': <><path d="M3 17h5c2 0 2.5-9 4-9s2 9 4 9h5" />{dot(12, 8, 1.6)}</>,
  '2band-eq': <><path d="M3 7.5h5c3 0 3 4.5 6 4.5s3 4.5 6 4.5h1" />{dot(5.5, 7.5, 1.6)}{dot(18.5, 16.5, 1.6)}</>,
  transient: <><path d="M3 18.5h4l2.5-14 3 9.5c1.5 2.5 3.5 3.5 8 3.5" /></>,
  lofi: <path d="M3 17.5h3.5v-5h3.5v-6h3.5v6h3.5v6h3.5v-4" />,
  distortion: <path d="M3 12c1-5 2-6 4-6h2.5c2 0 2.5 6 4 6s2 6 4 6h2.5c2 0 3-5 3-6" />,
  chorus: <><path d="M3 9c3-5 6-5 9 0s6 5 9 0" /><path d="M3 15c3-5 6-5 9 0s6 5 9 0" /></>,
  flanger: <path d="M4 19V5M8.5 19v-7M13 19V5M17.5 19v-7M21 19V5" />,
  phaser: <><path d="M3 12c3-8 6-8 9 0s6 8 9 0" /><path d="M3 12c3 8 6 8 9 0s6-8 9 0" /></>,
  ducker: <path d="M3 7h4.5l2 10h5l2-10H21" />,
  // ---- LFO shapes ----
  'lfo-sine': <path d="M3 12c3-9 6-9 9 0s6 9 9 0" />,
  'lfo-triangle': <path d="M3 12l4.5-7 9 14L21 12" />,
  'lfo-saw': <path d="M3 18L11 6v12l10-12" />,
  'lfo-square': <path d="M3 17V7h6v10h6V7h6" />,
  'lfo-random': <path d="M3 14h3V8h3v8h3V6h3v9h3v-5h3" />,
  // ---- track attributes ----
  'trig-oneshot': <><path d="M3 18h4V6h3v12h11" /></>,
  'trig-gate': <><path d="M3 18h4V6h9v12h5" className={F} /></>,
  loop: <><path d="M4.5 11a7.5 7.5 0 0 1 13-4.5L19.5 8.5" /><path d="M19.5 4v4.5H15" /><path d="M19.5 13a7.5 7.5 0 0 1-13 4.5L4.5 15.5" /><path d="M4.5 20v-4.5H9" /></>,
  reverse: <><path d="M11 6L3.5 12 11 18z" className={F} /><path d="M20.5 6L13 12l7.5 6z" className={F} /></>,
  slice: <><rect x="3.5" y="7.5" width="17" height="9" /><path d="M9.5 7.5v9M15 7.5v9" />{dot(9.5, 12, 0.9)}{dot(15, 12, 0.9)}</>,
  'stretch-off': <><circle cx="12" cy="12" r="8" /><path d="M6.4 17.6L17.6 6.4" /></>,
  'stretch-rsmpl': <><path d="M3.5 7.5c2.5-5 4.5-5 7 0s4.5 5 7 0" /><path d="M3.5 16.5h17M7 13.5l-3.5 3 3.5 3M17 13.5l3.5 3-3.5 3" /></>,
  'stretch-mtmp': <><path d="M8 20.5L10 4.5h4l2 16z" className={F} /><path d="M12 16.5L16.5 7" /></>,
  'stretch-grain': <>{dot(5.5, 8)}{dot(11, 5.5)}{dot(17, 8.5)}{dot(8, 13.5)}{dot(14, 12.5)}{dot(19, 14)}{dot(5.5, 18.5)}{dot(11.5, 18.5)}{dot(17, 19)}</>,
  'stretch-wave': <path d="M4 10v4M7.5 6.5v11M11 3.5v17M14.5 7.5v9M18 5.5v13M21 10v4" />,
  smpl: <path d="M3.5 12h2.5l1.5-5 3 10 3-12 2 8 1.5-3h3.5" />,
  thru: <path d="M3.5 12h17M15.5 7l5 5-5 5" />,
  midi: <><circle cx="12" cy="12" r="8.5" />{dot(7.5, 11.5)}{dot(10, 8)}{dot(14, 8)}{dot(16.5, 11.5)}{dot(12, 15.5)}</>,
};

/** Effect type id (as in sp16-fx.js) to icon name. The type is the same on the insert and the bus lists. */
const FX_ICONS = {
  Off: 'off',
  Chorus: 'chorus',
  Flanger: 'flanger',
  FxType_2BandEQ: '2band-eq',
  FxType_MultiModeFilter: 'filter-lp',
  FxType_InsertDelay: 'delay',
  Delay: 'delay',
  FxType_LoFi: 'lofi',
  FxType_Compressor: 'compressor',
  FxType_Distortion: 'distortion',
  FxType_Phaser: 'phaser',
  FxType_Ducker: 'ducker',
  Reverb: 'reverb',
  TapeEcho: 'tape-echo',
  RingMod: 'ring-mod',
  Tremolo: 'tremolo',
  AutoPan: 'auto-pan',
  AutoWah: 'auto-wah',
  Sp16Limiter: 'limiter',
  Sp16ChannelEq: 'chan-eq',
  Sp16ParamEq: 'param-eq',
  Sp16Transient: 'transient',
};
export const fxIconName = (type) => FX_ICONS[type] || 'fx';

/** Icon of a LFO shape name (SINE, TRIANGLE, SAW, SQUARE, RANDOM; any case, short forms like TRI accepted). */
export function lfoIconName(shape) {
  const s = String(shape || '').toLowerCase();
  if (s.startsWith('tri')) return 'lfo-triangle';
  if (s.startsWith('saw') || s.startsWith('ramp')) return 'lfo-saw';
  if (s.startsWith('sq')) return 'lfo-square';
  if (s.startsWith('r') || s.startsWith('s&h') || s.startsWith('sh')) return 'lfo-random';
  return 'lfo-sine';
}

/** The icon: an svg of 24 units, sized by CSS (default 1em), coloured by the text colour. */
export function EmberIcon({ name, className = '' }) {
  const body = ICONS[name];
  return (
    <svg className={`sp16-ember-ico ${className}`} viewBox="0 0 24 24" data-icon={name} aria-hidden="true" focusable="false">
      {body || null}
    </svg>
  );
}

