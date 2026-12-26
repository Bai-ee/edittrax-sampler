// SP-16 preview, CLASSIC view: layout of the TRACK pages (BROWSE / EDIT / PLAYBACK). CLASSIC palette (fields #1c1e22 on #17191c, #484b52 lines,
// white-on-dark values, the track colour as the accent). Desktop sits in the LCD's glass coordinates (it covers the parameter row and the soft
// keys, which are hidden while it is up); phone fills the LCD body with 44px taps and 11px+ text. Spacing on 4 / 8 / 12 / 16.
import { FONT, PHONE as P } from './sp16-css-tokens.js';

export const CLASSIC_SAMPLE_CSS = `
#sp16-classic-sample-panel{position:absolute;left:0;right:0;top:0;height:244px;padding:4px 6px 0;display:flex;flex-direction:column;gap:4px;min-height:0;font-family:${FONT}}
.sp16-classic-sample-btn{appearance:none;flex:none;min-width:0;height:16px;padding:0 8px;display:flex;align-items:center;justify-content:center;border:1px solid #484b52;border-radius:2px;background:#1c1e22;color:#f1f2f4;font:700 8px/1 ${FONT};letter-spacing:.06em;white-space:nowrap;cursor:pointer;touch-action:manipulation}
.sp16-classic-sample-btn[aria-pressed="true"]{background:#e9eaee;border-color:#e9eaee;color:#0e0f11}
.sp16-classic-sample-btn[data-primary="1"]:not(:disabled){background:var(--track);border-color:var(--track);color:#0b0c0e}
.sp16-classic-sample-btn:disabled{opacity:.4;cursor:default}
.sp16-classic-sample-btn:focus-visible{outline:2px solid #fff;outline-offset:-2px}
#sp16-classic-sample-head{flex:none;height:16px;display:flex;align-items:center;gap:8px;min-width:0}
#sp16-classic-sample-track-tab{flex:none;height:16px;padding:0 8px;display:flex;align-items:center;border-radius:2px;background:var(--track);color:#0b0c0e;font-size:8px;font-weight:700;letter-spacing:.1em}
#sp16-classic-sample-page-tabs{flex:none;display:flex;gap:4px}
#sp16-classic-sample-name{flex:1 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:8px;font-weight:700;letter-spacing:.06em;color:#f1f2f4}
#sp16-classic-sample-len{flex:none;font-size:8px;font-weight:700;color:#b8bbc3;font-variant-numeric:tabular-nums}
#sp16-classic-sample-done{margin-left:auto}
.sp16-classic-sample-tools{flex:none;display:flex;align-items:center;gap:4px;min-width:0}
.sp16-classic-sample-tools[data-grid="1"]{display:grid;grid-template-columns:repeat(12,minmax(0,1fr))}
.sp16-classic-sample-tools[data-grid="1"] .sp16-classic-sample-btn{padding:0 4px}
/* BROWSE */
#sp16-classic-sample-browse-bar{flex:none;height:16px;display:flex;align-items:center;gap:8px;min-width:0}
#sp16-classic-sample-browse-title{flex:0 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:8px;font-weight:700;letter-spacing:.08em;color:#b8bbc3}
#sp16-classic-sample-browse-search{flex:1 1 80px;min-width:48px;height:16px;padding:0 8px;border:1px solid #484b52;border-radius:2px;background:#0e0f11;color:#fff;font:700 8px/1 ${FONT};letter-spacing:.06em;outline:none}
#sp16-classic-sample-browse-search:focus{border-color:#e9eaee}
#sp16-classic-sample-browse-search::placeholder{color:#8d9099}
#sp16-classic-sample-browse-rows{flex:1 1 0;min-height:0;overflow-y:auto;overscroll-behavior:contain;display:flex;flex-direction:column;scrollbar-width:thin;scrollbar-color:#4a4d55 transparent}
.sp16-classic-sample-row{appearance:none;flex:none;display:grid;grid-template-columns:24px minmax(0,1fr) 44px;gap:8px;align-items:center;height:16px;padding:0 4px;border:0;border-bottom:1px solid #26282d;background:transparent;color:#e4e6ea;font:700 8.5px/1 ${FONT};text-align:left;cursor:pointer;touch-action:manipulation;white-space:nowrap}
.sp16-classic-sample-row[data-focus="1"]{background:#e9eaee;color:#0e0f11}
.sp16-classic-sample-row[data-playing="1"] .sp16-classic-sample-row-kind{color:#42ee6b}
.sp16-classic-sample-row[data-focus="1"][data-playing="1"] .sp16-classic-sample-row-kind{color:#0a6b25}
.sp16-classic-sample-row-kind{font-size:7px;letter-spacing:.08em;color:#b8bbc3}
.sp16-classic-sample-row[data-focus="1"] .sp16-classic-sample-row-kind{color:#34373d}
.sp16-classic-sample-row-name{overflow:hidden;text-overflow:ellipsis}
.sp16-classic-sample-row-val{text-align:right;font-variant-numeric:tabular-nums}
#sp16-classic-sample-browse-empty{padding:8px 4px;font-size:8px;font-weight:700;letter-spacing:.08em;color:#b8bbc3}
#sp16-classic-sample-browse-actions{height:20px;padding-bottom:4px}
#sp16-classic-sample-browse-status{flex:1 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:8px;font-weight:700;letter-spacing:.06em;color:#b8bbc3;text-align:center}
#sp16-classic-sample-browse-status[data-tone="bad"]{color:#ff8a7e}
#sp16-classic-sample-browse-status[data-tone="ok"]{color:#42ee6b}
/* EDIT */
#sp16-classic-sample-wave-shell{position:relative;flex:1 1 0;min-height:0;border:1px solid #3a3d44;border-radius:2px;overflow:hidden;background:#0e0f11}
#sp16-classic-sample-wave{position:absolute;inset:0;width:100%;height:100%;display:block;touch-action:none;cursor:crosshair}
#sp16-classic-sample-wave-status{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;font-size:9px;font-weight:700;letter-spacing:.1em;color:#b8bbc3;pointer-events:none}
#sp16-classic-sample-slices{flex:none;height:16px;display:grid;grid-template-columns:repeat(16,minmax(0,1fr));gap:4px}
.sp16-classic-sample-slice{appearance:none;min-width:0;height:16px;padding:0;border:1px solid #484b52;border-radius:2px;background:#1c1e22;color:#f1f2f4;font:700 8px/1 ${FONT};cursor:pointer;touch-action:manipulation}
.sp16-classic-sample-slice[data-sel="1"]{background:var(--track);border-color:var(--track);color:#0b0c0e}
.sp16-classic-sample-slice[data-playing="1"]{outline:2px solid #42ee6b;outline-offset:-2px}
#sp16-classic-sample-noslices{grid-column:1 / -1;align-self:center;font-size:8px;font-weight:700;letter-spacing:.08em;color:#b8bbc3}
#sp16-classic-sample-edit-tools{padding-bottom:4px}
/* PLAYBACK */
#sp16-classic-sample-play-grid{flex:1 1 0;min-height:0;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));grid-auto-rows:minmax(0,1fr);gap:4px 8px}
.sp16-classic-sample-param{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,auto) 28px 28px;align-items:center;gap:4px;padding:0 4px 0 8px;border:1px solid #3a3d44;border-radius:2px;background:#1c1e22;min-width:0}
.sp16-classic-sample-param-lbl{font-size:7px;font-weight:700;letter-spacing:.08em;color:#b8bbc3;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.sp16-classic-sample-param-val{font-size:10px;font-weight:700;color:#fff;white-space:nowrap;text-align:right;font-variant-numeric:tabular-nums}
.sp16-classic-sample-param .sp16-classic-sample-btn[aria-pressed]{grid-column:2 / span 3;justify-self:end;min-width:60px}
#sp16-classic-sample-play-tools{height:20px;padding-bottom:4px}
/* phone: the LCD body, 44px taps, 11px+ text */
${P} #sp16-classic-sample-panel{inset:0;height:auto;padding:4px 6px;gap:4px}
${P} .sp16-classic-sample-btn{height:44px;padding:0 8px;font-size:11px;letter-spacing:.02em}
${P} #sp16-classic-sample-head{height:44px;gap:4px}
${P} #sp16-classic-sample-track-tab{height:44px;padding:0 6px;font-size:11px;letter-spacing:.04em}
${P} #sp16-classic-sample-page-tabs{flex:1 1 auto;min-width:0;display:grid;grid-template-columns:repeat(3,minmax(0,1fr))}
${P} #sp16-classic-sample-page-tabs .sp16-classic-sample-btn{padding:0 4px}
${P} #sp16-classic-sample-done{margin-left:0}
${P} .sp16-classic-sample-tools[data-grid="1"]{grid-template-columns:repeat(6,minmax(0,1fr))}
${P} #sp16-classic-sample-browse-bar{height:44px}
${P} #sp16-classic-sample-browse-title{display:none}
${P} #sp16-classic-sample-browse-search{height:44px;font-size:16px}
${P} .sp16-classic-sample-row{height:44px;font-size:12px;grid-template-columns:32px minmax(0,1fr) 52px}
${P} .sp16-classic-sample-row-kind{font-size:11px}
${P} #sp16-classic-sample-browse-empty,${P} #sp16-classic-sample-browse-status,${P} #sp16-classic-sample-noslices{font-size:11px}
${P} #sp16-classic-sample-browse-actions,${P} #sp16-classic-sample-play-tools,${P} #sp16-classic-sample-edit-tools{height:auto;padding-bottom:0}
${P} #sp16-classic-sample-wave-shell{min-height:64px}
${P} #sp16-classic-sample-wave-status{font-size:11px}
${P} #sp16-classic-sample-play-grid{flex:1 1 0;min-height:0;overflow-y:auto;overscroll-behavior:contain;align-content:start;grid-template-columns:minmax(0,1fr);grid-auto-rows:44px}
${P} .sp16-classic-sample-param{grid-template-columns:minmax(0,1fr) minmax(0,auto) 44px 44px;padding:0 0 0 8px}
${P} .sp16-classic-sample-param .sp16-classic-sample-btn{height:42px}
${P} .sp16-classic-sample-param .sp16-classic-sample-btn[aria-pressed]{min-width:92px}
${P} .sp16-classic-sample-param-lbl{font-size:11px}
${P} .sp16-classic-sample-param-val{font-size:12px}
${P} #sp16-classic-sample-play-tools .sp16-classic-sample-btn{flex:1 1 0}
`;
