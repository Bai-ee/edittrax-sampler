// SP-16 preview, EMBER view: layout of BROWSE and SAMPLING/EDIT. Same palette, rows and button look as the list and FX pages; one 4px grid (4 / 8 / 12 / 16).
import { FONT, EMBER_BUTTON_DECLARATIONS } from '../sp16-css-tokens.js';

export const EMBER_SAMPLE_CSS = `
.sp16-ember-sample-page{position:absolute;inset:0;display:flex;flex-direction:column;gap:4px;padding:8px;min-height:0}
.sp16-ember-sample-btn{${EMBER_BUTTON_DECLARATIONS}}
#sp16-ember-screen .sp16-ember-sample-btn[aria-pressed="true"]{background:#e9eaee;color:#0e0f11;border-color:#e9eaee}
#sp16-ember-screen .sp16-ember-sample-btn[data-primary="1"]:not(:disabled){background:var(--track,#e9eaee);color:#0b0c0e;border-color:var(--track,#e9eaee)}
.sp16-ember-sample-btn:disabled{opacity:.7;cursor:default}
.sp16-ember-sample-btn:focus-visible{outline:2px solid #fff;outline-offset:-2px}
.sp16-ember-sample-head-ico{width:12px;height:12px;color:var(--track,#e9eaee)}
#sp16-ember-browse-bar,#sp16-ember-sampling-head{flex:none;height:20px;display:flex;align-items:center;gap:8px;min-width:0}
#sp16-ember-browse-title{flex:0 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:8px;font-weight:700;letter-spacing:.08em;color:#f1f2f4}
#sp16-ember-browse-search{flex:1 1 80px;min-width:48px;height:20px;padding:0 8px;border:1px solid #484b52;border-radius:2px;background:#0e0f11;color:#fff;font:700 8px/1 ${FONT};letter-spacing:.06em;outline:none}
#sp16-ember-browse-search:focus{border-color:#e9eaee}
#sp16-ember-browse-search::placeholder{color:#6b6e76}
#sp16-ember-browse-search::-webkit-search-cancel-button{display:none}
#sp16-ember-browse-count{flex:none;min-width:24px;text-align:right;font-size:8px;font-weight:700;color:#8d9099;font-variant-numeric:tabular-nums}
#sp16-ember-browse-rows{flex:1 1 0;min-height:0}
.sp16-ember-browse-row{justify-content:flex-start}
.sp16-ember-browse-row .sp16-ember-browse-ico{width:10px;height:10px;flex:none;color:#8d9099}
.sp16-ember-browse-row[data-kind="folder"] .sp16-ember-browse-ico{color:var(--track,#e9eaee)}
.sp16-ember-browse-name{flex:1 1 0;min-width:0;overflow:hidden;text-overflow:ellipsis;font-variant-ligatures:none}
.sp16-ember-browse-row[data-playing="1"]{background:#24372a}
#sp16-ember-browse-empty{position:absolute;left:16px;right:16px;top:48px;font-size:9px;font-weight:700;letter-spacing:.1em;color:#b8bbc3}
#sp16-ember-browse-actions,#sp16-ember-sampling-tools{flex:none;display:flex;align-items:center;gap:4px;min-width:0}
#sp16-ember-browse-status{flex:1 1 0;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:7px;font-weight:700;letter-spacing:.06em;color:#b8bbc3}
#sp16-ember-browse-status[data-tone="bad"]{color:#ff6a5c}
#sp16-ember-browse-status[data-tone="ok"]{color:#42ee6b}
#sp16-ember-sampling-title{flex:none;font-size:9px;font-weight:700;letter-spacing:.06em}
#sp16-ember-sampling-name{flex:1 1 0;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:8px;font-weight:700;letter-spacing:.06em;color:#b8bbc3}
#sp16-ember-sampling-head-tools{flex:none;display:flex;align-items:center;gap:4px}
#sp16-ember-sampling-head-tools .sp16-ember-sample-btn{height:16px;padding:0 6px;font-size:7px}
#sp16-ember-sampling-len{flex:none;font-size:8px;font-weight:700;color:#8d9099;font-variant-numeric:tabular-nums}
#sp16-ember-sampling-wave-shell{position:relative;flex:1 1 0;min-height:40px;border:1px solid #34373d;border-radius:2px;overflow:hidden}
#sp16-ember-sampling-wave{position:absolute;inset:0;width:100%;height:100%;display:block;touch-action:none;cursor:crosshair}
#sp16-ember-sampling-status{position:absolute;left:8px;top:8px;font-size:8px;font-weight:700;letter-spacing:.1em;color:#b8bbc3;pointer-events:none}
#sp16-ember-sampling-slices{flex:none;height:16px;display:grid;grid-template-columns:repeat(16,minmax(0,1fr));gap:4px}
#sp16-ember-sampling-noslices{grid-column:1 / -1;align-self:center;font-size:7px;font-weight:700;letter-spacing:.08em;color:#6b6e76}
.sp16-ember-sampling-slice{appearance:none;min-width:0;padding:0;border:1px solid #484b52;border-radius:2px;background:#1c1e22;color:#d5d7dc;font:700 7px/1 ${FONT};font-variant-numeric:tabular-nums;cursor:pointer;touch-action:manipulation}
#sp16-ember-screen .sp16-ember-sampling-slice[data-sel="1"]{background:#ffd24a;border-color:#ffd24a;color:#0e0f11}
.sp16-ember-sampling-slice[data-playing="1"]{box-shadow:inset 0 -2px 0 #42ee6b}
#sp16-ember-sampling-mode,#sp16-ember-sampling-zoom{display:flex;gap:4px}
#sp16-ember-sampling-tools{flex-wrap:nowrap}
#sp16-ember-sampling-tools .sp16-ember-sample-btn{padding:0 6px;font-size:7px}
#sp16-ember-sampling-zoom{margin-left:auto}
#sp16-ember-screen[data-layout="phone"] .sp16-ember-sample-page{gap:8px;overflow-y:auto;overscroll-behavior:contain;-webkit-overflow-scrolling:touch}
#sp16-ember-screen[data-layout="phone"] .sp16-ember-sample-page>*{flex-shrink:0}
#sp16-ember-screen[data-layout="phone"] #sp16-ember-browse-rows{flex:none;height:176px}
#sp16-ember-screen[data-layout="phone"] .sp16-ember-sample-btn{min-height:44px;height:auto;font-size:11px;padding:0 8px}
#sp16-ember-screen[data-layout="phone"] #sp16-ember-browse-bar,#sp16-ember-screen[data-layout="phone"] #sp16-ember-sampling-head{height:auto;min-height:24px;flex-wrap:wrap}
#sp16-ember-screen[data-layout="phone"] #sp16-ember-browse-title{flex:1 1 100%;font-size:11px}
#sp16-ember-screen[data-layout="phone"] #sp16-ember-browse-search{height:44px;font-size:16px}
#sp16-ember-screen[data-layout="phone"] #sp16-ember-browse-count{font-size:11px}
#sp16-ember-screen[data-layout="phone"] .sp16-ember-browse-row .sp16-ember-browse-ico{width:16px;height:16px}
#sp16-ember-screen[data-layout="phone"] #sp16-ember-browse-actions{flex-wrap:wrap}
#sp16-ember-screen[data-layout="phone"] #sp16-ember-browse-status{order:-1;flex:1 1 100%;font-size:11px;min-height:12px}
#sp16-ember-screen[data-layout="phone"] #sp16-ember-browse-load{flex:1 1 0}
#sp16-ember-screen[data-layout="phone"] #sp16-ember-sampling-title{font-size:12px}
#sp16-ember-screen[data-layout="phone"] #sp16-ember-sampling-name,#sp16-ember-screen[data-layout="phone"] #sp16-ember-sampling-len{font-size:11px}
#sp16-ember-screen[data-layout="phone"] #sp16-ember-sampling-wave-shell{flex:none;height:120px}
#sp16-ember-screen[data-layout="phone"] #sp16-ember-sampling-slices{height:auto;grid-template-columns:repeat(8,minmax(0,1fr));grid-auto-rows:44px}
#sp16-ember-screen[data-layout="phone"] .sp16-ember-sampling-slice{font-size:11px}
#sp16-ember-screen[data-layout="phone"] #sp16-ember-sampling-noslices{font-size:11px}
#sp16-ember-screen[data-layout="phone"] #sp16-ember-sampling-tools{flex-wrap:wrap;gap:8px}
#sp16-ember-screen[data-layout="phone"] #sp16-ember-sampling-tools .sp16-ember-sample-btn{font-size:11px;flex:1 1 auto}
#sp16-ember-screen[data-layout="phone"] #sp16-ember-sampling-mode,#sp16-ember-screen[data-layout="phone"] #sp16-ember-sampling-zoom{flex:1 1 100%;gap:8px;margin-left:0}
#sp16-ember-screen[data-layout="phone"] #sp16-ember-sampling-mode .sp16-ember-sample-btn,#sp16-ember-screen[data-layout="phone"] #sp16-ember-sampling-zoom .sp16-ember-sample-btn{flex:1 1 0}
`;
