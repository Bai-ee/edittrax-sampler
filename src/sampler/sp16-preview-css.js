// SP-16 preview: the stylesheet of the unit chrome and of the classic LCD (one string, injected by Sp16Preview as #sp16-preview-styles).
// The EMBER view has its own sheet (ember-ui/ember-css.js). The parts are concatenated in cascade order; the order is load-bearing.
import { SHELL_CSS } from './sp16-shell-css.js';
import { PHONE_CSS } from './sp16-phone-css.js';
import { CONTROLS_CSS } from './sp16-controls-css.js';
import { LCD_CSS } from './sp16-lcd-css.js';
import { LCD_SCREENS_CSS } from './sp16-lcd-screens-css.js';
import { FONT } from './sp16-css-tokens.js';

export { SHELL_PAD } from './sp16-shell-css.js';
export { FONT };

export const CSS = `
${SHELL_CSS}
${PHONE_CSS}
${CONTROLS_CSS}
${LCD_CSS}
${LCD_SCREENS_CSS}
`;
