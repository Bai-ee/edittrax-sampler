// SP-16 preview stylesheet part, the LCD screens: browser, arranger and scene, soft keys, FOLDERS, FAVORITES, then the VOX and phone list sheets and
// reduced motion.
// Concatenated by sp16-preview-css.js in cascade order.
import { FONT } from './sp16-css-tokens.js';
import { VOX_CSS } from './sp16-vox-css.js';
import { PHONE_LIST_CSS } from './sp16-phone-list-css.js';

export const LCD_SCREENS_CSS = `/* browser on the screen */
#sp16-preview-project-open-list{position:absolute;left:6px;right:6px;top:0;height:230px;display:flex;flex-direction:column;gap:3px}
#sp16-preview-browser-list{flex:1;min-height:0;overflow-y:auto;overscroll-behavior:contain;display:flex;flex-direction:column;gap:1px;scrollbar-width:thin;scrollbar-color:#4a4d55 transparent}
.sp16-browser-root{flex:none;position:sticky;top:0;z-index:1;padding:3px 4px;font-size:7px;font-weight:700;letter-spacing:.12em;color:#8d9099;background:#17191c;text-transform:uppercase;white-space:nowrap;overflow:hidden}
.sp16-browser-row{appearance:none;flex:none;display:grid;grid-template-columns:8px minmax(0,1fr) 44px 40px 26px 38px 40px 56px;gap:4px;align-items:center;height:17px;padding:0 5px;border:0;border-bottom:1px solid #26282d;background:transparent;color:#e4e6ea;font:700 8.5px/1 ${FONT};text-align:left;cursor:pointer;touch-action:manipulation;white-space:nowrap}
.sp16-browser-row[aria-current="true"]{color:#42ee6b}
.sp16-browser-mark{width:6px;height:6px;border-radius:50%;background:transparent}
.sp16-browser-row[aria-current="true"] .sp16-browser-mark{background:#42ee6b}
.sp16-score{position:relative;display:block;height:11px;line-height:11px;padding-left:2px;overflow:hidden;font-size:7.5px}
.sp16-score i{position:absolute;left:0;top:0;bottom:0;background:rgba(66,238,107,.28)}
.sp16-browser-row[data-cursor="1"] .sp16-score i{background:rgba(14,15,17,.25)}
#sp16-preview-load-controls{flex:none;height:14px;display:flex;align-items:center;gap:3px}
.sp16-chip{appearance:none;flex:none;height:13px;padding:0 4px;border:1px solid #484b52;border-radius:2px;background:transparent;color:#b8bbc3;font:700 6.5px/1 ${FONT};letter-spacing:.08em;cursor:pointer;touch-action:manipulation;white-space:nowrap}
.sp16-chip[aria-pressed="true"]{background:#e9eaee;border-color:#e9eaee;color:#0e0f11}
.sp16-chip-gap{width:6px;flex:none}
#sp16-preview-load-count{flex:none;font-size:7px;color:#8d9099}
#sp16-preview-project-open-bar{flex:none;height:22px;display:flex;align-items:center;gap:6px;border-top:1px solid #34373d;padding-top:3px}
#sp16-preview-project-open-name{flex:1;min-width:0;font-size:8.5px;font-weight:700;letter-spacing:.06em;color:#b8bbc3;white-space:nowrap}
.sp16-lcd-btn{appearance:none;flex:none;height:17px;padding:0 8px;border:1px solid #e9eaee;border-radius:2px;background:#e9eaee;color:#0e0f11;font:700 8px/1 ${FONT};letter-spacing:.1em;cursor:pointer;touch-action:manipulation}
.sp16-lcd-btn[data-quiet="1"]{background:transparent;color:#e9eaee}
.sp16-lcd-btn:disabled{opacity:.4;cursor:default}
#sp16-preview-load-fav{background:transparent;color:#ffd24a;border-color:#ffd24a}
.sp16-browser-item{flex:none;display:flex;align-items:center;height:17px;border-bottom:1px solid #26282d}
.sp16-browser-item .sp16-browser-row{flex:1;min-width:0;height:100%;border-bottom:0}
.sp16-browser-item[data-peek="playing"]{background:rgba(66,238,107,.16)}
.sp16-browser-item[data-cursor="1"]{background:#e9eaee;color:#0e0f11}
.sp16-row-cell{appearance:none;flex:none;display:flex;align-items:center;justify-content:center;width:16px;height:100%;padding:0;border:0;background:transparent;color:#b8bbc3;font:700 8px/1 ${FONT};cursor:pointer;touch-action:manipulation}
.sp16-browser-item[data-cursor="1"] .sp16-row-cell{color:#0e0f11}
.sp16-row-cell[data-state="playing"],.sp16-row-cell[data-state="loading"]{color:#42ee6b}
.sp16-browser-item[data-cursor="1"] .sp16-row-cell[data-state="playing"],.sp16-browser-item[data-cursor="1"] .sp16-row-cell[data-state="loading"]{color:#0a8a2a}
.sp16-row-cell[data-state="error"]{color:#ff6a5c}
.sp16-row-fav{color:#ffd24a}
.sp16-row-slot{color:#4ad8ff}
.sp16-row-slot i{display:block;box-sizing:border-box;width:9px;height:9px;border:1px solid currentColor;border-radius:1px}
.sp16-row-slot[data-on="1"] i{background:currentColor}
.sp16-browser-item[data-cursor="1"] .sp16-row-slot{color:#0a6f8a}
.sp16-browser-item[data-cursor="1"] .sp16-row-fav{color:#a87d00}
.sp16-row-cell:disabled{opacity:.3;cursor:default}
.sp16-scene-item[data-cursor="1"] .sp16-row-cell{color:#0e0f11}
.sp16-row-spacer{flex:none;width:16px;height:100%}
.sp16-song-item .sp16-browser-row{padding-left:11px}
.sp16-song-item .sp16-song-no{color:#8d9099}
.sp16-song-item[data-cursor="1"] .sp16-song-no{color:#4a4d55}
.sp16-peek-dots{display:flex;gap:1.5px}
.sp16-peek-dots i{width:2px;height:2px;border-radius:50%;background:currentColor;animation:sp16-peek-dot 1s ease-in-out infinite}
.sp16-peek-dots i:nth-child(2){animation-delay:.15s}
.sp16-peek-dots i:nth-child(3){animation-delay:.3s}
@keyframes sp16-peek-dot{0%,100%{opacity:.25}50%{opacity:1}}
#sp16-preview-lcd-peek{color:#42ee6b}
#sp16-preview-load-fav[data-on="1"]{background:#ffd24a;color:#0e0f11}
/* arranger + scene screens */
#sp16-preview-arranger-screen,#sp16-preview-scene-screen{position:absolute;left:6px;right:6px;top:0;height:230px;display:flex;flex-direction:column;gap:2px}
#sp16-preview-arranger-screen{height:186px}
#sp16-preview-arranger-source[aria-pressed="true"]{background:#e9eaee;color:#0e0f11}
#sp16-preview-arranger-auto-info{flex:1;min-width:0;font-size:7.5px;font-weight:700;letter-spacing:.1em;color:#ffd24a;white-space:nowrap}
.sp16-arr-cols[data-sec="1"],.sp16-arr-row[data-sec="1"]{grid-template-columns:12px 22px minmax(0,1fr) 40px 40px 36px 100px}
.sp16-arr-sec{color:#ffd24a;font-size:7px}
.sp16-arr-row[data-playing="1"] .sp16-arr-sec{color:#42ee6b}
#sp16-preview-arranger-top{flex:none;height:18px;display:flex;align-items:center;gap:6px}
#sp16-preview-arranger-toggle[aria-pressed="true"]{background:#42ee6b;border-color:#42ee6b}
.sp16-arr-cols,.sp16-arr-row{display:grid;grid-template-columns:12px 26px minmax(0,1fr) 54px 54px 54px;gap:4px;align-items:center;padding:0 5px;font-size:8px;font-weight:700;letter-spacing:.06em;white-space:nowrap}
.sp16-arr-cols{flex:none;height:12px;color:#8d9099;font-size:6.5px;border-bottom:1px solid #34373d}
#sp16-preview-arranger-list{flex:1;min-height:0;overflow-y:auto;overscroll-behavior:contain;display:flex;flex-direction:column;gap:1px;scrollbar-width:thin;scrollbar-color:#4a4d55 transparent}
.sp16-arr-row{appearance:none;flex:none;height:16px;border:0;border-bottom:1px solid #26282d;background:transparent;color:#e4e6ea;font-family:${FONT};text-align:left;cursor:pointer;touch-action:manipulation}
.sp16-arr-row[data-playing="1"]{background:#1d3a26;color:#42ee6b}
.sp16-arr-row[data-sel="1"]{background:#3a3414;color:#ffd24a}
.sp16-arr-row span{overflow:hidden;font-variant-ligatures:none}
#sp16-preview-arranger-bank-note{flex:none;padding:2px 5px;font-size:7px;font-weight:700;letter-spacing:.08em;color:#ffd24a}
#sp16-preview-arranger-end{flex:none;padding:2px 5px;font-size:7px;font-weight:700;letter-spacing:.12em;color:#8d9099}
#sp16-preview-scene-screen-grid{flex:1;min-height:0;display:grid;grid-template-columns:1fr 1fr;grid-template-rows:repeat(8,1fr);grid-auto-flow:column;gap:2px 6px}
.sp16-scene-cell{display:flex;align-items:center;gap:6px;padding:0 5px;border:1px solid #34373d;border-radius:2px;background:#1c1e22;font-size:8.5px;font-weight:700;color:#e4e6ea;white-space:nowrap;min-width:0}
.sp16-scene-cell[data-empty="1"]{color:#5c5f67;border-color:#26282d}
.sp16-scene-cell[data-cur="1"]{border-color:#42ee6b}
.sp16-scene-cell[data-prev="1"]{background:#e9eaee;color:#0e0f11;border-color:#fff}
.sp16-scene-no{min-width:16px;height:12px;display:flex;align-items:center;justify-content:center;border-radius:2px;color:#0b0c0e;font-size:7.5px}
#sp16-preview-scene-screen-hint{flex:none;height:12px;font-size:7px;font-weight:700;letter-spacing:.1em;color:#8d9099;white-space:nowrap}
.sp16-browser-row[data-cursor="1"]{background:#e9eaee;color:#0e0f11}
.sp16-browser-row span{overflow:hidden;font-variant-ligatures:none}
#sp16-preview-forget-key{appearance:none;align-self:flex-start;margin-top:5px;height:15px;padding:0 6px;border:1px solid #484b52;border-radius:2px;background:transparent;color:#b8bbc3;font:700 7px/1 ${FONT};letter-spacing:.1em;cursor:pointer}
/* on-screen soft keys (touch-screen buttons of the LCD, not panel keys) */
#sp16-preview-soft-keys,#sp16-preview-bpm-edit-row,#sp16-pattern-edit-row{position:absolute;left:84px;right:6px;top:248px;height:13px;display:flex;align-items:stretch;justify-content:flex-end;gap:4px}
#sp16-preview-lcd-bpm-field{appearance:none;cursor:pointer;font:inherit;color:inherit;text-align:left;align-items:flex-start;touch-action:manipulation}
#sp16-preview-lcd-bpm-field:disabled{cursor:default}
#sp16-preview-lcd-bpm-field[data-edit="1"]{border-color:#ffd24a}
#sp16-preview-lcd-bpm-field[data-edited="1"] #sp16-preview-lcd-bpm{color:#ffd24a}
#sp16-preview-lcd-edited,#sp16-preview-lcd-saved-virtual{color:#ffd24a}
.sp16-soft{appearance:none;flex:none;height:13px;padding:0 6px;border:1px solid #6b6e76;border-radius:2px;background:#1c1e22;color:#e9eaee;font:700 7px/1 ${FONT};letter-spacing:.08em;cursor:pointer;touch-action:manipulation;white-space:nowrap}
.sp16-soft[aria-pressed="true"]{background:#ffd24a;border-color:#ffd24a;color:#0e0f11}
.sp16-soft:disabled{opacity:.4;cursor:default}
.sp16-soft[data-readonly="1"]{display:inline-flex;align-items:center;box-sizing:border-box;cursor:default}
.sp16-step-key[data-focus="1"]{outline:2px solid #ffd24a;outline-offset:1px}
.sp16-step-key[data-edit="1"]{touch-action:manipulation}
.sp16-soft:focus-visible{outline:2px solid #fff;outline-offset:1px}
.sp16-tile-vol{position:absolute;left:4px;bottom:2px;font-size:6.5px;font-weight:700;letter-spacing:.06em;line-height:1;color:#4ad8ff;white-space:nowrap}
#sp16-preview-param-volume[data-tweaked="1"]{color:#4ad8ff}
/* FOLDERS screen (FAV folders: left the folder list, right the 16 slots of the active folder) */
#sp16-preview-lcd-icon-folders[aria-pressed="true"]{background:#e9eaee;color:#0e0f11}
#sp16-preview-folders-screen{position:absolute;left:6px;right:6px;top:0;height:246px;display:flex;flex-direction:column;gap:3px}
#sp16-preview-folders-main{flex:none;height:196px;display:flex;gap:8px}
#sp16-preview-folder-list-panel{flex:none;width:176px;min-height:0;display:flex;flex-direction:column;gap:3px}
#sp16-preview-folder-slots-panel{flex:1;min-width:0;min-height:0;display:flex;flex-direction:column;gap:3px}
#sp16-preview-folder-list{flex:1;min-height:0;overflow-y:auto;overscroll-behavior:contain;display:flex;flex-direction:column;gap:1px;scrollbar-width:thin;scrollbar-color:#4a4d55 transparent}
.sp16-folder-row{appearance:none;flex:none;display:grid;grid-template-columns:minmax(0,1fr) auto;gap:6px;align-items:center;height:17px;padding:0 5px;border:0;border-bottom:1px solid #26282d;background:transparent;color:#e4e6ea;font:700 8.5px/1 ${FONT};text-align:left;cursor:pointer;touch-action:manipulation;white-space:nowrap}
.sp16-folder-row[aria-current="true"]{background:#e9eaee;color:#0e0f11}
.sp16-folder-row span{overflow:hidden;font-variant-ligatures:none}
#sp16-preview-folder-name-input{min-width:0;width:100%;height:15px;padding:0 3px;border:1px solid #6b6e76;border-radius:2px;background:#0e0f11;color:#fff;font:700 8.5px/1 ${FONT};text-transform:uppercase}
#sp16-preview-folder-slot-list{position:relative;flex:1;min-height:0;display:grid;grid-template-columns:1fr 1fr;grid-template-rows:repeat(8,1fr);grid-auto-flow:column;gap:2px 6px}
.sp16-slot{appearance:none;min-width:0;display:flex;align-items:center;padding:0 5px;border:1px solid #34373d;border-radius:2px;background:#1c1e22;color:#e4e6ea;font:700 8.5px/1 ${FONT};text-align:left;white-space:nowrap;cursor:pointer;touch-action:manipulation}
.sp16-slot{user-select:none;-webkit-user-select:none;-webkit-touch-callout:none}
.sp16-slot span{overflow:hidden;font-variant-ligatures:none}
.sp16-slot-shell{position:relative;min-width:0;display:flex}
.sp16-slot-shell .sp16-slot{flex:1}
.sp16-slot[data-peekable="1"]{padding-left:21px}
.sp16-slot-peek{position:absolute;left:1px;top:1px;bottom:1px;width:16px;height:auto;z-index:1}
.sp16-slot-shell[aria-current="true"] .sp16-slot-peek{color:#0e0f11}
.sp16-slot-shell[aria-current="true"] .sp16-slot-peek[data-state="playing"],.sp16-slot-shell[aria-current="true"] .sp16-slot-peek[data-state="loading"]{color:#0a8a2a}
.sp16-slot[data-peek="playing"]:not([aria-current="true"]){background:rgba(66,238,107,.16)}
#sp16-preview-folder-slot-list[data-sorting="1"],#sp16-preview-folder-slot-list[data-sorting="1"] .sp16-slot{touch-action:none;cursor:grabbing}
.sp16-slot[data-dragging="1"]{opacity:.4;border-style:dashed}
.sp16-slot[data-drop-target="1"]{border-color:#4ad8ff}
#sp16-preview-folder-drag-ghost{position:absolute;z-index:6;pointer-events:none;background:#e9eaee;color:#0e0f11;border-color:#fff;box-shadow:0 3px 8px rgba(0,0,0,.6);transform:scale(1.03);animation:sp16-slot-lift 90ms ease-out}
#sp16-preview-folder-drop-marker{position:absolute;z-index:5;pointer-events:none;box-sizing:border-box;border:2px solid #4ad8ff;border-radius:3px}
@keyframes sp16-slot-lift{from{transform:scale(1);box-shadow:0 0 0 rgba(0,0,0,0)}to{transform:scale(1.03);box-shadow:0 3px 8px rgba(0,0,0,.6)}}
.sp16-slot[data-empty="1"]{color:#5c5f67;border-color:#26282d}
.sp16-slot[aria-current="true"]{background:#e9eaee;color:#0e0f11;border-color:#fff}
#sp16-preview-folder-actions,#sp16-preview-folder-slot-actions{flex:none;height:17px;display:flex;gap:3px}
#sp16-preview-folder-actions .sp16-lcd-btn,#sp16-preview-folder-slot-actions .sp16-lcd-btn{flex:1;min-width:0;padding:0 2px}
#sp16-preview-folder-status{flex:none;height:22px;overflow:hidden;font-size:7px;font-weight:700;letter-spacing:.06em;line-height:11px;color:#ffd24a;white-space:nowrap}
#sp16-preview-folder-status div{overflow:hidden}
#sp16-preview-folder-status div[data-dim="1"]{color:#8d9099}
#sp16-preview-folder-bottom{flex:none;height:22px;display:flex;align-items:center;gap:6px;border-top:1px solid #34373d;padding-top:3px}
#sp16-preview-unit[data-layout="phone"] #sp16-preview-folder-progress,#sp16-preview-folder-delete-confirm,#sp16-preview-folder-save-confirm,#sp16-preview-folder-virtual-confirm{flex:1;min-width:0;overflow:hidden;font-size:8.5px;font-weight:700;letter-spacing:.06em;color:#ffd24a;white-space:nowrap}
/* FAVORITES screen (the unlimited starred list, opened from the FOLDERS screen) */
#sp16-preview-favorites-screen{position:absolute;left:6px;right:6px;top:0;height:246px;display:flex;flex-direction:column;gap:4px}
#sp16-preview-favorites-count{flex:none;height:12px;line-height:12px;overflow:hidden;white-space:nowrap}
#sp16-preview-favorites-list{flex:1;min-height:0;position:relative;overflow-y:auto;overscroll-behavior:contain;scrollbar-width:thin;scrollbar-color:#4a4d55 transparent}
#sp16-preview-favorites-list-body{position:relative}
.sp16-fav-line{position:absolute;left:0;right:0}
.sp16-fav-name{appearance:none;flex:1;min-width:0;height:100%;display:flex;align-items:center;padding:0 5px;border:0;background:transparent;color:#e4e6ea;font:700 8.5px/1 ${FONT};text-align:left;white-space:nowrap;cursor:pointer;touch-action:manipulation}
.sp16-fav-name span{overflow:hidden;text-overflow:ellipsis;font-variant-ligatures:none}
.sp16-fav-line[data-cursor="1"] .sp16-fav-name{color:#0e0f11}
#sp16-preview-favorites-empty{display:block;padding:8px 5px;font-size:10px;font-weight:700;letter-spacing:.12em;color:#b8bbc3}
#sp16-preview-favorites-bar{flex:none;height:22px;display:flex;align-items:center;gap:8px;border-top:1px solid #34373d;padding-top:3px}
#sp16-preview-favorites-hint{flex:1;min-width:0;overflow:hidden;white-space:nowrap}
#sp16-preview-folders-unavailable-screen{position:absolute;left:6px;right:6px;top:0;height:246px}
#sp16-preview-folders-unavailable-list-panel{width:176px}
#sp16-preview-folders-state{position:absolute;left:8px;top:80px;font-size:10px;font-weight:700;letter-spacing:.12em;color:#b8bbc3}
#sp16-preview-lcd-center-note{position:absolute;left:0;right:0;top:80px;text-align:center;font-size:10px;font-weight:700;letter-spacing:.12em;color:#b8bbc3}
#sp16-preview-unlock-panel{position:absolute;left:50%;top:40px;width:240px;margin-left:-120px;display:flex;flex-direction:column;gap:8px;font-size:10px;font-weight:700;letter-spacing:.1em}
#sp16-preview-unlock-row{display:flex;gap:6px}
#sp16-preview-unlock-input{flex:1;min-width:0;height:28px;padding:0 6px;border:1px solid #6b6e76;border-radius:2px;background:#0e0f11;color:#fff;font:inherit;font-size:14px}
#sp16-preview-unlock-key{appearance:none;width:52px;height:28px;border:1px solid #e9eaee;border-radius:2px;background:#e9eaee;color:#0e0f11;font:700 10px/1 ${FONT};cursor:pointer}
#sp16-preview-folders-vox-row{flex:none}
#sp16-preview-folders-vox-row[aria-current="true"]{background:#e9eaee;color:#0e0f11}
.sp16-chip:disabled{opacity:.4;cursor:default}
${VOX_CSS}
${PHONE_LIST_CSS}
@media (prefers-reduced-motion:reduce){
 #sp16-preview-folder-drag-ghost{animation:none}
 .sp16-peek-dots i{animation:none}
 .sp16-pad,.sp16-step-key{transition:none}
 .sp16-step-key[data-pending="1"]{animation:none}
 .sp16-pad[data-active="1"]{filter:brightness(1.15);box-shadow:inset 0 1px 0 rgba(255,255,255,.3),0 0 12px 1px var(--pad-glow,#fff)}
 .sp16-pad{box-shadow:inset 0 1px 0 rgba(255,255,255,.18),inset 0 -6px 10px rgba(0,0,0,.25),0 0 6px var(--pad-glow,transparent)}
}`;
