// SP-16 preview stylesheet part, the classic LCD glass: screen, topbar, HOME grid, parameter region.
// Concatenated by sp16-preview-css.js in cascade order.
import { FONT } from './sp16-css-tokens.js';

export const LCD_CSS = `/* screen */
#sp16-preview-lcd{position:absolute;padding:8px;border-radius:12px;background:linear-gradient(180deg,#000,#050506);border:1px solid #0b0b0d;box-shadow:inset 0 3px 9px rgba(0,0,0,.95),inset 0 0 0 1px #1c1d21,0 1px 0 rgba(255,255,255,.07),0 0 0 1px rgba(0,0,0,.6)}
#sp16-preview-lcd::after{content:"";position:absolute;inset:8px;border-radius:4px;pointer-events:none;z-index:5;background:linear-gradient(115deg,rgba(255,255,255,.075) 0%,rgba(255,255,255,.03) 34%,rgba(255,255,255,0) 35%,rgba(255,255,255,0) 62%,rgba(255,255,255,.025) 63%,rgba(255,255,255,0) 100%),linear-gradient(180deg,rgba(255,255,255,.04),rgba(255,255,255,0) 18%);box-shadow:inset 0 0 12px rgba(0,0,0,.5)}
#sp16-preview-lcd-glass{position:relative;width:calc(100% / .8633);height:309px;transform:scale(.8633);transform-origin:0 0;overflow:hidden;background:#17191c;color:#f1f2f4;font-family:${FONT};font-size:9px;line-height:1}
#sp16-preview-lcd-topbar{position:absolute;left:0;right:0;top:0;height:22px;padding:0 6px;display:flex;align-items:center;gap:8px;background:#0e0f11;border-bottom:1px solid #34373d}
#sp16-preview-lcd-home{appearance:none;padding:0;border:0;background:transparent;font:700 10px/1 ${FONT};letter-spacing:.1em;color:#fff;flex:none;cursor:pointer;touch-action:manipulation;white-space:nowrap}
#sp16-preview-lcd-topcenter{flex:1;min-width:0;text-align:center;font-size:9px;font-weight:700;letter-spacing:.08em;color:#b8bbc3;white-space:nowrap}
#sp16-preview-lcd-topcenter [data-hot="1"]{color:#ffd24a}
#sp16-preview-lcd-flags{display:flex;align-items:center;gap:4px;flex:none}
.sp16-flag{height:12px;padding:0 4px;display:flex;align-items:center;font-size:7.5px;font-weight:700;letter-spacing:.08em;color:#7d8189;border:1px solid #3e4147;border-radius:2px}
.sp16-flag[data-on="1"]{color:#0e0f11;background:#e9eaee;border-color:#e9eaee}
.sp16-flag-dot{width:8px;height:8px;border-radius:50%;background:#5a1612}
.sp16-flag-dot[data-on="1"]{background:#ff4a3a}
.sp16-flag-play{width:0;height:0;border-left:8px solid #3a3d44;border-top:5px solid transparent;border-bottom:5px solid transparent}
.sp16-flag-play[data-on="1"]{border-left-color:#42ee6b}
#sp16-preview-lcd-header{position:absolute;left:0;right:0;top:23px;height:28px;padding:3px 6px;display:flex;align-items:stretch;gap:4px}
.sp16-field{display:flex;flex-direction:column;justify-content:center;gap:2px;padding:0 5px;border:1px solid #484b52;border-radius:2px;background:#1c1e22;min-width:0;white-space:nowrap}
.sp16-field-lbl{font-size:6px;font-weight:700;letter-spacing:.08em;color:#8d9099}
.sp16-field-val{font-size:10px;font-weight:700;color:#fff;font-variant-numeric:tabular-nums}
.sp16-field-icon{width:20px;padding:0;align-items:center;appearance:none;color:#d5d7dc;font:inherit}
.sp16-field-icon svg{width:14px;height:14px;display:block}
button.sp16-field-icon{cursor:pointer;touch-action:manipulation}
#sp16-preview-lcd-main{position:absolute;left:0;right:0;top:56px;height:190px;padding:0 6px}
#sp16-preview-track-grid{position:absolute;left:6px;top:8px;width:442px;display:grid;grid-template-columns:repeat(4,106px);grid-auto-rows:41px;gap:3px 6px}
.sp16-tile{position:relative;border:1px solid #3a3d44;border-radius:2px;background:#1f2125;overflow:hidden;cursor:pointer;touch-action:manipulation}
.sp16-tile[data-sel="1"]{outline:2px solid #fff;outline-offset:-2px}
.sp16-tile[data-muted="1"]{opacity:.45}
.sp16-tile[data-active="1"]{background:#34373e}
.sp16-tile-strip{height:17px;padding:0 2px;display:flex;align-items:center;gap:2px;color:#0b0c0e;font-size:7px;font-weight:700;letter-spacing:.03em}
.sp16-tile[data-empty="1"] .sp16-tile-strip{background:#2b2d32;color:#8d9099}
.sp16-tile-no{min-width:13px;height:12px;display:flex;align-items:center;justify-content:center;border:1px solid currentColor;border-radius:2px;background:rgba(255,255,255,.35);font-size:7.5px}
.sp16-tile-tag{flex:none}
.sp16-tile-glyph{flex:1;text-align:center;font-size:6.5px}
.sp16-tile-trig{position:absolute;right:4px;bottom:2px;font-size:6.5px;font-weight:700;letter-spacing:.06em;line-height:1;color:#8d9099;white-space:nowrap}
.sp16-tile-stretch{height:12px;padding:0 3px;display:flex;align-items:center;border:1px solid currentColor;border-radius:2px;background:rgba(255,255,255,.35);font-size:6.5px}
.sp16-tile-name{padding:0 4px;margin-top:3px;font-size:8.5px;line-height:10px;font-weight:700;color:#e4e6ea;white-space:nowrap;font-variant-ligatures:none}
.sp16-tile[data-empty="1"] .sp16-tile-name{color:#5c5f67}
.sp16-tile-name[data-warn="1"],.sp16-ember-tile-name[data-warn="1"]{color:#ffd24a}
#sp16-preview-meter{position:absolute;right:8px;top:8px;width:46px;height:178px}
#sp16-preview-meter-title{position:absolute;left:0;top:0;width:46px;text-align:center;font-size:6.5px;font-weight:700;letter-spacing:.1em;color:#8d9099}
#sp16-preview-meter-body{position:absolute;left:0;top:12px;width:46px;height:160px}
.sp16-meter-tick{position:absolute;left:0;width:20px;text-align:right;font-size:6.5px;line-height:1;color:#8d9099;transform:translateY(50%)}
.sp16-meter-bar{position:absolute;top:0;bottom:0;width:8px;background:#0b0c0d;border:1px solid #34373d;overflow:hidden}
.sp16-meter-fill{position:absolute;left:0;right:0;bottom:0;height:100%;background:linear-gradient(0deg,#1fbf43 0%,#42ee6b 78%,#f5d84a 92%,#ff5a3c 100%);transform-origin:50% 100%;transform:scaleY(0)}
#sp16-preview-lcd-bottom{position:absolute;left:0;right:0;top:248px;height:50px;padding:0 6px}
#sp16-preview-track-tab{position:absolute;left:6px;top:0;height:13px;padding:0 8px;display:flex;align-items:center;font-size:8px;font-weight:700;letter-spacing:.1em;color:#0b0c0e;border-radius:2px 2px 0 0}
#sp16-preview-param-row{position:absolute;left:6px;right:6px;top:13px;height:36px;display:grid;grid-template-columns:1.1fr .8fr .9fr 1.2fr .8fr 1.2fr 1fr 1fr 1.1fr .7fr;border:1px solid #3a3d44;background:#1c1e22}
.sp16-param{padding:4px 5px;display:flex;flex-direction:column;gap:4px;border-right:1px solid #2b2d32;min-width:0;white-space:nowrap}
.sp16-param:last-child{border-right:0}
.sp16-param-lbl{font-size:6px;font-weight:700;letter-spacing:.07em;color:#8d9099}
.sp16-param-lbl[data-red="1"]{color:#ff6a5c}
.sp16-param-val{font-size:10px;font-weight:700;color:#fff;display:flex;align-items:center;gap:4px}
.sp16-param-region .sp16-param-val{font-size:9px}
.sp16-param-bar{flex:1;height:4px;background:#0b0c0d;border:1px solid #3a3d44}
.sp16-param-bar i{display:block;height:100%;background:#e9eaee}`;
