// SP-16 preview: the stylesheet of the VOX screen (browse and audition vocal stems). Injected by Sp16VoxScreen and by the unit sheet.
import { FONT } from './sp16-css-tokens.js';

export const VOX_CSS = `
#sp16-preview-vox-shell{position:absolute;left:6px;right:6px;top:0;height:246px;display:flex;flex-direction:column;gap:3px}
#sp16-preview-vox-controls{flex:none;height:17px;display:flex;align-items:center;gap:4px}
#sp16-preview-vox-controls .sp16-chip{height:15px;font-size:7px}
#sp16-preview-vox-search{flex:1;min-width:0;height:15px;padding:0 4px;border:1px solid #484b52;border-radius:2px;background:#0e0f11;color:#fff;font:700 8.5px/1 ${FONT};letter-spacing:.04em}
#sp16-preview-vox-search::placeholder{color:#6b6e76}
#sp16-preview-vox-count{flex:none;height:11px;font-size:7px;font-weight:700;letter-spacing:.1em;color:#8d9099;white-space:nowrap}
#sp16-preview-vox-list{position:relative;flex:1;min-height:0;overflow-y:auto;overscroll-behavior:contain;scrollbar-width:thin;scrollbar-color:#4a4d55 transparent;outline:none}
#sp16-preview-vox-list:focus-visible{box-shadow:inset 0 0 0 1px #4a4d55}
#sp16-preview-vox-list-body{position:relative}
.sp16-vox-line{position:absolute;left:0;right:0}
.sp16-vox-row{appearance:none;flex:1;min-width:0;height:100%;display:grid;grid-template-columns:minmax(0,1fr) 112px 28px 24px 62px;gap:4px;align-items:center;padding:0 5px;border:0;background:transparent;color:#e4e6ea;font:700 8.5px/1 ${FONT};text-align:left;cursor:pointer;touch-action:manipulation;white-space:nowrap}
.sp16-vox-row span{overflow:hidden;font-variant-ligatures:none}
.sp16-vox-row [data-col="dim"]{color:#8d9099;font-size:7.5px}
.sp16-vox-row [data-col="tag"]{font-size:7px;letter-spacing:.08em;color:#ffd24a}
.sp16-browser-item[data-cursor="1"] .sp16-vox-row{color:#0e0f11}
.sp16-browser-item[data-cursor="1"] .sp16-vox-row [data-col="dim"]{color:#4a4d55}
.sp16-browser-item[data-cursor="1"] .sp16-vox-row [data-col="tag"]{color:#7a5d00}
.sp16-vox-item .sp16-vox-row{padding-left:4px}
.sp16-vox-row[data-missing="1"]{color:#8d9099}
.sp16-vox-row [data-col="tag"][data-result="failed"],.sp16-vox-row [data-col="tag"][data-result="skipped"]{color:#ff6a5c}
.sp16-vox-row [data-col="tag"][data-result="saved"]{color:#42ee6b}
.sp16-browser-item[data-cursor="1"] .sp16-vox-row [data-col="tag"][data-result="saved"]{color:#0a8a2a}
.sp16-browser-item[data-cursor="1"] .sp16-vox-row [data-col="tag"][data-result="failed"],.sp16-browser-item[data-cursor="1"] .sp16-vox-row [data-col="tag"][data-result="skipped"]{color:#b3261e}
.sp16-vox-line[data-peek="playing"]:not([data-cursor="1"]),.sp16-vox-line[data-peek="loading"]:not([data-cursor="1"]){background:rgba(66,238,107,.16)}
.sp16-vox-line[data-peek="playing"][data-cursor="1"],.sp16-vox-line[data-peek="loading"][data-cursor="1"]{background:#e9eaee;box-shadow:inset 3px 0 0 #0a8a2a}
.sp16-vox-line[data-peek="playing"]:not([data-cursor="1"]) .sp16-vox-row{color:#e4e6ea}
.sp16-vox-line[data-peek="playing"]:not([data-cursor="1"]) .sp16-vox-row [data-col="dim"]{color:#b8bbc3}
.sp16-vox-line[data-peek="playing"]:not([data-cursor="1"]) .sp16-vox-row [data-col="tag"]{color:#ffd24a}
#sp16-preview-vox-bar{flex:none;height:22px;display:flex;align-items:center;gap:8px;border-top:1px solid #34373d;padding-top:3px}
#sp16-preview-vox-save-status{flex:1;min-width:0;font-size:8px;font-weight:700;letter-spacing:.06em;color:#b8bbc3;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#sp16-preview-vox-save-status[data-tone="bad"]{color:#ff6a5c}
#sp16-preview-vox-save-status[data-tone="ok"]{color:#42ee6b}
#sp16-preview-vox-save{flex:none}
#sp16-preview-vox-now{flex:1;min-width:0;font-size:8px;font-weight:700;letter-spacing:.06em;color:#b8bbc3;white-space:nowrap;overflow:hidden}
#sp16-preview-vox-state{position:absolute;left:14px;right:14px;top:60px;display:flex;flex-direction:column;align-items:flex-start;gap:8px;font-size:10px;font-weight:700;letter-spacing:.12em;color:#b8bbc3}
#sp16-preview-vox-unlock-form{display:flex;gap:6px;width:240px}
#sp16-preview-vox-key{flex:1;min-width:0;height:28px;padding:0 6px;border:1px solid #6b6e76;border-radius:2px;background:#0e0f11;color:#fff;font:inherit;font-size:14px}
#sp16-preview-vox-unlock{height:28px;padding:0 12px}
`;
