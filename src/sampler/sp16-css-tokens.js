// SP-16 preview: CSS values the stylesheets share. Values only; each *-css.js file keeps its own rules.

/** The panel print: bold uppercase grotesque. */
export const FONT = '"Helvetica Neue", Arial, sans-serif';

/** Selector prefix of every phone-layout rule. */
export const PHONE = '#sp16-preview-unit[data-layout="phone"]';

/** The console palette used across the unit. */
export const PALETTE = {
  ink: '#e9eaee', // lit key, pressed button fill
  dim: '#8d9099', // quiet text
  text: '#f1f2f4', // button and page text
  panel: '#1c1e22', // button and cell fill
  line: '#484b52', // button and cell border
  black: '#0e0f11', // text on a lit key
};

/**
 * Declarations of the EMBER button look (`.sp16-ember-sample-btn`, `.sp16-ember-fx-btn`). The scene manager button
 * (`.sp16-ember-sm-btn`) is a smaller variant and keeps its own rule.
 */
export const EMBER_BUTTON_DECLARATIONS = `appearance:none;font:inherit;color:${PALETTE.text};min-width:0;height:20px;padding:0 8px;display:flex;align-items:center;justify-content:center;gap:4px;border:1px solid ${PALETTE.line};border-radius:2px;background:${PALETTE.panel};font-size:8px;font-weight:700;letter-spacing:.06em;white-space:nowrap;cursor:pointer;touch-action:manipulation`;
