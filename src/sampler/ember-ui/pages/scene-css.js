// SP-16 preview, EMBER view: styles of the SCENE MANAGER page and the BPM, SCENE and PATTERN pop-ups. 4px spacing grid (4 / 8 / 12 / 16 / 20).
// Desktop is drawn on the 512 x 309 glass; phone (data-layout="phone") reflows at 1:1 with 44px touch targets.
export const SCENE_CSS = `
#sp16-ember-scene-manager{position:absolute;inset:0;display:flex;gap:8px;padding:8px}
#sp16-ember-scene-manager-side{flex:none;width:72px;display:flex;flex-direction:column;gap:4px}
.sp16-ember-sm-btn{flex:none;height:20px;padding:0 4px;display:flex;align-items:center;justify-content:center;border:1px solid #484b52;border-radius:2px;background:#1c1e22;font-size:7px;font-weight:700;letter-spacing:.06em;cursor:pointer;white-space:nowrap}
.sp16-ember-sm-btn[aria-pressed="true"]{background:#e9eaee;color:#0e0f11;border-color:#e9eaee}
.sp16-ember-sm-btn[data-live="0"]{opacity:.7;cursor:default}
.sp16-ember-sm-btn:disabled{opacity:.7;cursor:default}
#sp16-ember-scene-manager-main{flex:1 1 0;min-width:0;display:flex;flex-direction:column;gap:4px;overflow:hidden}
.sp16-ember-sm-head{flex:none;height:12px;display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:7px;font-weight:700;letter-spacing:.08em;color:#8d9099;white-space:nowrap;min-width:0}
.sp16-ember-sm-head button{height:12px;padding:0;border:0;background:transparent;font-size:7px;font-weight:700;letter-spacing:.08em;color:#b8bbc3;cursor:pointer;white-space:nowrap}
.sp16-ember-sm-head span{min-width:0;overflow:hidden;text-overflow:ellipsis}
.sp16-ember-sm-grid{flex:none;display:grid;grid-template-columns:repeat(16,minmax(0,1fr));gap:4px}
.sp16-ember-sm-cell{position:relative;height:28px;min-width:0;padding:0;display:flex;flex-direction:column;align-items:center;justify-content:flex-end;gap:4px;border:1px solid #3a3d44;border-radius:2px;background:#1f2125;font-size:8px;font-weight:700;color:#e4e6ea;font-variant-numeric:tabular-nums;cursor:pointer;overflow:hidden}
.sp16-ember-sm-cell[data-exists="0"]{color:#8d9099;background:#17191c;cursor:default}
.sp16-ember-sm-cell[data-selected="1"]{background:#e9eaee;color:#0e0f11;border-color:#e9eaee}
.sp16-ember-sm-cell[data-focus="1"]{outline:2px solid #fff;outline-offset:-2px}
.sp16-ember-sm-cell[data-playing="1"] .sp16-ember-sm-lamp{background:#42ee6b;border-color:#42ee6b}
.sp16-ember-sm-lamp{position:absolute;top:4px;left:50%;width:8px;height:4px;margin-left:-4px;border:1px solid #484b52;background:#0b0c0d}
.sp16-ember-sm-cell[data-exists="1"] .sp16-ember-sm-lamp{border-color:#8d9099}
.sp16-ember-sm-tag{font-size:6px;line-height:8px;letter-spacing:.04em}
.sp16-ember-sm-cell>span:last-child{padding-bottom:4px}
#sp16-ember-scene-manager-follow{flex:none;min-height:12px;font-size:7px;font-weight:700;letter-spacing:.06em;color:#ffd24a;white-space:normal;line-height:8px}
#sp16-ember-scene-manager-actions{flex:none;display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:4px}
#sp16-ember-scene-manager-actions .sp16-ember-sm-btn{min-width:0;padding:0 4px}
#sp16-ember-scene-manager-status{flex:none;min-height:8px;font-size:6px;font-weight:700;letter-spacing:.06em;color:#8d9099;white-space:normal;line-height:8px}
.sp16-ember-pop-row{display:flex;gap:4px;flex-wrap:wrap;align-items:stretch}
.sp16-ember-pop-btn{flex:1 1 0;min-width:0;height:24px;padding:0 8px;display:flex;align-items:center;justify-content:center;border:1px solid #484b52;border-radius:2px;background:#1c1e22;font-size:8px;font-weight:700;letter-spacing:.06em;cursor:pointer;white-space:nowrap;color:#f1f2f4}
.sp16-ember-pop-btn[aria-pressed="true"]{background:#e9eaee;color:#0e0f11;border-color:#e9eaee}
.sp16-ember-pop-btn[data-live="0"]{opacity:.7;cursor:default}
.sp16-ember-pop-btn:disabled{opacity:.7;cursor:default}
#sp16-ember-bpm-value{padding:8px;display:flex;align-items:center;justify-content:center;border:1px solid #484b52;border-radius:2px;background:#0b0c0d;font-size:20px;line-height:20px;font-weight:700;letter-spacing:.04em;color:#fff;font-variant-numeric:tabular-nums}
#sp16-ember-bpm-note{font-size:7px;line-height:8px;letter-spacing:.06em;color:#8d9099;white-space:normal}
.sp16-ember-pop-grid{display:grid;grid-template-columns:repeat(8,minmax(0,1fr));gap:4px}
.sp16-ember-pop-grid .sp16-ember-sm-cell{height:28px}
#sp16-ember-screen[data-layout="phone"] #sp16-ember-scene-manager{flex-direction:column;overflow-y:auto;overflow-x:hidden}
#sp16-ember-screen[data-layout="phone"] #sp16-ember-scene-manager-side{width:auto;flex-direction:row;flex-wrap:wrap}
#sp16-ember-screen[data-layout="phone"] #sp16-ember-scene-manager-main{flex:none;overflow:visible}
#sp16-ember-screen[data-layout="phone"] .sp16-ember-sm-btn{flex:1 1 0;height:44px;font-size:9px}
#sp16-ember-screen[data-layout="phone"] .sp16-ember-sm-head{height:44px;font-size:9px}
#sp16-ember-screen[data-layout="phone"] .sp16-ember-sm-head button{height:44px;font-size:9px;padding:0 8px}
#sp16-ember-screen[data-layout="phone"] .sp16-ember-sm-grid{grid-template-columns:repeat(4,minmax(0,1fr))}
#sp16-ember-screen[data-layout="phone"] .sp16-ember-sm-cell{height:44px;font-size:11px}
#sp16-ember-screen[data-layout="phone"] .sp16-ember-sm-tag{font-size:8px;line-height:10px}
#sp16-ember-screen[data-layout="phone"] #sp16-ember-scene-manager-follow{font-size:9px;line-height:12px}
#sp16-ember-screen[data-layout="phone"] #sp16-ember-scene-manager-actions{grid-template-columns:repeat(2,minmax(0,1fr))}
#sp16-ember-screen[data-layout="phone"] #sp16-ember-scene-manager-status{font-size:8px;line-height:12px}
#sp16-ember-screen[data-layout="phone"] .sp16-ember-pop-btn{height:44px;font-size:10px}
#sp16-ember-screen[data-layout="phone"] .sp16-ember-pop-grid{grid-template-columns:repeat(4,minmax(0,1fr))}
#sp16-ember-screen[data-layout="phone"] .sp16-ember-pop-grid .sp16-ember-sm-cell{height:44px;font-size:11px}
#sp16-ember-screen[data-layout="phone"] #sp16-ember-bpm-value{font-size:28px;line-height:28px}
#sp16-ember-screen[data-layout="phone"] #sp16-ember-bpm-note{font-size:9px;line-height:12px}
#sp16-ember-screen[data-layout="phone"] .sp16-ember-popup-x{height:44px;width:44px}
`;
