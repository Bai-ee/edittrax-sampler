// SP-16 preview, phone LCD: the list screens (PROJECT, FOLDERS, FAVORITES, VOX, ARRANGER, SCENE) at 1:1, reflowed to the LCD width: no zoom, no sideways pan.
// Columns that do not fit are hidden (lowest value first), buttons wrap onto a second line, every text cell clips with its own ellipsis. Lists step by whole
// rows (Sp16StepScroll.jsx): a position bar on the right edge, an edge fade toward more content. All rules are phone-only; desktop keeps its sheet.
import { PHONE_ROW_H as R } from './sp16-lcd-scroll';

import { FONT, PHONE as P } from './sp16-css-tokens.js';

export const PHONE_LIST_CSS = `
/* stepped list: shell (position bar anchor), scroller, edge fades */
.sp16-lcd-step-shell{position:relative;flex:1 1 0;min-height:0;min-width:0}
.sp16-lcd-step-shell.sp16-lcd-step-fill{position:absolute;inset:0;flex:none}
.sp16-lcd-step-shell>.sp16-lcd-step-scroller{position:relative;height:100%;min-height:0;overflow-x:hidden!important;overflow-y:auto;overscroll-behavior:contain;touch-action:none;scrollbar-width:none;box-sizing:border-box}
.sp16-lcd-step-shell.sp16-lcd-step-fill>.sp16-lcd-step-scroller{position:absolute;height:auto}
.sp16-lcd-step-shell>.sp16-lcd-step-scroller::-webkit-scrollbar{display:none}
.sp16-lcd-step-scroller *{touch-action:none}
.sp16-lcd-step-shell>.sp16-lcd-step-scroller[data-fade-top]{-webkit-mask-image:linear-gradient(to bottom,transparent 0,#000 16px);mask-image:linear-gradient(to bottom,transparent 0,#000 16px)}
.sp16-lcd-step-shell>.sp16-lcd-step-scroller[data-fade-bottom]{-webkit-mask-image:linear-gradient(to bottom,#000 calc(100% - 16px),transparent 100%);mask-image:linear-gradient(to bottom,#000 calc(100% - 16px),transparent 100%)}
.sp16-lcd-step-shell>.sp16-lcd-step-scroller[data-fade-top][data-fade-bottom]{-webkit-mask-image:linear-gradient(to bottom,transparent 0,#000 16px,#000 calc(100% - 16px),transparent 100%);mask-image:linear-gradient(to bottom,transparent 0,#000 16px,#000 calc(100% - 16px),transparent 100%)}
.sp16-lcd-scroll-bar{position:absolute;z-index:3;width:3px;border-radius:2px;background:rgba(255,255,255,.12);pointer-events:none}
.sp16-lcd-scroll-bar[hidden]{display:none}
.sp16-lcd-scroll-thumb{display:block;width:100%;border-radius:2px;background:#c9cbd2;will-change:transform}
#sp16-preview-lcd-page-count{flex:none;padding:0 4px;font:700 11px/1 ${FONT};letter-spacing:.04em;color:#b8bbc3;white-space:nowrap;font-variant-numeric:tabular-nums}

/* the screens fill the LCD main box */
${P} #sp16-preview-lcd-main[data-screen="list"]{overflow:hidden}
${P} #sp16-preview-project-open-list,${P} #sp16-preview-arranger-screen,${P} #sp16-preview-scene-screen,${P} #sp16-preview-folders-screen,${P} #sp16-preview-favorites-screen,${P} #sp16-preview-folders-unavailable-screen,${P} #sp16-preview-vox-shell{top:0;bottom:0;height:auto;gap:4px}
${P} #sp16-preview-lcd-glass[data-screen="list"]:has(#sp16-preview-soft-keys) #sp16-preview-arranger-screen{bottom:36px}
${P} #sp16-preview-lcd-glass[data-screen="list"] #sp16-preview-soft-keys{left:6px;right:6px;top:auto;bottom:6px;height:24px}
${P} #sp16-preview-lcd-glass[data-screen="list"] #sp16-preview-soft-keys .sp16-soft{font-size:11px}
${P} #sp16-preview-lcd-main .sp16-lcd-btn{height:44px;padding:0 8px;font-size:11px;letter-spacing:.03em;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;box-sizing:border-box}
${P} #sp16-preview-lcd-main .sp16-chip{height:28px;padding:0 4px;font-size:11px;letter-spacing:0;box-sizing:border-box}
${P} #sp16-preview-lcd-main .sp16-cap{font-size:11px}

/* rows shared by PROJECT, FAVORITES and VOX: one row = ${R}px, three small buttons, then the name cells */
${P} .sp16-browser-item{box-sizing:border-box;height:${R}px;border-bottom:1px solid #26282d}
${P} #sp16-preview-lcd-main .sp16-row-cell,${P} #sp16-preview-lcd-main .sp16-row-spacer{width:${R}px;font-size:13px}
${P} #sp16-preview-lcd-main .sp16-row-slot i{width:12px;height:12px}
${P} #sp16-preview-browser-empty,${P} #sp16-preview-arranger-empty,${P} #sp16-preview-favorites-empty{font-size:11px}

/* a classic list screen drawn inside the EMBER body fills it */
${P} #sp16-ember-body #sp16-preview-lcd-main{display:flex;flex-direction:column;height:100%;min-height:0}
/* PROJECT: filter and sort chips wrap; rows keep mark, name, score and BPM (the SONGS, ARR and date columns are dropped) */
${P} #sp16-preview-load-controls{height:auto;flex-wrap:wrap;gap:4px}
${P} #sp16-preview-load-controls .sp16-chip-gap{display:none}
${P} #sp16-preview-browser-list{gap:0}
${P} .sp16-browser-row{grid-template-columns:10px minmax(0,1fr) 38px 30px;gap:6px;padding:0 6px;font-size:11px;box-sizing:border-box}
${P} .sp16-browser-row>:nth-child(3),${P} .sp16-browser-row>:nth-child(6),${P} .sp16-browser-row>:nth-child(7),${P} .sp16-browser-row>:nth-child(8){display:none}
${P} .sp16-browser-row span{min-width:0;text-overflow:ellipsis;white-space:nowrap}
${P} .sp16-score{height:18px;line-height:18px;padding-left:3px;font-size:11px}
${P} #sp16-preview-forget-key{height:32px;padding:0 10px;font-size:11px}
${P} #sp16-preview-project-open-bar{height:auto;flex-wrap:wrap;align-content:flex-start;gap:4px;padding-top:4px}
${P} #sp16-preview-project-open-name{display:none}
${P} #sp16-preview-open-confirm{order:-1;flex:0 0 100%;height:14px;line-height:14px;font-size:11px;letter-spacing:.03em;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
${P} #sp16-preview-project-open-bar #sp16-preview-load-count{display:none}
${P} #sp16-preview-project-open-bar .sp16-lcd-btn{flex:1 1 0;min-width:0;height:40px;padding:0 2px}

/* ARRANGER: NO., SCENE, PATTERN, REPEAT, BPM (the SECTION column is dropped) */
${P} #sp16-preview-arranger-top{height:auto;flex-wrap:wrap;gap:4px}
${P} #sp16-preview-arranger-top .sp16-lcd-btn{height:36px}
${P} #sp16-preview-arranger-auto-info{flex:1 1 100%;font-size:11px;letter-spacing:.04em;overflow:hidden;text-overflow:ellipsis}
${P} .sp16-arr-cols,${P} .sp16-arr-row,${P} .sp16-arr-cols[data-sec="1"],${P} .sp16-arr-row[data-sec="1"]{grid-template-columns:12px 22px minmax(0,1fr) 52px 48px 40px;gap:4px;padding:0 6px;font-size:11px;letter-spacing:0;box-sizing:border-box}
${P} .sp16-arr-cols>:nth-child(7),${P} .sp16-arr-row>:nth-child(7){display:none}
${P} .sp16-arr-cols{height:18px;font-size:11px}
${P} .sp16-arr-cols span{min-width:0;overflow:hidden;text-overflow:ellipsis}
${P} .sp16-arr-row{height:${R}px}
${P} .sp16-arr-row span{min-width:0;text-overflow:ellipsis;white-space:nowrap}
${P} #sp16-preview-arranger-list{gap:0}
${P} #sp16-preview-arranger-bank-note,${P} #sp16-preview-arranger-end{font-size:11px;line-height:14px;padding:4px 6px;white-space:normal}
${P} #sp16-arr-edit-row .sp16-soft{height:32px;padding:0 8px;font-size:11px;letter-spacing:.02em}

/* SCENE select: 2 x 8 cells, the hint wraps */
${P} #sp16-preview-scene-screen-grid{grid-template-rows:repeat(8,minmax(0,1fr));gap:3px 6px}
${P} .sp16-scene-cell{gap:6px;padding:0 6px;font-size:11px;overflow:hidden}
${P} .sp16-scene-cell>span:last-child{min-width:0;overflow:hidden;text-overflow:ellipsis}
${P} .sp16-scene-no{flex:none;min-width:22px;height:16px;font-size:11px}
${P} #sp16-preview-scene-screen-hint{height:auto;font-size:11px;line-height:14px;letter-spacing:.04em;white-space:normal}

/* FOLDERS: folder list left, 16 slots right; the VOCAL STEMS caption is dropped, the buttons wrap */
${P} #sp16-preview-folders-main{flex:1 1 0;height:auto;min-height:0;gap:6px}
${P} #sp16-preview-folder-list-panel{flex:0 0 44%;width:auto;min-width:0;gap:4px}
${P} #sp16-preview-folder-slots-panel{gap:4px}
${P} #sp16-preview-folders-vox-row>span:nth-child(2){display:none}
${P} #sp16-preview-folders-vox-row,${P} #sp16-preview-folders-favorites-row{height:28px}
${P} .sp16-folder-row{box-sizing:border-box;height:32px;padding:0 6px;gap:4px;font-size:11px}
${P} .sp16-folder-row span{min-width:0;text-overflow:ellipsis;white-space:nowrap}
${P} #sp16-preview-folder-list{gap:0}
${P} #sp16-preview-folder-name-input{height:28px;font-size:16px;text-transform:uppercase}
${P} #sp16-preview-folder-actions,${P} #sp16-preview-folder-slot-actions{height:auto;flex-wrap:wrap;gap:4px}
${P} #sp16-preview-folder-actions{flex-wrap:nowrap}
${P} #sp16-preview-folder-actions .sp16-lcd-btn{flex:1 1 0;min-width:0;height:28px;padding:0 1px;letter-spacing:0;font-size:11px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
${P} #sp16-preview-folder-slot-actions .sp16-lcd-btn{flex:1 1 0;min-width:0;height:32px;padding:0 2px;letter-spacing:0}
${P} #sp16-preview-folder-slot-list{grid-template-rows:repeat(8,minmax(0,1fr));gap:3px 4px;min-height:0}
${P} .sp16-slot{padding:0 4px;font-size:11px;box-sizing:border-box}
${P} .sp16-slot[data-peekable="1"]{padding-left:22px}
${P} .sp16-slot-peek{width:20px;font-size:11px}
${P} .sp16-slot span{min-width:0;text-overflow:ellipsis;white-space:nowrap}
${P} #sp16-preview-folder-status{height:auto;font-size:11px;line-height:14px;letter-spacing:.03em}
${P} #sp16-preview-folder-status:empty{display:none}
${P} #sp16-preview-folder-bottom{height:auto;flex-wrap:wrap;align-content:flex-start;gap:4px;padding-top:4px}
${P} #sp16-preview-folder-open,${P} #sp16-preview-folder-export,${P} #sp16-preview-folder-save,${P} #sp16-preview-folder-virtual{flex:1 1 auto;padding:0 6px;letter-spacing:0}
${P} #sp16-preview-folder-progress,${P} #sp16-preview-folder-delete-confirm,${P} #sp16-preview-folder-save-confirm,${P} #sp16-preview-folder-virtual-confirm{flex:1 1 100%;min-width:0;font-size:11px;letter-spacing:.03em;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
${P} #sp16-preview-folder-progress:empty{display:none}
${P} #sp16-preview-folder-bottom .sp16-lcd-btn[id$="-ok"],${P} #sp16-preview-folder-bottom .sp16-lcd-btn[id$="-cancel"]{flex:1 1 0}
${P} #sp16-preview-folders-unavailable-list-panel{width:auto}
${P} #sp16-preview-folders-state{left:8px;right:8px;top:80px;font-size:11px;white-space:normal}

/* FAVORITES: caption, the list, UP and DOWN */
${P} #sp16-preview-favorites-count{height:16px;line-height:16px;font-size:11px;text-overflow:ellipsis}
${P} .sp16-fav-name{font-size:11px;padding:0 6px}
${P} #sp16-preview-favorites-hint{display:none}
${P} #sp16-preview-favorites-bar{height:auto;gap:4px;padding-top:4px}
${P} #sp16-preview-favorites-bar .sp16-lcd-btn{flex:1 1 0;min-width:0}

/* VOX: tabs and chips wrap, the search box takes a line, rows keep name, length and tag */
${P} #sp16-preview-vox-controls{height:auto;flex-wrap:wrap;gap:4px}
${P} #sp16-preview-vox-controls .sp16-chip-gap{display:none}
${P} #sp16-preview-vox-controls .sp16-chip{height:28px;font-size:11px}
${P} #sp16-preview-vox-search{flex:1 1 100%;height:36px;padding:0 8px;font-size:16px;box-sizing:border-box}
${P} #sp16-preview-vox-count{height:auto;font-size:11px;line-height:14px;letter-spacing:.06em;overflow:hidden;text-overflow:ellipsis}
${P} .sp16-vox-row{grid-template-columns:minmax(0,1fr) auto 56px;gap:6px;padding:0 6px;font-size:11px}
${P} .sp16-vox-row [data-col="dim"],${P} .sp16-vox-row [data-col="tag"]{font-size:11px}
${P} .sp16-vox-row span{min-width:0;text-overflow:ellipsis;white-space:nowrap}
${P} .sp16-vox-item .sp16-vox-row>:nth-child(2),${P} .sp16-vox-item .sp16-vox-row>:nth-child(4){display:none}
${P} .sp16-vox-line:not(.sp16-vox-item) .sp16-vox-row>:nth-child(3),${P} .sp16-vox-line:not(.sp16-vox-item) .sp16-vox-row>:nth-child(4){display:none}
${P} #sp16-preview-vox-bar{height:auto;flex-wrap:wrap;gap:4px;padding-top:4px}
${P} #sp16-preview-vox-save-status,${P} #sp16-preview-vox-now{flex:1 1 100%;font-size:11px;letter-spacing:.03em}
${P} #sp16-preview-vox-save{flex:1 1 100%}
${P} #sp16-preview-vox-state{left:8px;right:8px;font-size:11px}
${P} #sp16-preview-vox-unlock-form{width:100%}
/* EMBER OPEN list on the narrowest phones: smaller chips fit two lines and the buttons are shorter, so the list keeps at least 3 rows */
@media (max-width:359px){
${P} #sp16-preview-lcd-glass[data-view="ember"] #sp16-preview-load-controls{gap:2px}
${P} #sp16-preview-lcd-glass[data-view="ember"] #sp16-preview-lcd-main .sp16-chip{height:26px;padding:0 3px;font-size:10px}
${P} #sp16-preview-lcd-glass[data-view="ember"] #sp16-preview-project-open-bar .sp16-lcd-btn{height:36px}
}
`;
