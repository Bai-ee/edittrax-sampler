// SP-16 preview, EMBER view: styles of the sound pages (FX, MIXER, OUTPUT SETTING). Same console palette and 4 / 8 / 12 / 16 / 20 spacing as ember-css.js.
// On the phone every tappable control is at least 44px tall.
import { EMBER_BUTTON_DECLARATIONS } from '../sp16-css-tokens.js';

export const EMBER_SOUND_CSS = `
.sp16-ember-fx-btn{${EMBER_BUTTON_DECLARATIONS}}
.sp16-ember-fx-btn[aria-pressed="true"],.sp16-ember-fx-btn[aria-selected="true"]{background:#e9eaee;color:#0e0f11;border-color:#e9eaee}
#sp16-ember-screen .sp16-ember-fx-btn[aria-pressed="true"],#sp16-ember-screen .sp16-ember-fx-btn[aria-selected="true"]{color:#0e0f11}
.sp16-ember-fx-btn:disabled,.sp16-ember-fx-btn[data-live="0"]{opacity:.7;cursor:default}
.sp16-ember-fx-btn:focus-visible{outline:2px solid #fff;outline-offset:-2px}
.sp16-ember-side-ico{width:16px;height:16px;flex:none}
.sp16-ember-fx-pick{height:auto;min-height:28px;padding:4px 8px;gap:8px;justify-content:flex-start}
.sp16-ember-fx-pick-ico{width:16px;height:16px}
.sp16-ember-fx-pick-name{min-width:0;flex:1 1 0;text-align:left;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.sp16-ember-fx-name-ico{flex:none;width:16px;height:16px}
#sp16-ember-fx-bypass svg{width:12px;height:12px}
.sp16-ember-ring-pointer{stroke:#ffd24a;stroke-width:2;stroke-linecap:square}
.sp16-ember-fx-ring-val[data-empty="1"]{color:#8d9099}
.sp16-ember-fx-ring[data-live="0"] .sp16-ember-fx-ring-lbl{color:#8d9099}
.sp16-ember-fx-page{position:absolute;inset:0;display:flex;flex-direction:column;gap:8px;padding:8px;min-height:0}
#sp16-ember-busfx-mode-row{flex:none;display:flex;align-items:center;gap:8px;min-width:0}
#sp16-ember-busfx-type{flex:1 1 0;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:8px;font-weight:700;letter-spacing:.06em;color:#b8bbc3}
#sp16-ember-busfx-project-row{flex:none;display:flex;flex-wrap:wrap;align-items:center;gap:8px;min-width:0}
.sp16-ember-busfx-stepper{display:flex;align-items:center;gap:4px;min-width:0}
.sp16-ember-busfx-stepper .sp16-ember-fx-btn{min-width:20px;padding:0 4px}
.sp16-ember-busfx-stepper-value{min-width:64px;text-align:center;font-size:8px;font-weight:700;letter-spacing:.06em;color:#f1f2f4;white-space:nowrap}
#sp16-ember-fx-head-row{flex:none;display:flex;gap:8px;min-width:0}
#sp16-ember-fx-name-plate{flex:1 1 0;height:28px;justify-content:flex-start;padding:0 12px;gap:12px;overflow:hidden}
#sp16-ember-fx-name-slot{flex:none;color:#8d9099}
#sp16-ember-fx-name-type{flex:1 1 0;min-width:0;overflow:hidden;text-overflow:ellipsis;text-align:left;font-size:11px}
#sp16-ember-fx-name-type[data-off="1"]{color:#8d9099}
#sp16-ember-fx-name-hint{flex:none;font-size:6px;color:#ffd24a}
#sp16-ember-fx-bypass{flex:none;height:28px;width:72px}
#sp16-ember-fx-rings{flex:1 1 0;min-height:0;display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:8px;align-items:center}
.sp16-ember-fx-ring{min-width:0;display:flex;flex-direction:column;align-items:center;gap:4px}
.sp16-ember-fx-ring[data-live="0"]{opacity:.7}
.sp16-ember-fx-ring svg{width:28px;height:28px;display:block}
.sp16-ember-ring-track{fill:none;stroke:#34373d;stroke-width:3}
.sp16-ember-ring-fill{fill:none;stroke:#e9eaee;stroke-width:3;stroke-linecap:butt}
.sp16-ember-fx-ring-lbl{max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:6px;font-weight:700;letter-spacing:.06em;color:#8d9099}
.sp16-ember-fx-ring-val{max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:8px;font-weight:700;font-variant-numeric:tabular-nums}
#sp16-ember-fx-options{flex:none;display:flex;flex-wrap:wrap;align-items:center;gap:8px;min-height:20px}
#sp16-ember-fx-more,#sp16-ember-fx-notes{font-size:7px;font-weight:700;letter-spacing:.06em;color:#8d9099;line-height:12px;white-space:normal}
#sp16-ember-fx-notes{flex:none;min-height:12px;color:#ffd24a}
#sp16-ember-fx-picker-content{gap:8px}
#sp16-ember-fx-picker-tabs{display:flex;gap:8px}
#sp16-ember-fx-picker-tabs .sp16-ember-fx-btn{flex:1 1 0}
#sp16-ember-fx-picker-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}
#sp16-ember-fx-picker-note{font-size:7px;line-height:12px;color:#ffd24a;white-space:normal}
#sp16-ember-mixer{position:absolute;inset:0;display:flex;gap:8px;padding:8px;min-height:0}
#sp16-ember-mixer-side{flex:none;width:96px;display:flex;flex-direction:column;gap:8px}
#sp16-ember-mixer-side .sp16-ember-fx-btn{height:auto;min-height:28px;padding:4px 8px;white-space:normal;text-align:center;line-height:10px;flex-direction:column;gap:4px;overflow-wrap:anywhere}
#sp16-ember-mixer-fx-mode,#sp16-ember-mixer-fx-type{font-size:7px;color:#ffd24a}
#sp16-ember-mixer-fx-setting[aria-pressed="true"] span{color:inherit}
#sp16-ember-mixer-pager{display:flex;gap:8px}
#sp16-ember-mixer-columns{flex:1 1 0;min-width:0;display:grid;grid-template-columns:repeat(16,minmax(0,1fr));gap:4px}
.sp16-ember-mixer-col{min-width:0;min-height:0;display:flex;flex-direction:column;gap:4px;padding:4px 0;border:1px solid #2b2d32;border-radius:2px;background:#1c1e22}
.sp16-ember-mixer-col[data-sel="1"]{border-color:#fff;background:#24262b}
.sp16-ember-mixer-col[data-used="0"]{opacity:.7}
.sp16-ember-mixer-send{flex:1 1 0;min-height:0;display:flex;flex-direction:column;align-items:center;gap:4px;cursor:ns-resize;touch-action:none}
.sp16-ember-mixer-send[data-live="0"]{opacity:.7;cursor:default}
.sp16-ember-mixer-send-lbl{font-size:6px;font-weight:700;color:#8d9099}
.sp16-ember-mixer-send-bar{flex:1 1 0;min-height:4px;width:4px;display:flex;align-items:flex-end;background:#0b0c0d;border:1px solid #3a3d44}
.sp16-ember-mixer-send-bar i{display:block;width:100%;background:#ffd24a}
.sp16-ember-mixer-send-val{max-width:100%;overflow:hidden;font-size:6px;font-weight:700;font-variant-numeric:tabular-nums}
.sp16-ember-mixer-pan{flex:none;max-width:100%;overflow:hidden;text-align:center;font-size:5px;font-weight:700;color:#8d9099;white-space:nowrap}
.sp16-ember-mixer-meter{appearance:none;flex:1 1 0;min-height:0;position:relative;display:flex;align-items:flex-end;justify-content:center;margin:0 4px;padding:0;border:1px solid #3a3d44;border-radius:2px;background:#0b0c0d;cursor:pointer;touch-action:manipulation;overflow:hidden}
.sp16-ember-mixer-meter i{display:block;width:100%;background:#42ee6b;opacity:.8}
.sp16-ember-mixer-no{position:absolute;left:0;right:0;bottom:0;text-align:center;font-size:7px;font-weight:700;color:#fff;background:rgba(0,0,0,.55);line-height:12px}
#sp16-ember-output{position:absolute;inset:0;display:flex;flex-direction:column;gap:8px;padding:8px;min-height:0}
#sp16-ember-output-bar{flex:none;display:flex;align-items:center;gap:8px;min-width:0}
#sp16-ember-output-mode,#sp16-ember-output-value{font-size:8px;font-weight:700;letter-spacing:.06em;color:#b8bbc3;white-space:nowrap}
#sp16-ember-output-value{flex:1 1 0;min-width:0;overflow:hidden;text-overflow:ellipsis;text-align:center;color:#ffd24a}
#sp16-ember-output-list{flex:1 1 0;min-height:0;display:grid;grid-template-columns:repeat(4,minmax(0,1fr));grid-auto-rows:minmax(20px,1fr);gap:4px 8px;overflow:auto}
#sp16-ember-output-list .sp16-ember-fx-btn{height:auto;justify-content:space-between}
#sp16-ember-screen[data-layout="phone"] .sp16-ember-fx-btn{min-height:44px;font-size:11px;height:auto;white-space:normal;line-height:12px}
#sp16-ember-screen[data-layout="phone"] .sp16-ember-fx-page{gap:8px;overflow:auto}
#sp16-ember-screen[data-layout="phone"] #sp16-ember-fx-name-plate{flex-wrap:wrap;gap:4px 8px;padding:4px 12px}
#sp16-ember-screen[data-layout="phone"] #sp16-ember-fx-name-type{font-size:12px;flex:1 1 auto;min-width:max-content}
#sp16-ember-screen[data-layout="phone"] #sp16-ember-fx-name-hint{font-size:8px}
#sp16-ember-screen[data-layout="phone"] #sp16-ember-fx-bypass{width:88px}
#sp16-ember-screen[data-layout="phone"] #sp16-ember-fx-rings{grid-template-columns:repeat(3,minmax(0,1fr));flex:none;row-gap:12px}
#sp16-ember-screen[data-layout="phone"] .sp16-ember-fx-pick{min-height:44px}
#sp16-ember-screen[data-layout="phone"] .sp16-ember-fx-pick-ico{width:24px;height:24px}
#sp16-ember-screen[data-layout="phone"] .sp16-ember-fx-name-ico{width:24px;height:24px}
#sp16-ember-screen[data-layout="phone"] .sp16-ember-fx-ring svg{width:32px;height:32px}
#sp16-ember-screen[data-layout="phone"] .sp16-ember-fx-ring-lbl{font-size:8px}
#sp16-ember-screen[data-layout="phone"] .sp16-ember-fx-ring-val{font-size:11px}
#sp16-ember-screen[data-layout="phone"] #sp16-ember-fx-more,#sp16-ember-screen[data-layout="phone"] #sp16-ember-fx-notes,#sp16-ember-screen[data-layout="phone"] #sp16-ember-fx-picker-note{font-size:9px;line-height:12px}
#sp16-ember-screen[data-layout="phone"] #sp16-ember-busfx-type{font-size:9px;white-space:normal}
#sp16-ember-screen[data-layout="phone"] #sp16-ember-busfx-mode-row{flex-wrap:wrap}
#sp16-ember-screen[data-layout="phone"] .sp16-ember-busfx-stepper .sp16-ember-fx-btn{min-width:44px}
#sp16-ember-screen[data-layout="phone"] .sp16-ember-busfx-stepper-value{font-size:11px;min-width:80px}
#sp16-ember-screen[data-layout="phone"] #sp16-ember-fx-picker-grid{grid-template-columns:repeat(2,minmax(0,1fr))}
#sp16-ember-screen[data-layout="phone"] #sp16-ember-mixer{flex-direction:column;overflow:auto;padding:8px 0}
#sp16-ember-screen[data-layout="phone"] #sp16-ember-mixer-side{padding:0 8px}
#sp16-ember-screen[data-layout="phone"] #sp16-ember-mixer-side{width:auto;flex-direction:row;flex-wrap:wrap}
#sp16-ember-screen[data-layout="phone"] #sp16-ember-mixer-side>.sp16-ember-fx-btn{flex:1 1 30%}
#sp16-ember-screen[data-layout="phone"] #sp16-ember-mixer-pager{flex:1 1 100%}
#sp16-ember-screen[data-layout="phone"] #sp16-ember-mixer-pager .sp16-ember-fx-btn{flex:1 1 0}
#sp16-ember-screen[data-layout="phone"] #sp16-ember-mixer-columns{grid-template-columns:repeat(8,minmax(0,1fr));gap:0;flex:1 1 auto;min-height:176px}
@media (max-width:389px){#sp16-ember-screen[data-layout="phone"] #sp16-ember-mixer-columns{grid-template-columns:repeat(4,minmax(0,1fr));grid-auto-rows:minmax(176px,1fr);min-height:352px}}
#sp16-ember-screen[data-layout="phone"] .sp16-ember-mixer-col{min-width:0;border:0;border-radius:0;padding:4px 0;box-shadow:inset -1px 0 #2b2d32}
#sp16-ember-screen[data-layout="phone"] .sp16-ember-mixer-col[data-sel="1"]{box-shadow:inset 0 0 0 2px #fff}
#sp16-ember-screen[data-layout="phone"] .sp16-ember-mixer-send{min-height:44px}
#sp16-ember-screen[data-layout="phone"] .sp16-ember-mixer-meter{min-height:44px;margin:0;border-left:0;border-right:0;border-radius:0}
#sp16-ember-screen[data-layout="phone"] .sp16-ember-mixer-send-lbl,#sp16-ember-screen[data-layout="phone"] .sp16-ember-mixer-send-val{font-size:9px}
#sp16-ember-screen[data-layout="phone"] .sp16-ember-mixer-pan{font-size:8px}
#sp16-ember-screen[data-layout="phone"] .sp16-ember-mixer-no{font-size:10px;line-height:16px}
#sp16-ember-screen[data-layout="phone"] #sp16-ember-output{overflow:auto}
#sp16-ember-screen[data-layout="phone"] #sp16-ember-output-bar{flex-wrap:wrap}
#sp16-ember-screen[data-layout="phone"] #sp16-ember-output-mode,#sp16-ember-screen[data-layout="phone"] #sp16-ember-output-value{font-size:10px}
#sp16-ember-screen[data-layout="phone"] #sp16-ember-output-list{grid-template-columns:repeat(2,minmax(0,1fr));grid-auto-rows:minmax(44px,auto);flex:none;overflow:visible}
`;
