// SP-16 preview stylesheet part, the chassis: shell, stage, unit body, panel print, groups, USB link and OVER LED.
// Concatenated by sp16-preview-css.js in cascade order.
import { UNIT_W, UNIT_H } from './sp16-preview-ui.js';
import { FONT } from './sp16-css-tokens.js';

export const SHELL_PAD = 8;

export const SHELL_CSS = `#sp16-preview-shell{box-sizing:border-box;width:100%;height:100%;overflow:hidden;padding:${SHELL_PAD}px;display:flex;align-items:center;justify-content:center;color:#e9eaee;font-family:${FONT};-webkit-tap-highlight-color:transparent;user-select:none;-webkit-user-select:none}
#sp16-preview-stage{position:relative;flex:none}
#sp16-preview-unit{position:absolute;left:0;top:0;width:${UNIT_W}px;height:${UNIT_H}px;transform-origin:0 0;border-radius:8px;box-sizing:border-box;border:1px solid #08080a;overflow:visible;
 background:radial-gradient(120% 90% at 22% 6%,rgba(255,255,255,.085) 0%,rgba(255,255,255,.03) 38%,transparent 62%),radial-gradient(130% 120% at 50% 50%,transparent 52%,rgba(0,0,0,.5) 100%),repeating-linear-gradient(0deg,rgba(255,255,255,.018) 0 1px,rgba(0,0,0,.05) 1px 2px),repeating-linear-gradient(90deg,rgba(255,255,255,.024) 0 1px,rgba(0,0,0,.05) 1px 3px),linear-gradient(180deg,#232427 0%,#17181b 55%,#101113 100%);
 box-shadow:inset 0 1px 0 rgba(255,255,255,.07),inset 0 -2px 6px rgba(0,0,0,.6),inset 0 0 22px rgba(0,0,0,.35),0 18px 40px rgba(0,0,0,.55)}
#sp16-preview-unit *{box-sizing:border-box}
#sp16-preview-unit::before{content:"";position:absolute;left:0;right:0;bottom:0;height:6.4%;border-radius:0 0 8px 8px;pointer-events:none;background:linear-gradient(180deg,#08080a 0,#2a2b30 14%,#16171a 42%,#0d0d0f 70%,#070708 100%);border-top:1px solid #090a0b;box-shadow:inset 0 1px 0 rgba(255,255,255,.07),inset 0 -1px 0 rgba(255,255,255,.04)}
.sp16-abs{position:absolute}
.sp16-cap-mid{transform:translate(-50%,-50%)}
.sp16-cap{font-size:10px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:#c9cbd2;line-height:1;white-space:nowrap}
.sp16-group{position:absolute;border:1px solid rgba(190,194,202,.26);border-radius:6px}
.sp16-group-title{position:absolute;top:0;left:var(--lx);transform:translate(-50%,-50%);padding:0 5px;background:#1c1d20;font-size:9px}
.sp16-group-title[data-side="high"]{left:var(--hx)}
#sp16-preview-filter-divider{position:absolute;left:var(--dx);top:7px;bottom:14px;width:1px;background:rgba(190,194,202,.26)}
#sp16-preview-usb-link{height:1px;background:rgba(201,203,210,.4)}
#sp16-preview-wake-up-key[data-usb="on"]{color:#7fd0ff;box-shadow:inset 0 1px 0 rgba(255,255,255,.1),0 0 0 1px rgba(127,208,255,.55)}
#sp16-preview-usb-link[data-on="1"]{height:2px;background:#7fd0ff;box-shadow:0 0 6px 1px rgba(127,208,255,.75)}
#sp16-preview-over-led{border-radius:2px;background:#4a3a0e;box-shadow:inset 0 1px 1px rgba(0,0,0,.6),0 0 0 1px rgba(0,0,0,.5)}
#sp16-preview-over-led[data-on="1"]{background:#ffc83a;box-shadow:0 0 8px 2px rgba(255,200,58,.7)}
.sp16-knob[data-label="above"] .sp16-knob-label{top:auto;bottom:calc(100% + 14px)}`;
