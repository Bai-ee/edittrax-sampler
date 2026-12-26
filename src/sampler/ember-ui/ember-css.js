// SP-16 preview, EMBER view: styles of the screen. Our own look: the console glass palette of the classic view, one 4px spacing grid (4 / 8 / 12 / 16 / 20).
// Desktop is drawn on the 512 x 309 glass; phone reflows the same regions at 1:1 (data-layout="phone").
import { FONT } from '../sp16-css-tokens.js';
export const EMBER_CSS = `
#sp16-ember-screen{position:absolute;inset:0;display:flex;flex-direction:column;background:#17191c;color:#f1f2f4;font-family:${FONT};font-size:9px;line-height:1}
:where(#sp16-ember-screen) button{appearance:none;font:inherit;color:inherit;touch-action:manipulation}
#sp16-ember-topline{flex:none;height:20px;padding:0 8px;display:flex;align-items:center;gap:8px;background:#0e0f11;border-bottom:1px solid #34373d}
#sp16-ember-path{flex:none;max-width:48%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:8px;font-weight:700;letter-spacing:.08em;color:#fff}
#sp16-ember-topcenter{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;text-align:center;font-size:8px;font-weight:700;letter-spacing:.08em;color:#b8bbc3;white-space:nowrap}
#sp16-ember-topcenter [data-hot="1"]{color:#ffd24a}
#sp16-ember-topflags{flex:none;display:flex;align-items:center;gap:4px}
.sp16-ember-flag{height:12px;padding:0 4px;display:flex;align-items:center;font-size:7px;font-weight:700;letter-spacing:.08em;color:#7d8189;border:1px solid #3e4147;border-radius:2px;white-space:nowrap}
.sp16-ember-flag[data-on="1"]{color:#0e0f11;background:#e9eaee;border-color:#e9eaee}
.sp16-ember-flag[data-tone="rec"][data-on="1"]{color:#fff;background:#d8392b;border-color:#d8392b}
.sp16-ember-flag[data-tone="play"][data-on="1"]{color:#0e0f11;background:#42ee6b;border-color:#42ee6b}
#sp16-ember-key-readout{font-size:7px;font-weight:700;letter-spacing:.08em;color:#8d9099;white-space:nowrap}
#sp16-ember-header{flex:none;padding:4px 8px;display:flex;align-items:stretch;gap:4px;height:36px}
#sp16-ember-header-row-info,#sp16-ember-header-row-pages{display:flex;align-items:stretch;gap:4px;min-width:0}
#sp16-ember-header-row-info{flex:1 1 auto}
#sp16-ember-header-row-pages{flex:0 0 auto;width:248px}
.sp16-ember-box{display:flex;flex-direction:column;justify-content:center;gap:4px;padding:0 4px;border:1px solid #484b52;border-radius:2px;background:#1c1e22;min-width:0;white-space:nowrap;overflow:hidden}
.sp16-ember-box[data-live="0"]{opacity:.7}
.sp16-ember-box-lbl{font-size:6px;font-weight:700;letter-spacing:.08em;color:#8d9099}
.sp16-ember-box-val{font-size:9px;font-weight:700;color:#fff;font-variant-numeric:tabular-nums;overflow:hidden;text-overflow:ellipsis}
.sp16-ember-box-pair{display:flex;gap:8px}
.sp16-ember-box-pair>span{display:flex;flex-direction:column;gap:4px;min-width:0}
#sp16-ember-header-project{flex:none;width:28px;padding:0;align-items:center}
#sp16-ember-header-bpm{flex:none;width:72px}
#sp16-ember-header-scene-pattern{flex:none;width:80px}
#sp16-ember-header-position{flex:1 1 0;min-width:72px;border-color:transparent;background:transparent}
.sp16-ember-btn{cursor:pointer}
.sp16-ember-btn:focus-visible,.sp16-ember-row:focus-visible,.sp16-ember-tile:focus-visible{outline:2px solid #fff;outline-offset:-2px}
.sp16-ember-btn[aria-pressed="true"]{background:#e9eaee;border-color:#e9eaee}
.sp16-ember-btn[aria-pressed="true"] .sp16-ember-box-val,.sp16-ember-btn[aria-pressed="true"] .sp16-ember-box-lbl{color:#0e0f11}
.sp16-ember-page-btn{flex:1 1 0;min-width:0;align-items:center;justify-content:center;gap:4px;padding:0 4px}
#sp16-ember-screen .sp16-ember-side-btn[aria-pressed="true"],#sp16-ember-screen .sp16-ember-page-btn[aria-pressed="true"]{color:#0e0f11}
.sp16-ember-page-btn svg{width:14px;height:14px;flex:none;display:block}
#sp16-ember-header-project svg,#sp16-ember-header-back svg{width:16px;height:16px}
.sp16-ember-page-btn span{font-size:6px;font-weight:700;letter-spacing:.04em;white-space:nowrap}
.sp16-ember-page-btn[data-live="0"]{opacity:.7;cursor:default}
.sp16-ember-btn svg{color:#d5d7dc}
#sp16-ember-body{position:relative;flex:1 1 0;min-height:0;overflow:hidden;border-top:1px solid #2b2d32}
#sp16-ember-body #sp16-preview-lcd-main{position:relative;top:auto;left:auto;right:auto;height:auto;width:100%;flex:1 1 0;min-height:0;height:100%}
#sp16-ember-dock-tab{flex:none;height:12px;padding:0 8px;display:flex;align-items:flex-end}
#sp16-ember-dock-tab span{height:12px;padding:0 8px;display:flex;align-items:center;font-size:7px;font-weight:700;letter-spacing:.1em;color:#0b0c0e;border-radius:2px 2px 0 0;background:#8d9099}
#sp16-ember-dock{flex:none;height:44px;margin:0 8px 8px;display:grid;grid-template-columns:repeat(6,minmax(0,1fr));border:1px solid #3a3d44;background:#1c1e22}
.sp16-ember-dock-cell{padding:4px 4px 4px 8px;display:flex;align-items:center;gap:4px;border-right:1px solid #2b2d32;min-width:0;white-space:nowrap;touch-action:none}
.sp16-ember-dock-cell:last-child{border-right:0}
.sp16-ember-dock-cell[data-live="1"]{cursor:ns-resize}
.sp16-ember-dock-cell[data-live="0"]{opacity:.7}
.sp16-ember-dock-txt{flex:1 1 0;min-width:0;display:flex;flex-direction:column;gap:4px}
.sp16-ember-dock-lbl{font-size:6px;font-weight:700;letter-spacing:.07em;color:#8d9099;overflow:hidden;text-overflow:ellipsis}
.sp16-ember-dock-lbl[data-lock="1"]{color:#ff6a5c}
.sp16-ember-dock-val{display:flex;align-items:center;font-size:9px;font-weight:700;color:#fff;font-variant-numeric:tabular-nums;min-width:0}
.sp16-ember-dock-val[data-empty="1"]{color:#8d9099}
.sp16-ember-dock-val>span{overflow:hidden;text-overflow:ellipsis}
.sp16-ember-dock-arc{flex:none;width:20px;height:20px;display:block;fill:none;stroke-linecap:butt}
.sp16-ember-dock-ico{flex:none;width:20px;height:20px;color:#e9eaee}
.sp16-ember-dock-cell[data-live="0"] .sp16-ember-dock-ico{color:#8d9099}
.sp16-ember-dock-lbl[data-empty="1"]{color:#8d9099}
.sp16-ember-arc-track{stroke:#34373d;stroke-width:3}
.sp16-ember-arc-fill{stroke:#e9eaee;stroke-width:3}
.sp16-ember-arc-pointer{stroke:#ffd24a;stroke-width:2;stroke-linecap:square}
.sp16-ember-dock-arc[data-live="0"] .sp16-ember-arc-pointer{stroke:#8d9099}
#sp16-ember-home{position:absolute;inset:8px;display:flex;gap:8px}
#sp16-ember-track-grid{flex:1 1 0;min-width:0;display:grid;grid-template-columns:repeat(4,minmax(0,1fr));grid-template-rows:repeat(4,minmax(0,1fr));gap:4px 8px}
.sp16-ember-tile{position:relative;min-width:0;min-height:0;display:flex;flex-direction:column;gap:4px;padding:0;border:1px solid #3a3d44;border-radius:2px;background:#1f2125;overflow:hidden;cursor:pointer;text-align:left}
.sp16-ember-tile[data-sel="1"]{outline:2px solid #fff;outline-offset:-2px}
.sp16-ember-tile[data-muted="1"]{opacity:.7}
.sp16-ember-tile[data-active="1"]{background:#34373e}
.sp16-ember-tile-strip{flex:none;height:16px;padding:0 4px;display:flex;align-items:center;gap:4px;color:#000;font-size:7px;font-weight:700;letter-spacing:.03em;white-space:nowrap;overflow:hidden}
.sp16-ember-tile[data-empty="1"] .sp16-ember-tile-strip{background:#2b2d32;color:#8d9099}
.sp16-ember-tile-no{flex:none;min-width:12px;height:12px;display:flex;align-items:center;justify-content:center;border:1px solid currentColor;border-radius:2px;background:rgba(255,255,255,.35);font-size:7px}
.sp16-ember-tile-tag{flex:none}
.sp16-ember-tile-loop{flex:1;min-width:0;text-align:center;font-size:6px;overflow:hidden}
.sp16-ember-tile-stretch{flex:none;height:12px;padding:0 4px;display:flex;align-items:center;border:1px solid currentColor;border-radius:2px;background:rgba(255,255,255,.35);font-size:6px}
.sp16-ember-tile-name{padding:0 4px;font-size:8px;line-height:12px;font-weight:700;color:#e4e6ea;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-variant-ligatures:none}
.sp16-ember-tile[data-empty="1"] .sp16-ember-tile-name{color:#8d9099}
#sp16-ember-meter{flex:none;width:44px;display:flex;flex-direction:column;gap:4px}
#sp16-ember-meter-title{text-align:center;font-size:6px;font-weight:700;letter-spacing:.1em;color:#8d9099}
#sp16-ember-meter-body{position:relative;flex:1 1 0;min-height:0}
#sp16-ember-meter-body .sp16-meter-bar{position:absolute;top:0;bottom:0;width:8px}
#sp16-ember-meter-bar-l{left:24px}
#sp16-ember-meter-bar-r{left:36px}
.sp16-ember-list{position:absolute;inset:0;display:flex;flex-direction:column;gap:4px;padding:8px}
.sp16-ember-list-title{flex:none;height:12px;display:flex;align-items:center;font-size:8px;font-weight:700;letter-spacing:.08em;color:#b8bbc3;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.sp16-ember-list-rows{flex:1 1 0;min-height:0;overflow:auto;display:flex;flex-direction:column;gap:4px;scrollbar-width:none}
.sp16-ember-list-rows::-webkit-scrollbar{display:none}
.sp16-ember-row{flex:none;height:20px;padding:0 8px;display:flex;align-items:center;justify-content:space-between;gap:8px;border:1px solid #3a3d44;border-radius:2px;background:#1c1e22;font-size:9px;font-weight:700;letter-spacing:.06em;text-align:left;cursor:pointer;white-space:nowrap}
.sp16-ember-row[data-focus="1"]{outline:2px solid #fff;outline-offset:-2px}
.sp16-ember-row[data-live="0"]{opacity:.7}
.sp16-ember-row-val{color:#ffd24a;font-variant-numeric:tabular-nums}
.sp16-ember-row svg{width:8px;height:8px;flex:none;color:#8d9099}
.sp16-ember-popup-shell{position:absolute;inset:0;z-index:4;display:flex;align-items:center;justify-content:center;padding:8px;background:rgba(0,0,0,.6)}
.sp16-ember-popup{width:100%;max-width:360px;max-height:100%;display:flex;flex-direction:column;border:1px solid #6b6e76;border-radius:2px;background:#1c1e22;overflow:hidden}
.sp16-ember-popup-bar{flex:none;height:20px;padding:0 8px;display:flex;align-items:center;justify-content:space-between;background:#2b2d32;font-size:8px;font-weight:700;letter-spacing:.1em}
.sp16-ember-popup-x{height:16px;width:16px;padding:0;border:0;background:transparent;display:flex;align-items:center;justify-content:center;cursor:pointer}
.sp16-ember-popup-x svg{width:10px;height:10px}
.sp16-ember-popup-body{padding:12px;display:flex;flex-direction:column;gap:8px;overflow:auto;font-size:8px;line-height:12px;font-weight:700;letter-spacing:.04em;color:#d5d7dc}
#sp16-ember-trackmenu{position:absolute;inset:8px;display:flex;flex-direction:column;gap:8px;padding:8px;border:2px solid var(--track,#8d9099);border-radius:2px}
#sp16-ember-trackmenu-top{flex:none;display:flex;align-items:center;gap:8px;min-width:0}
#sp16-ember-trackmenu-chip{flex:1 1 0;min-width:0;display:flex;align-items:center;gap:8px}
#sp16-ember-trackmenu-chip-no{flex:none;min-width:16px;height:16px;padding:0 4px;display:flex;align-items:center;justify-content:center;border-radius:2px;background:var(--track,#8d9099);color:#0b0c0e;font-size:9px;font-weight:700}
#sp16-ember-trackmenu-chip-name{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:9px;font-weight:700}
.sp16-ember-tile-btn{flex:none;height:20px;padding:0 8px;display:flex;align-items:center;justify-content:center;border:1px solid #484b52;border-radius:2px;background:#1c1e22;font-size:7px;font-weight:700;letter-spacing:.06em;white-space:nowrap;cursor:pointer;min-width:0}
.sp16-ember-tile-btn[data-focus="1"]{outline:2px solid #fff;outline-offset:-2px}
.sp16-ember-tile-btn[data-live="0"]{opacity:.7}
.sp16-ember-tile-btn[data-live="1"]{border-color:var(--track,#8d9099)}
#sp16-ember-trackmenu-chain{flex:1 1 0;min-height:0;display:flex;gap:4px;align-items:stretch}
.sp16-ember-chain-tile{flex:1 1 0;min-width:0;height:auto;min-height:20px;padding:4px;justify-content:center;text-align:center;white-space:normal;line-height:8px;letter-spacing:.02em;overflow-wrap:anywhere}
#sp16-ember-trackmenu-lfomod{flex:1 1 0;min-width:0;display:flex;flex-direction:column;gap:4px}
#sp16-ember-trackmenu-lfomod .sp16-ember-tile-btn{flex:1 1 0;height:auto}
#sp16-ember-trackmenu-sequence{flex:none;height:40px;display:flex;flex-direction:column;gap:4px;padding:4px;border:1px solid #484b52;border-radius:2px;background:#1c1e22;cursor:pointer;text-align:left}
#sp16-ember-trackmenu-sequence[data-focus="1"]{outline:2px solid #fff;outline-offset:-2px}
#sp16-ember-trackmenu-sequence-lbl{font-size:6px;font-weight:700;letter-spacing:.1em;color:#8d9099}
#sp16-ember-trackmenu-steps{flex:1 1 0;min-height:0;display:grid;grid-template-columns:repeat(16,minmax(0,1fr));gap:4px}
.sp16-ember-step{min-width:0;display:flex;flex-direction:column;align-items:center;justify-content:space-between;font-size:6px;font-weight:700;color:#8d9099;font-variant-numeric:tabular-nums}
.sp16-ember-step i{display:block;width:100%;height:4px;background:#0b0c0d;border:1px solid #34373d}
.sp16-ember-step[data-ev="1"] i{background:var(--track,#e9eaee);border-color:var(--track,#e9eaee)}
.sp16-ember-step[data-out="1"]{opacity:.7}
.sp16-ember-tile-btn{gap:4px}
.sp16-ember-tile-ico{width:12px;height:12px;flex:none}
.sp16-ember-chain-tile{flex-direction:column}
.sp16-ember-chain-tile .sp16-ember-tile-ico{width:16px;height:16px}
#sp16-ember-trackmenu-sequence-lbl{display:flex;align-items:center;gap:4px}
#sp16-ember-trackmenu-sequence-lbl svg{width:8px;height:8px}
.sp16-ember-tile-btn[data-live="1"] .sp16-ember-tile-ico{color:var(--track,#e9eaee)}
.sp16-ember-page-btn[aria-pressed="true"] svg{color:#0e0f11}
#sp16-ember-arranger{position:absolute;inset:0;display:flex;gap:8px;padding:8px}
#sp16-ember-arranger-side{flex:none;width:84px;display:flex;flex-direction:column;gap:4px}
.sp16-ember-side-btn{flex:none;height:20px;padding:0 4px;display:flex;align-items:center;justify-content:center;gap:4px;border:1px solid #484b52;border-radius:2px;background:#1c1e22;font-size:7px;font-weight:700;letter-spacing:.06em;cursor:pointer;white-space:nowrap}
.sp16-ember-side-btn[aria-pressed="true"]{background:#e9eaee;color:#0e0f11;border-color:#e9eaee}
.sp16-ember-side-btn[data-live="0"]{opacity:.7;cursor:default}
.sp16-ember-side-btn:disabled{opacity:.7;cursor:default}
#sp16-ember-arranger-table{flex:1 1 0;min-width:0;display:flex;flex-direction:column;gap:4px}
.sp16-ember-arr-cols,.sp16-ember-arr-row{display:grid;grid-template-columns:24px 36px 32px minmax(0,1fr) 36px 36px 40px;gap:4px;align-items:center;padding:0 4px;white-space:nowrap}
.sp16-ember-arr-cols{flex:none;height:12px;font-size:6px;font-weight:700;letter-spacing:.08em;color:#8d9099}
#sp16-ember-arranger-list{flex:1 1 0;min-height:0;overflow:auto;display:flex;flex-direction:column;gap:4px;scrollbar-width:none}
#sp16-ember-arranger-list::-webkit-scrollbar{display:none}
.sp16-ember-arr-row{flex:none;height:16px;border:1px solid #2b2d32;border-radius:2px;background:#1c1e22;font-size:8px;font-weight:700;font-variant-numeric:tabular-nums;cursor:pointer;text-align:left}
.sp16-ember-arr-row span{min-width:0;overflow:hidden;text-overflow:ellipsis}
.sp16-ember-arr-row[data-focus="1"]{outline:2px solid #fff;outline-offset:-2px}
.sp16-ember-arr-row[data-playing="1"]{background:#24402c}
#sp16-ember-arranger-end{flex:none;height:16px;display:flex;align-items:center;padding:0 4px;font-size:7px;font-weight:700;letter-spacing:.08em;color:#8d9099}
#sp16-ember-arranger-bank-note{flex:none;padding:4px;font-size:6px;font-weight:700;letter-spacing:.06em;color:#ffd24a;white-space:normal;line-height:8px}
#sp16-ember-arranger-empty{padding:4px;font-size:8px;font-weight:700;letter-spacing:.08em;color:#8d9099}
#sp16-ember-screen[data-layout="phone"]{font-size:11px}
#sp16-ember-screen[data-layout="phone"] #sp16-ember-topline{height:24px}
#sp16-ember-screen[data-layout="phone"] #sp16-ember-path{font-size:10px;max-width:56%}
#sp16-ember-screen[data-layout="phone"] #sp16-ember-topcenter{font-size:9px}
#sp16-ember-screen[data-layout="phone"] .sp16-ember-flag{font-size:8px;height:16px}
#sp16-ember-screen[data-layout="phone"] .sp16-ember-flag[data-phone="hide"],#sp16-ember-screen[data-layout="phone"] #sp16-ember-key-readout{display:none}
#sp16-ember-screen[data-layout="phone"] #sp16-ember-header{flex-direction:column;height:auto;gap:4px}
#sp16-ember-screen[data-layout="phone"] #sp16-ember-header-row-info,#sp16-ember-screen[data-layout="phone"] #sp16-ember-header-row-pages{height:44px;width:auto}
#sp16-ember-screen[data-layout="phone"] #sp16-ember-header{height:auto}
#sp16-ember-screen[data-layout="phone"] #sp16-ember-header-project,#sp16-ember-screen[data-layout="phone"] #sp16-ember-header-back{width:44px!important}
#sp16-ember-screen[data-layout="phone"] #sp16-ember-header-bpm{width:68px}
#sp16-ember-screen[data-layout="phone"] #sp16-ember-header-position{min-width:0}
#sp16-ember-screen[data-layout="phone"] #sp16-ember-header-scene-pattern{width:84px}
#sp16-ember-screen[data-layout="phone"] .sp16-ember-box-lbl{font-size:7px}
#sp16-ember-screen[data-layout="phone"] .sp16-ember-box-val{font-size:11px}
#sp16-ember-screen[data-layout="phone"] .sp16-ember-page-btn{flex-direction:row}
#sp16-ember-screen[data-layout="phone"] .sp16-ember-page-btn{gap:3px;padding:0 3px}
#sp16-ember-screen[data-layout="phone"] .sp16-ember-page-btn span{min-width:0;font-size:8px;letter-spacing:0;line-height:1.1;white-space:normal;overflow:visible;text-overflow:clip;text-align:left}
#sp16-ember-screen[data-layout="phone"] .sp16-ember-page-btn svg{width:16px;height:16px}
#sp16-ember-screen[data-layout="phone"] #sp16-ember-header-project svg,#sp16-ember-screen[data-layout="phone"] #sp16-ember-header-back svg{width:20px;height:20px}
@media (max-width:359px){#sp16-ember-screen[data-layout="phone"] .sp16-ember-page-btn svg{display:none}}
#sp16-ember-screen[data-layout="phone"] #sp16-ember-dock{height:46px}
#sp16-ember-screen[data-layout="phone"] .sp16-ember-dock-cell{position:relative;display:block;padding:4px}
#sp16-ember-screen[data-layout="phone"] .sp16-ember-dock-arc,#sp16-ember-screen[data-layout="phone"] .sp16-ember-dock-ico{position:absolute;top:4px;right:4px;width:12px;height:12px}
#sp16-ember-screen[data-layout="phone"] .sp16-ember-dock-lbl{padding-right:12px}
#sp16-ember-screen[data-layout="phone"] .sp16-ember-dock-lbl{font-size:11px}
#sp16-ember-screen[data-layout="phone"] .sp16-ember-dock-val{font-size:11px}
#sp16-ember-screen[data-layout="phone"] #sp16-ember-dock-tab,#sp16-ember-screen[data-layout="phone"] #sp16-ember-dock-tab span{height:16px}
#sp16-ember-screen[data-layout="phone"] #sp16-ember-dock-tab span{font-size:11px}
/* phone dock: six cells in two rows of three, each 44 tall, so every label and value shows in full at 11px; SLICE mode (a strip over knobs 2-4) keeps one row of six */
#sp16-ember-screen[data-layout="phone"]:not([data-compact="1"]) #sp16-ember-dock:not(:has(#sp16-ember-dock-middle)){height:auto;grid-template-columns:repeat(3,minmax(0,1fr));grid-auto-rows:44px}
#sp16-ember-screen[data-layout="phone"]:not([data-compact="1"]) #sp16-ember-dock:not(:has(#sp16-ember-dock-middle)) .sp16-ember-dock-cell:nth-child(-n+3){border-bottom:1px solid #2b2d32}
#sp16-ember-screen[data-layout="phone"]:not([data-compact="1"]) #sp16-ember-dock:not(:has(#sp16-ember-dock-middle)) .sp16-ember-dock-cell:nth-child(3){border-right:0}
/* phone HOME tiles: 52 tall (20 strip + two 12 lines of name + 4 + 4 padding), slot number and the whole sample name at 11px; the stretch tag and LOOP tag hide (the dock shows them for the selected track) */
#sp16-ember-screen[data-layout="phone"] #sp16-ember-home{inset:4px;gap:4px}
#sp16-ember-screen[data-layout="phone"] #sp16-ember-track-grid{gap:4px}
#sp16-ember-screen[data-layout="phone"] .sp16-ember-tile{gap:4px;padding-bottom:4px}
#sp16-ember-screen[data-layout="phone"] .sp16-ember-tile-strip{height:20px;font-size:11px;text-overflow:ellipsis}
#sp16-ember-screen[data-layout="phone"] .sp16-ember-tile-no{min-width:16px;height:16px;font-size:11px}
#sp16-ember-screen[data-layout="phone"] .sp16-ember-tile-loop{display:none}
#sp16-ember-screen[data-layout="phone"] .sp16-ember-tile-tag{display:none}
#sp16-ember-screen[data-layout="phone"] .sp16-ember-tile-stretch{display:none}
#sp16-ember-screen[data-layout="phone"] .sp16-ember-tile-name{display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;white-space:normal;word-break:break-all;font-size:11px;line-height:12px}
#sp16-ember-screen[data-layout="phone"] #sp16-ember-meter{width:12px}
#sp16-ember-screen[data-layout="phone"] #sp16-ember-meter-title,#sp16-ember-screen[data-layout="phone"] #sp16-ember-meter-body .sp16-meter-tick{display:none}
#sp16-ember-screen[data-layout="phone"] #sp16-ember-meter-body .sp16-meter-bar{width:4px}
#sp16-ember-screen[data-layout="phone"] #sp16-ember-meter-bar-l{left:0}
#sp16-ember-screen[data-layout="phone"] #sp16-ember-meter-bar-r{left:8px}
#sp16-ember-screen[data-layout="phone"] .sp16-ember-row{height:44px;font-size:11px}
#sp16-ember-screen[data-layout="phone"] .sp16-ember-list-title{font-size:10px;height:16px}
#sp16-ember-screen[data-layout="phone"] #sp16-ember-trackmenu{overflow:auto}
#sp16-ember-screen[data-layout="phone"] #sp16-ember-trackmenu>*{flex-shrink:0}
#sp16-ember-screen[data-layout="phone"] #sp16-ember-trackmenu-chain{flex-wrap:wrap;flex:none;min-height:auto}
#sp16-ember-screen[data-layout="phone"] .sp16-ember-chain-tile{flex:1 1 30%;min-height:44px}
#sp16-ember-screen[data-layout="phone"] #sp16-ember-trackmenu-lfomod{flex-direction:row;flex:1 1 100%}
#sp16-ember-screen[data-layout="phone"] #sp16-ember-trackmenu-lfomod .sp16-ember-tile-btn{min-height:44px}
#sp16-ember-screen[data-layout="phone"] .sp16-ember-tile-btn{font-size:9px}
#sp16-ember-screen[data-layout="phone"] #sp16-ember-trackmenu-top .sp16-ember-tile-btn{height:auto;min-height:44px}
#sp16-ember-screen[data-layout="phone"] .sp16-ember-tile-ico{width:16px;height:16px}
#sp16-ember-screen[data-layout="phone"] .sp16-ember-chain-tile .sp16-ember-tile-ico{width:20px;height:20px}
#sp16-ember-screen[data-layout="phone"] #sp16-ember-trackmenu-sequence-lbl svg{width:12px;height:12px}
#sp16-ember-screen[data-layout="phone"] #sp16-ember-trackmenu-steps{grid-template-columns:repeat(8,minmax(0,1fr));grid-auto-rows:minmax(24px,auto)}
#sp16-ember-screen[data-layout="phone"] #sp16-ember-trackmenu-sequence{height:auto;flex:none;min-height:48px}
#sp16-ember-screen[data-layout="phone"] .sp16-ember-step{font-size:8px}
#sp16-ember-screen[data-layout="phone"] #sp16-ember-arranger{flex-direction:column;gap:2px;padding:4px 4px 2px}
#sp16-ember-screen[data-layout="phone"] #sp16-ember-arranger-side{width:auto;flex-direction:row;flex-wrap:nowrap;gap:2px}
#sp16-ember-screen[data-layout="phone"] .sp16-ember-side-btn{flex:1 1 0;min-width:0;height:28px;padding:0 2px;font-size:7px;letter-spacing:0}
#sp16-ember-screen[data-layout="phone"] #sp16-ember-arranger-toggle{flex:2 1 0}
#sp16-ember-screen[data-layout="phone"] .sp16-ember-arr-cols,#sp16-ember-screen[data-layout="phone"] .sp16-ember-arr-row{grid-template-columns:24px 44px 40px minmax(0,1fr) 48px 44px 36px}
#sp16-ember-screen[data-layout="phone"] .sp16-ember-arr-row{height:32px;font-size:11px}
#sp16-ember-screen[data-layout="phone"] #sp16-ember-arranger-side{flex:none}
#sp16-ember-screen[data-layout="phone"] #sp16-ember-arranger-table{gap:2px}
#sp16-ember-screen[data-layout="phone"] #sp16-ember-arranger-list{gap:2px}
#sp16-ember-screen[data-layout="phone"] .sp16-ember-arr-cols{font-size:8px;height:12px}
@media (max-width:359px){#sp16-ember-screen[data-layout="phone"] .sp16-ember-arr-cols,#sp16-ember-screen[data-layout="phone"] .sp16-ember-arr-row{grid-template-columns:24px 44px 40px minmax(0,1fr) 48px 44px;gap:2px}#sp16-ember-screen[data-layout="phone"] .sp16-ember-arr-cols>:nth-child(7),#sp16-ember-screen[data-layout="phone"] .sp16-ember-arr-row>:nth-child(7){display:none}}
#sp16-ember-screen[data-layout="phone"] #sp16-ember-arranger-end,#sp16-ember-screen[data-layout="phone"] #sp16-ember-arranger-bank-note,#sp16-ember-screen[data-layout="phone"] #sp16-ember-arranger-empty{font-size:11px;line-height:14px;letter-spacing:.04em}
/* phone list pages (data-compact, set in Sp16LcdEmber): the header folds into the top line, the dock is one short row; BPM, SCENE / PATTERN, STEP and the page buttons are one tap away on HOME */
#sp16-ember-screen[data-layout="phone"][data-compact="1"] #sp16-ember-topline{height:32px;padding-left:44px}
#sp16-ember-screen[data-layout="phone"][data-compact="1"] #sp16-ember-header{position:absolute;top:0;left:0;z-index:2;display:block;width:44px;height:32px;padding:0}
#sp16-ember-screen[data-layout="phone"][data-compact="1"] #sp16-ember-header-row-pages,#sp16-ember-screen[data-layout="phone"][data-compact="1"] #sp16-ember-header-row-info>:not(:first-child){display:none}
#sp16-ember-screen[data-layout="phone"][data-compact="1"] #sp16-ember-header-row-info{width:44px;height:32px}
#sp16-ember-screen[data-layout="phone"][data-compact="1"] #sp16-ember-header-row-info>:first-child{width:44px!important;height:32px;border-radius:0;border-top:0;border-left:0}
#sp16-ember-screen[data-layout="phone"][data-compact="1"] #sp16-ember-dock-tab{display:none}
#sp16-ember-screen[data-layout="phone"][data-compact="1"] #sp16-ember-dock{height:32px;margin-bottom:2px}
#sp16-ember-screen[data-layout="phone"][data-compact="1"] .sp16-ember-dock-cell{padding:2px 4px;gap:2px}
#sp16-ember-screen[data-layout="phone"][data-compact="1"] .sp16-ember-dock-arc,#sp16-ember-screen[data-layout="phone"][data-compact="1"] .sp16-ember-dock-ico{display:none}
/* a classic list screen drawn inside the EMBER frame on phone has the whole LCD, like in the classic view: the EMBER header steps aside */
#sp16-preview-lcd-glass[data-view="ember"][data-screen="list"] #sp16-ember-header,#sp16-preview-lcd-glass[data-view="ember"][data-screen="list"] #sp16-ember-mode-row{display:none}
`;
