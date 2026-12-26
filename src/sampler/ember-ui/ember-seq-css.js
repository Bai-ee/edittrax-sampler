// SP-16 preview, EMBER view: styles of the SEQUENCE page, the length mode row and the PATTERN LENGTH pop-up. Same palette and 4px grid as ember-css.js.
export const EMBER_SEQ_CSS = `
#sp16-ember-header-position{text-align:left;align-items:flex-start}
#sp16-ember-mode-row{flex:none;height:16px;padding:0 8px;display:flex;align-items:center;background:#22252a;border-bottom:1px solid #34373d;font-size:8px;font-weight:700;letter-spacing:.08em;color:#ffd24a;white-space:nowrap;overflow:hidden}
#sp16-ember-mode-text{min-width:0;overflow:hidden;text-overflow:ellipsis}
#sp16-ember-sequence-page{position:absolute;inset:8px;display:flex;flex-direction:column;gap:8px;padding:8px;border:2px solid var(--track,#8d9099);border-radius:2px;overflow:hidden}
#sp16-ember-sequence-top-row{flex:none;display:flex;align-items:center;gap:8px;min-width:0}
#sp16-ember-sequence-plate{flex:1 1 0;min-width:0;display:flex;align-items:center;gap:8px}
#sp16-ember-sequence-plate-no{flex:none;min-width:16px;height:16px;padding:0 4px;display:flex;align-items:center;justify-content:center;border-radius:2px;background:var(--track,#8d9099);color:#0b0c0e;font-size:9px;font-weight:700}
#sp16-ember-sequence-plate-name{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:9px;font-weight:700}
#sp16-ember-sequence-bars{flex:none;display:flex;gap:4px}
.sp16-ember-seq-btn{flex:none;min-width:0;height:20px;padding:0 8px;display:flex;align-items:center;justify-content:center;border:1px solid #484b52;border-radius:2px;background:#1c1e22;font-size:7px;font-weight:700;letter-spacing:.06em;white-space:nowrap;cursor:pointer}
#sp16-ember-screen .sp16-ember-seq-btn[aria-pressed="true"]{background:#e9eaee;border-color:#e9eaee;color:#0e0f11}
.sp16-ember-seq-btn[data-live="0"],.sp16-ember-seq-btn:disabled{opacity:.7;cursor:default}
#sp16-ember-sequence-steps{flex:1 1 0;min-height:32px;display:grid;grid-template-columns:repeat(16,minmax(0,1fr));gap:4px}
.sp16-ember-seq-step{min-width:0;padding:4px 0;display:flex;flex-direction:column;align-items:center;justify-content:space-between;border:1px solid #34373d;border-radius:2px;background:#1c1e22;font-size:7px;font-weight:700;color:#8d9099;font-variant-numeric:tabular-nums;cursor:pointer}
.sp16-ember-seq-step i{display:block;width:60%;height:4px;background:#0b0c0d;border:1px solid #34373d}
.sp16-ember-seq-step[data-ev="1"]{color:#fff;border-color:var(--track,#e9eaee)}
.sp16-ember-seq-step[data-ev="1"] i{background:var(--track,#e9eaee);border-color:var(--track,#e9eaee)}
.sp16-ember-seq-step[data-out="1"]{opacity:.7}
.sp16-ember-seq-step[data-focus="1"]{outline:2px solid #fff;outline-offset:-2px}
.sp16-ember-seq-slice{font-size:7px;font-weight:700;line-height:1;color:#ffd24a;white-space:nowrap}
.sp16-ember-seq-step:disabled{opacity:.7;cursor:default}
#sp16-ember-sequence-vel-row{flex:none;display:flex;align-items:center;gap:8px;min-width:0}
#sp16-ember-sequence-vel-lbl{flex:none;font-size:6px;font-weight:700;letter-spacing:.1em;color:#8d9099}
#sp16-ember-sequence-vel-value{flex:1 1 0;min-width:0;text-align:center;font-size:9px;font-weight:700;font-variant-numeric:tabular-nums;white-space:nowrap}
#sp16-ember-sequence-dim-row{flex:none;display:flex;flex-wrap:wrap;gap:4px}
#sp16-ember-length-popup{max-width:320px}
#sp16-ember-length-summary{font-size:9px;letter-spacing:.06em;color:#fff;white-space:nowrap}
#sp16-ember-length-bars-row{display:grid;grid-template-columns:repeat(16,minmax(0,1fr));gap:4px}
.sp16-ember-length-bar{position:relative;min-width:0;height:28px;padding:0;border:1px solid #484b52;border-radius:2px;background:linear-gradient(to right,#e9eaee var(--fill,0%),#0b0c0d var(--fill,0%));cursor:pointer;display:flex;align-items:center;justify-content:center;overflow:hidden}
.sp16-ember-length-bar[data-fill="none"]{background:#0b0c0d}
.sp16-ember-length-bar span{font-size:6px;font-weight:700;color:#8d9099;color:#fff;mix-blend-mode:difference}
#sp16-ember-length-values-row{display:flex;gap:8px}
.sp16-ember-len-stepper{flex:1 1 0;min-width:0;display:flex;align-items:center;gap:4px}
.sp16-ember-len-stepper-lbl{flex:none;font-size:6px;font-weight:700;letter-spacing:.08em;color:#8d9099;white-space:nowrap}
.sp16-ember-len-stepper-val{flex:1 1 0;min-width:16px;text-align:center;font-size:9px;font-weight:700;color:#fff;font-variant-numeric:tabular-nums}
.sp16-ember-len-btn{flex:none;width:20px;height:20px;padding:0;border:1px solid #484b52;border-radius:2px;background:#1c1e22;font-size:9px;font-weight:700;cursor:pointer;display:flex;align-items:center;justify-content:center}
#sp16-ember-screen .sp16-ember-len-ok{color:#0e0f11;flex:none;height:20px;padding:0 20px;align-self:flex-end;border:1px solid #e9eaee;border-radius:2px;background:#e9eaee;color:#0e0f11;font-size:8px;font-weight:700;letter-spacing:.1em;cursor:pointer}
#sp16-ember-screen[data-layout="phone"] .sp16-ember-seq-btn:not([data-live="0"]),#sp16-ember-screen[data-layout="phone"] .sp16-ember-len-btn,#sp16-ember-screen[data-layout="phone"] .sp16-ember-len-ok{min-height:44px;min-width:44px;font-size:9px}
#sp16-ember-screen[data-layout="phone"] .sp16-ember-seq-btn[data-live="0"]{height:24px;font-size:7px}
#sp16-ember-screen[data-layout="phone"] #sp16-ember-sequence-page{overflow:auto}
#sp16-ember-screen[data-layout="phone"] #sp16-ember-sequence-top-row{flex-wrap:wrap}
#sp16-ember-screen[data-layout="phone"] #sp16-ember-sequence-bars{flex:1 1 100%}
#sp16-ember-screen[data-layout="phone"] #sp16-ember-sequence-bars .sp16-ember-seq-btn{flex:1 1 0}
#sp16-ember-screen[data-layout="phone"] #sp16-ember-sequence-steps{flex:none;min-height:0;grid-template-columns:repeat(8,minmax(0,1fr));grid-auto-rows:44px;gap:8px}
#sp16-ember-screen[data-layout="phone"] .sp16-ember-seq-step{padding:4px 0;font-size:9px;touch-action:manipulation}
#sp16-ember-screen[data-layout="phone"] .sp16-ember-seq-step i{height:8px}
#sp16-ember-screen[data-layout="phone"] .sp16-ember-seq-slice{font-size:8px}
#sp16-ember-screen[data-layout="phone"] #sp16-ember-sequence-vel-row{flex-wrap:wrap}
#sp16-ember-screen[data-layout="phone"] #sp16-ember-sequence-vel-value{flex:1 1 0;overflow:hidden;text-overflow:ellipsis}
#sp16-ember-screen[data-layout="phone"] #sp16-ember-length-popup-shell{padding:0}
#sp16-ember-screen[data-layout="phone"] #sp16-ember-length-popup{max-width:none;height:100%;max-height:none}
#sp16-ember-screen[data-layout="phone"] #sp16-ember-length-popup-bar{height:44px;padding:0 0 0 12px}
#sp16-ember-screen[data-layout="phone"] #sp16-ember-length-popup-close{width:44px;height:44px}
#sp16-ember-screen[data-layout="phone"] #sp16-ember-length-popup-title{font-size:9px}
#sp16-ember-screen[data-layout="phone"] .sp16-ember-length-bar{height:12px;cursor:default}
#sp16-ember-screen[data-layout="phone"] .sp16-ember-length-bar span{display:none}
#sp16-ember-screen[data-layout="phone"] #sp16-ember-length-values-row{gap:12px}
#sp16-ember-screen[data-layout="phone"] .sp16-ember-len-stepper{flex-wrap:wrap}
#sp16-ember-screen[data-layout="phone"] .sp16-ember-len-stepper-lbl{flex:1 1 100%;font-size:8px}
#sp16-ember-screen[data-layout="phone"] .sp16-ember-len-stepper-val{font-size:12px}
`;
