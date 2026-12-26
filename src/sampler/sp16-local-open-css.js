// SP-16 preview stylesheet part, OPEN FILE / OPEN FOLDER (Sp16LocalOpen.jsx): the LOAD panel when there is no library, the chips in the
// PROJECT list (the file inputs sit hidden inside their labels).
import { PHONE as P } from './sp16-css-tokens.js';

export const LOCAL_OPEN_CSS = `
#sp16-preview-local-open-panel{position:absolute;left:50%;top:40px;width:240px;margin-left:-120px;display:flex;flex-direction:column;gap:8px}
#sp16-preview-local-open-actions{display:flex;gap:8px}
#sp16-preview-local-open-actions .sp16-lcd-btn{flex:1 1 0;min-width:0;height:28px;font-size:10px}
#sp16-preview-local-open-note{font-size:10px;font-weight:700;letter-spacing:.1em;line-height:1.3;color:#b8bbc3;text-align:center}
#sp16-preview-local-open-note[data-warn="1"]{color:#ffd24a}
label.sp16-lcd-btn,label.sp16-chip{position:relative;display:inline-flex;align-items:center;justify-content:center;box-sizing:border-box;white-space:nowrap}
label.sp16-lcd-btn:focus-within,label.sp16-chip:focus-within{outline:2px solid #42ee6b;outline-offset:1px}
${P} #sp16-preview-local-open-panel{left:12px;right:12px;top:16px;width:auto;margin-left:0;gap:12px}
${P} #sp16-preview-local-open-actions .sp16-lcd-btn{height:44px;font-size:12px}
${P} #sp16-preview-local-open-note{font-size:12px}
`;
