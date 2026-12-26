// Stylesheet of the SP-16 busy screen (Sp16LoadPanel). The head is a sprite strip: 24 frames of 162x200 in one row, white wireframe on
// black, played with background-position + steps(24) at 60 ms a frame; mix-blend-mode: screen drops the black. The panel is solid black
// and the head box has no background of its own, so nothing shows behind the head. Bar and font match the boot bar.
// The panel fills the LCD body: below the LCD top bar (desktop: 22 glass px at .8633 inside the 8px bezel pad; phone: the phone top bar inside 6px).
// --lh-h / --lh-w are set by Sp16LoadPanel (head height = the boot logo height).
import { BOOT_FONT_FAMILY } from './sp16-boot-css.js';
import { PHONE_LCD } from './sp16-preview-ui.js';

export const LOAD_PANEL_CSS = `
@font-face{font-family:"SP16 Barlow";src:url("/fonts/barlow-latin-500-normal.woff2") format("woff2");font-weight:500;font-style:normal;font-display:swap}
@keyframes sp16-load-turn{from{background-position:0 0}to{background-position:calc(var(--lh-w) * -24) 0}}
@keyframes sp16-load-slide{from{transform:translateX(-100%)}to{transform:translateX(250%)}}
#sp16-load-panel{--lh-w:81px;--lh-h:100px;position:absolute;left:8px;right:8px;bottom:8px;top:27px;z-index:7;box-sizing:border-box;overflow:hidden;display:flex;align-items:center;justify-content:center;background:#000;pointer-events:none;font-family:${BOOT_FONT_FAMILY};font-weight:500;color:#efe9e2}
#sp16-preview-unit[data-layout="phone"] #sp16-load-panel{left:6px;right:6px;bottom:6px;top:${6 + PHONE_LCD.topbar}px}
#sp16-preview-shell[data-boot] #sp16-load-panel,#sp16-preview-lcd:has(#sp16-boot-overlay) #sp16-load-panel{display:none}
#sp16-load-stack{flex:none;max-width:100%;display:flex;flex-direction:column;align-items:center;gap:8px;padding:0 12px;box-sizing:border-box}
#sp16-load-head{flex:none;width:var(--lh-w);height:var(--lh-h);background:none;mix-blend-mode:screen;animation:sp16-load-turn 1.44s steps(24) infinite}
#sp16-load-bar{flex:none;position:relative;width:200px;max-width:100%;height:3px;background:#3a2e27;overflow:hidden}
#sp16-load-bar-fill{width:100%;height:3px;background:#d4a94f;transform-origin:0 50%;transition:transform 140ms linear;will-change:transform}
#sp16-load-panel[data-mode="unknown"] #sp16-load-bar-fill{width:40%;animation:sp16-load-slide 1.2s ease-in-out infinite}
#sp16-load-status{flex:none;max-width:100%;display:flex;flex-direction:column;align-items:center;gap:2px;font-size:12px;line-height:1.2;letter-spacing:.06em;color:#ddd6cf;text-align:center}
#sp16-load-status span{max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
@media (prefers-reduced-motion:reduce){
 #sp16-load-head{animation:none;background-position:calc(var(--lh-w) * -12) 0}
 #sp16-load-panel[data-mode="unknown"] #sp16-load-bar-fill{animation:none;width:40%;transform:translateX(75%)}
 #sp16-load-bar-fill{transition:none}
}
`;
