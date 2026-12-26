// SP-16 preview stylesheet part, the phone layout: drawer, nav and mode rows, pads, the LCD at 1:1, touch feel, HOME tiles, pattern edit row.
// Concatenated by sp16-preview-css.js in cascade order.
import { PHONE_TRANSPORT_H, PHONE_LCD } from './sp16-preview-ui.js';
import { FONT } from './sp16-css-tokens.js';

const PHONE_TOPBAR_H = PHONE_LCD.topbar;
const PHONE_HEADER_H = PHONE_LCD.header;

export const PHONE_CSS = `/* phone layout: one screen. The unit is drawn 1:1 (no scale); the transport is a sticky bar under the scroll area. */
#sp16-preview-shell[data-layout="phone"]{display:flex;flex-direction:column;align-items:stretch;justify-content:flex-start;padding:0;overflow:hidden}
#sp16-preview-phone-scroll{flex:1 1 auto;min-height:0;overflow-x:hidden;overflow-y:auto;overscroll-behavior:contain;-webkit-overflow-scrolling:touch;scrollbar-width:none}
#sp16-preview-phone-scroll::-webkit-scrollbar{display:none}
#sp16-preview-shell[data-layout="phone"] #sp16-preview-stage{margin:0 auto}
/* SEQUENCE drawer (phone): docked at the bottom of the unit. Closed it is the peek (handle zone, LENGTH + bar keys, transport); --drawer-p (0..1) pulls it up
   over the pads, revealing the 16 step keys and the view switch. The handle writes --drawer-p 1:1 while dragging, so the transition is off then. */
#sp16-preview-phone-drawer{position:absolute;left:8px;right:8px;bottom:0;z-index:3;box-sizing:border-box;display:flex;flex-direction:column;padding:0 3px 12px;height:calc(var(--drawer-peek) + var(--drawer-p) * var(--drawer-travel));border:1px solid rgba(190,194,202,.18);border-bottom:0;border-radius:14px 14px 0 0;background:linear-gradient(180deg,#1b1c1f,#121315);box-shadow:0 -8px 18px rgba(0,0,0,.45),inset 0 1px 0 rgba(255,255,255,.06);transition:height 220ms cubic-bezier(.2,.8,.2,1)}
#sp16-preview-phone-drawer[data-dragging="1"]{transition:none}
#sp16-preview-phone-drawer-handle-zone{position:relative;flex:none;height:var(--drawer-handle-h)}
#sp16-preview-phone-drawer-handle{appearance:none;position:absolute;inset:0;padding:0;border:0;background:transparent;cursor:grab;touch-action:none;-webkit-tap-highlight-color:transparent;color:inherit;font-family:inherit}
#sp16-preview-phone-drawer-handle:focus-visible{outline:2px solid rgba(160,190,255,.85);outline-offset:-2px;border-radius:12px}
#sp16-preview-phone-drawer-grab{position:absolute;left:50%;top:6px;width:40px;height:4px;margin-left:-20px;border-radius:2px;background:#5a5d64}
#sp16-preview-phone-drawer-label{position:absolute;left:8px;top:18px;font-size:11px;letter-spacing:.06em}
#sp16-preview-phone-drawer-extras{position:absolute;right:0;top:0;height:44px;opacity:var(--drawer-p);visibility:hidden}
#sp16-preview-phone-drawer[data-open="1"] #sp16-preview-phone-drawer-extras,#sp16-preview-phone-drawer[data-dragging="1"] #sp16-preview-phone-drawer-extras{visibility:visible}
#sp16-preview-phone-drawer-extras #sp16-preview-view-switch{width:112px;height:44px;border:0;border-radius:8px;box-shadow:0 0 0 1px #484b52}
#sp16-preview-phone-drawer-extras #sp16-preview-view-switch button{font-size:9px;letter-spacing:.04em;padding:0 2px;height:44px;min-height:44px}
#sp16-preview-phone-drawer-steps{flex:none;overflow:hidden;height:calc(var(--drawer-p) * var(--drawer-travel))}
#sp16-preview-phone-drawer[data-open="0"]:not([data-dragging="1"]) #sp16-preview-phone-drawer-steps{visibility:hidden;transition:visibility 0s linear 220ms}
#sp16-preview-phone-step-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));grid-auto-rows:var(--drawer-step-key-h);gap:var(--drawer-gap);height:var(--drawer-steps-h)}
#sp16-preview-phone-step-grid .sp16-step-key{position:relative;width:100%;height:100%;min-height:44px}
#sp16-preview-phone-bar-row{flex:none;height:var(--drawer-bar-h);display:grid;grid-template-columns:84px repeat(4,minmax(0,1fr));gap:8px}
#sp16-preview-phone-bar-row #sp16-preview-length-plate{position:relative;font-size:11px;letter-spacing:.06em;border-radius:6px}
.sp16-bar-cell{position:relative;display:block;min-width:0}
#sp16-preview-phone-bar-row .sp16-bar-key{inset:0;width:100%;height:100%;min-height:44px}
#sp16-preview-phone-bar-row .sp16-bar-led{left:6px;right:6px;top:3px;height:3px;width:auto}
#sp16-preview-phone-transport-bar{flex:none;display:flex;gap:8px;margin-top:8px}
#sp16-preview-unit #sp16-preview-phone-transport-bar .sp16-key{position:relative;flex:1 1 0;min-width:0;height:${PHONE_TRANSPORT_H}px;font-size:14px;letter-spacing:.04em;border-radius:8px}
#sp16-preview-unit #sp16-preview-phone-transport-bar .sp16-key svg{width:22px;height:22px}
/* nav row (SCENE PATTERN BACK HOME) above the LCD and mode row (TRACK MUTE SLICE SCALE) under it: 4 equal 44 tall keys */
#sp16-preview-phone-key-row,#sp16-preview-phone-mode-row{position:absolute;display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px}
#sp16-preview-phone-key-row .sp16-key,#sp16-preview-phone-mode-row .sp16-key{position:relative;width:100%;height:100%;min-height:44px;border-radius:6px;font-size:12px}
#sp16-preview-unit[data-layout="phone"] #sp16-preview-lcd{padding:6px}
#sp16-preview-phone-exit-key{flex:none;height:26px;padding:0 10px;background:transparent;color:#f1f2f4;border:1px solid #6b6f78;border-radius:3px;font-family:inherit;font-weight:700;font-size:11px;line-height:1;letter-spacing:.08em;cursor:pointer}
#sp16-preview-unit[data-layout="phone"]::before{display:none}
#sp16-preview-unit[data-layout="phone"]{border:0}
#sp16-preview-unit[data-layout="phone"] .sp16-key{font-size:12px;letter-spacing:.04em;border-radius:6px}
#sp16-preview-unit[data-layout="phone"] #sp16-preview-back-key,#sp16-preview-unit[data-layout="phone"] #sp16-preview-home-key{border-radius:6px;font-size:12px}
#sp16-preview-phone-drawer-handle,#sp16-preview-phone-drawer-extras button{-webkit-touch-callout:none;-webkit-user-select:none;user-select:none}
/* pads on phone: a dark key body with a smaller coloured face (about 72% of the pad), a tight glow, 8px gaps; number and badge sit on dark plates inside the face */
#sp16-preview-unit[data-layout="phone"] .sp16-pad{background:linear-gradient(180deg,#1b1c20,#0d0e10)!important;border-radius:10px;filter:none;box-shadow:inset 0 1px 0 rgba(255,255,255,.07),0 0 0 1px rgba(0,0,0,.7),0 2px 3px rgba(0,0,0,.5);transition:transform 90ms ease-out}
#sp16-preview-unit[data-layout="phone"] .sp16-pad::before{inset:6px 12.5%;border-radius:7px;z-index:1}
#sp16-preview-unit[data-layout="phone"] .sp16-pad::after{content:"";position:absolute;inset:6px 12.5%;border-radius:7px;z-index:0;pointer-events:none;background:var(--pad-bg);box-shadow:inset 0 1px 0 rgba(255,255,255,.25),0 0 8px -2px var(--pad-glow,transparent)}
#sp16-preview-unit[data-layout="phone"] .sp16-pad[data-active="1"]{filter:none;box-shadow:inset 0 1px 0 rgba(255,255,255,.07),0 0 0 1px rgba(0,0,0,.7),0 2px 3px rgba(0,0,0,.5)}
#sp16-preview-unit[data-layout="phone"] .sp16-pad[data-active="1"]::after{filter:brightness(1.35) saturate(1.1);box-shadow:inset 0 1px 0 rgba(255,255,255,.35),0 0 12px 0 var(--pad-glow,#fff)}
#sp16-preview-unit[data-layout="phone"] .sp16-pad[data-empty="1"]::after{opacity:.55}
#sp16-preview-unit[data-layout="phone"] .sp16-pad:active{transform:scale(.97)}
#sp16-preview-unit[data-layout="phone"] .sp16-pad-row{position:absolute;left:12.5%;right:12.5%;top:6px;bottom:6px;z-index:2;display:flex;align-items:center;justify-content:space-between;gap:4px;padding:0 4px;min-width:0;pointer-events:none}
#sp16-preview-unit[data-layout="phone"] .sp16-pad-num{flex:none;min-width:22px;height:16px;padding:0 5px;display:flex;align-items:center;justify-content:center;border-radius:4px;background:rgba(8,8,10,.62);color:#fff;font:700 11px/1 ${FONT}}
#sp16-preview-unit[data-layout="phone"] .sp16-pad-tags{flex:0 1 auto;min-width:0;display:flex;align-items:center;gap:3px;overflow:hidden}
#sp16-preview-unit[data-layout="phone"] .sp16-pad-tag{flex:0 1 auto;min-width:0;height:16px;padding:0 5px;display:flex;align-items:center;border-radius:4px;background:rgba(8,8,10,.62);color:#fff;font:700 10px/1 ${FONT};white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#sp16-preview-unit[data-layout="phone"] .sp16-pad-tag[data-kind="warn"]{background:rgba(150,20,20,.9)}
#sp16-preview-unit[data-layout="phone"] .sp16-step-key,#sp16-preview-unit[data-layout="phone"] .sp16-bar-key{border-radius:8px}
#sp16-preview-unit[data-layout="phone"] .sp16-step-no,#sp16-preview-unit[data-layout="phone"] .sp16-bar-no{display:none}
#sp16-preview-unit[data-layout="phone"] .sp16-step-face{font-size:11px;border-radius:8px}
#sp16-preview-unit[data-layout="phone"] .sp16-bar-key{font-size:13px}
#sp16-preview-unit[data-layout="phone"] .sp16-bar-led{z-index:2;pointer-events:none;border-radius:2px}
#sp16-preview-unit[data-layout="phone"] #sp16-preview-unlock-input{font-size:16px}
/* LCD on phone: the glass fills the LCD at 1:1. HOME is re-flowed for the width (no zoom); list screens are reflowed to the width and step by whole rows (sp16-phone-list-css.js). */
#sp16-preview-unit[data-layout="phone"] #sp16-preview-lcd{overflow:hidden}
#sp16-preview-unit[data-layout="phone"] #sp16-preview-lcd::after{display:none}
#sp16-preview-unit[data-layout="phone"] #sp16-preview-lcd-glass{width:100%;height:100%;transform:none;display:flex;flex-direction:column;font-size:11px}
#sp16-preview-unit[data-layout="phone"] #sp16-preview-lcd-topbar{position:relative;top:auto;left:auto;right:auto;flex:none;height:${PHONE_TOPBAR_H}px;padding:0 8px}
#sp16-preview-unit[data-layout="phone"] #sp16-preview-lcd-home{font-size:12px}
#sp16-preview-unit[data-layout="phone"] #sp16-preview-lcd-topcenter{font-size:10px}
#sp16-preview-unit[data-layout="phone"] .sp16-flag:not(#sp16-preview-lcd-sync-flag),#sp16-preview-unit[data-layout="phone"] .sp16-flag-dot{display:none}
#sp16-preview-unit[data-layout="phone"] #sp16-preview-lcd-sync-flag{font-size:9px;height:16px}
#sp16-preview-unit[data-layout="phone"] .sp16-flag-play{border-left-width:10px;border-top-width:6px;border-bottom-width:6px}
#sp16-preview-unit[data-layout="phone"] #sp16-preview-lcd-header{position:relative;top:auto;left:auto;right:auto;flex:none;height:${PHONE_HEADER_H}px;padding:2px 6px;gap:4px}
#sp16-preview-unit[data-layout="phone"] #sp16-preview-file-icon,#sp16-preview-unit[data-layout="phone"] #sp16-preview-lcd-quantize-field,#sp16-preview-unit[data-layout="phone"] #sp16-preview-lcd-icon-mixer,#sp16-preview-unit[data-layout="phone"] #sp16-preview-lcd-icon-route,#sp16-preview-unit[data-layout="phone"] #sp16-preview-lcd-icon-gear{display:none}
#sp16-preview-unit[data-layout="phone"] #sp16-preview-lcd-glass[data-screen="list"] #sp16-preview-lcd-header{display:none}
#sp16-preview-unit[data-layout="phone"] .sp16-field{flex:none;width:auto!important;padding:0 5px;gap:1px}
#sp16-preview-unit[data-layout="phone"] #sp16-preview-lcd-project-button{flex:1 1 0;min-width:0}
#sp16-preview-unit[data-layout="phone"] #sp16-preview-lcd-step-field,#sp16-preview-unit[data-layout="phone"] #sp16-preview-lcd-step-field .sp16-field-val{overflow:visible;text-overflow:clip}
#sp16-preview-unit[data-layout="phone"] .sp16-field-icon{flex:none;width:30px!important;padding:0}
#sp16-preview-unit[data-layout="phone"] .sp16-field-icon svg{width:18px;height:18px}
#sp16-preview-unit[data-layout="phone"] .sp16-field-lbl{font-size:8px}
#sp16-preview-unit[data-layout="phone"] .sp16-field-val{font-size:11px;overflow:hidden;text-overflow:ellipsis}
#sp16-preview-unit[data-layout="phone"] #sp16-preview-lcd-project{font-size:11px!important}
#sp16-preview-unit[data-layout="phone"] #sp16-preview-lcd-main{position:relative;flex:1 1 0;min-height:0;top:auto;left:auto;right:auto;height:auto;padding:0}
#sp16-preview-unit[data-layout="phone"] #sp16-preview-track-grid{left:${PHONE_LCD.gridPad}px;right:${PHONE_LCD.gridPad}px;top:${PHONE_LCD.gridPad}px;bottom:${PHONE_LCD.gridPad}px;width:auto;grid-template-columns:repeat(4,minmax(0,1fr));grid-template-rows:repeat(4,minmax(0,1fr));grid-auto-rows:auto;gap:${PHONE_LCD.gridGap}px}
#sp16-preview-unit[data-layout="phone"] .sp16-tile-strip{height:13px;font-size:9px;min-width:0;overflow:hidden;white-space:nowrap}
#sp16-preview-unit[data-layout="phone"] .sp16-tile-no{height:11px;min-width:13px;font-size:9px}
#sp16-preview-unit[data-layout="phone"] .sp16-tile{background:#131518;border-color:#2a2c32;border-radius:4px}
#sp16-preview-unit[data-layout="phone"] .sp16-tile[data-active="1"]{background:#1f2227}
#sp16-preview-unit[data-layout="phone"] .sp16-tile-glyph,#sp16-preview-unit[data-layout="phone"] .sp16-tile-stretch{font-size:8px}
#sp16-preview-unit[data-layout="phone"] .sp16-tile-stretch{height:11px}
#sp16-preview-unit[data-layout="phone"] .sp16-tile-name{margin-top:2px;font-size:10px;line-height:11px;overflow:hidden;text-overflow:ellipsis}
#sp16-preview-unit[data-layout="phone"] .sp16-tile-trig,#sp16-preview-unit[data-layout="phone"] .sp16-tile-vol,#sp16-preview-unit[data-layout="phone"] #sp16-preview-meter{display:none}
#sp16-preview-unit[data-layout="phone"] #sp16-preview-lcd-bottom{position:relative;flex:none;top:auto;left:auto;right:auto;height:${PHONE_LCD.bottom}px;padding:0 6px 2px}
#sp16-preview-unit[data-layout="phone"] #sp16-preview-track-tab{position:static;display:inline-flex;align-items:center;height:18px;padding:0 6px;font-size:10px;letter-spacing:.04em;max-width:44px;overflow:hidden;white-space:nowrap}
#sp16-preview-unit[data-layout="phone"] #sp16-preview-param-row{position:relative;left:auto;right:auto;top:auto;height:36px;margin-top:2px;grid-template-columns:18.87% 13.21% 16.04% 17.92% 12.26% 21.7% 22% 24% 24% 18%;overflow-x:auto;overflow-y:hidden;scrollbar-width:none;overscroll-behavior-x:contain}
#sp16-preview-unit[data-layout="phone"] #sp16-preview-param-row::-webkit-scrollbar{display:none}
#sp16-preview-unit[data-layout="phone"] .sp16-param{padding:3px 5px;gap:2px}
#sp16-preview-unit[data-layout="phone"] .sp16-param-lbl{font-size:8px}
#sp16-preview-unit[data-layout="phone"] .sp16-param-val{font-size:11px}
#sp16-preview-unit[data-layout="phone"] #sp16-preview-soft-keys,#sp16-preview-unit[data-layout="phone"] #sp16-pattern-edit-row,#sp16-preview-unit[data-layout="phone"] #sp16-preview-bpm-edit-row{left:56px;right:6px;top:auto;bottom:40px;height:18px}
#sp16-preview-unit[data-layout="phone"] .sp16-soft{height:18px;padding:0 8px;font-size:10px;letter-spacing:.04em}
/* touch feel: no callout / selection on controls, crisp press feedback (scale .97, 90ms, no layout shift); there are no :hover styles, so nothing sticks after a tap */
#sp16-preview-unit[data-layout="phone"] button,#sp16-preview-phone-transport-bar button{-webkit-touch-callout:none;-webkit-user-select:none;user-select:none;touch-action:manipulation;-webkit-tap-highlight-color:transparent}
#sp16-preview-unit[data-layout="phone"] .sp16-key,#sp16-preview-phone-transport-bar .sp16-key,#sp16-preview-unit[data-layout="phone"] .sp16-step-key,#sp16-preview-unit[data-layout="phone"] .sp16-bar-key{transition:transform 90ms ease-out}
#sp16-preview-unit[data-layout="phone"] .sp16-key:active,#sp16-preview-phone-transport-bar .sp16-key:active,#sp16-preview-unit[data-layout="phone"] .sp16-step-key:active,#sp16-preview-unit[data-layout="phone"] .sp16-bar-key:active{transform:scale(.97)}
#sp16-preview-unit[data-layout="phone"] .sp16-step-key[data-ev="1"]{box-shadow:inset 0 1px 0 rgba(255,255,255,.3),0 0 0 1px rgba(0,0,0,.6)}
#sp16-preview-unit[data-layout="phone"] .sp16-step-key[data-sel="1"]{box-shadow:inset 0 0 0 1px rgba(255,255,255,.35),0 0 0 1px rgba(0,0,0,.6)}
/* text never collides: long values clip with an ellipsis inside their own cell */
#sp16-preview-unit[data-layout="phone"] #sp16-preview-lcd-topcenter{overflow:hidden;text-overflow:ellipsis}
#sp16-preview-unit[data-layout="phone"] #sp16-preview-lcd-project-button{overflow:hidden}
#sp16-preview-unit[data-layout="phone"] #sp16-preview-lcd-project{display:block;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#sp16-preview-unit[data-layout="phone"] .sp16-param{overflow:hidden;min-width:0}
#sp16-preview-unit[data-layout="phone"] .sp16-param-val:not(#sp16-preview-param-volume){display:block;min-width:0;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#sp16-preview-unit[data-layout="phone"] #sp16-preview-param-volume{min-width:0;max-width:100%;overflow:hidden;white-space:nowrap}
@media (prefers-reduced-motion:reduce){#sp16-preview-phone-drawer,#sp16-preview-phone-drawer-steps{transition:none!important}#sp16-preview-unit[data-layout="phone"] .sp16-pad,#sp16-preview-unit[data-layout="phone"] .sp16-key,#sp16-preview-phone-transport-bar .sp16-key,#sp16-preview-unit[data-layout="phone"] .sp16-step-key,#sp16-preview-unit[data-layout="phone"] .sp16-bar-key{transition:none}}
/* HOME text cells: nowrap, own box, ellipsis */
#sp16-preview-unit[data-layout="phone"] .sp16-field-lbl,#sp16-preview-unit[data-layout="phone"] .sp16-param-lbl,#sp16-preview-unit[data-layout="phone"] .sp16-tile-tag,#sp16-preview-unit[data-layout="phone"] .sp16-tile-glyph{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#sp16-preview-unit[data-layout="phone"] .sp16-tile-no,#sp16-preview-unit[data-layout="phone"] .sp16-tile-stretch{flex:none}
#sp16-preview-unit[data-layout="phone"] .sp16-tile-tag{flex:0 1 auto}
/* phone HOME tiles: pad number + sample name only. The type tag and LOOP glyph hide; stretch stays as a dot (on = cream ink dot, off = no dot), no text */
#sp16-preview-unit[data-layout="phone"] .sp16-tile-tag,#sp16-preview-unit[data-layout="phone"] .sp16-tile-glyph{display:none}
#sp16-preview-unit[data-layout="phone"] .sp16-tile-strip{justify-content:space-between}
#sp16-preview-unit[data-layout="phone"] .sp16-tile-stretch{width:7px;height:7px;min-width:7px;padding:0;margin-right:3px;border:0;border-radius:50%;font-size:0;color:transparent;background:transparent}
#sp16-preview-unit[data-layout="phone"] .sp16-tile-stretch[data-on="1"]{background:#0b0c0e}
#sp16-preview-unit[data-layout="phone"] .sp16-tile-glyph{flex:1 1 0}
#sp16-preview-unit[data-layout="phone"] .sp16-soft{flex:0 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#sp16-preview-unit[data-layout="phone"] #sp16-preview-bpm-edit-row .sp16-soft,#sp16-preview-unit[data-layout="phone"] #sp16-pattern-edit-row .sp16-soft{padding:0 5px}
/* phone pattern edit row: 8 keys need the full LCD width, so the track tab steps aside while editing and no key shrinks or clips */
#sp16-preview-unit[data-layout="phone"]:has(#sp16-pattern-edit-row) #sp16-preview-track-tab{visibility:hidden}
#sp16-preview-unit[data-layout="phone"] #sp16-pattern-edit-row{left:6px;justify-content:space-between;gap:4px}
#sp16-preview-unit[data-layout="phone"] #sp16-pattern-edit-row .sp16-soft{flex:0 0 auto;overflow:visible;padding:0 4px;letter-spacing:0}
#sp16-preview-unit[data-layout="phone"] #sp16-pattern-edit-row .sp16-soft[aria-label]{min-width:20px}
#sp16-preview-unit[data-layout="phone"] #sp16-prob-block-row{left:6px;justify-content:space-between;gap:4px}
#sp16-preview-unit[data-layout="phone"] #sp16-prob-block-row .sp16-soft{flex:0 0 auto;overflow:visible;padding:0 4px;letter-spacing:0}
#sp16-preview-unit[data-layout="phone"] #sp16-prob-block-row .sp16-soft[aria-label]{min-width:20px}
#sp16-preview-unit[data-layout="phone"] .sp16-ember-row{justify-content:space-between;gap:4px}
#sp16-preview-unit[data-layout="phone"] .sp16-ember-row .sp16-soft{flex:0 0 auto;overflow:visible;padding:0 4px;letter-spacing:0}
#sp16-preview-unit[data-layout="phone"] .sp16-ember-row .sp16-soft[aria-label]{min-width:20px}
#sp16-preview-unit[data-layout="phone"]:has(.sp16-ember-row) #sp16-preview-track-tab{visibility:hidden}
#sp16-preview-lcd-edited-badge{flex:none;height:14px;padding:0 4px;display:flex;align-items:center;font-size:9px;font-weight:700;letter-spacing:0;color:#ffd24a;border:1px solid #ffd24a;border-radius:2px;white-space:nowrap}
#sp16-preview-lcd-ember-tag{margin-left:4px;padding:0 3px;font-size:7.5px;font-weight:700;color:#ffd24a;border:1px solid #ffd24a;border-radius:2px}
#sp16-preview-unit[data-layout="phone"] #sp16-preview-lcd-home,#sp16-preview-unit[data-layout="phone"] #sp16-preview-lcd-sync-flag{flex:none}
#sp16-preview-unit[data-layout="phone"] .sp16-key span,#sp16-preview-unit[data-layout="phone"] .sp16-bar-key span,#sp16-preview-unit[data-layout="phone"] .sp16-step-face{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0}`;
