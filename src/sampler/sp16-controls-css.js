// SP-16 preview stylesheet part, the panel controls: knobs, keys, pads, button row, step keys, encoders, view switch and model badge.
// Concatenated by sp16-preview-css.js in cascade order.
import { FONT } from './sp16-css-tokens.js';

export const CONTROLS_CSS = `/* knobs */
.sp16-knob{position:absolute;touch-action:none;cursor:ns-resize}
.sp16-knob-dial{position:absolute;inset:0;border-radius:50%;background:radial-gradient(circle at 34% 24%,rgba(255,255,255,.2) 0%,rgba(255,255,255,0) 30%),radial-gradient(circle at 38% 30%,#4a4c53 0%,#1d1e22 62%,#0c0d0f 100%);box-shadow:0 4px 7px rgba(0,0,0,.65),0 1px 2px rgba(0,0,0,.8),inset 0 1px 0 rgba(255,255,255,.14),inset 0 -2px 3px rgba(0,0,0,.45),0 0 0 2px #0a0a0c}
.sp16-knob[data-ring="1"] .sp16-knob-dial{box-shadow:0 4px 7px rgba(0,0,0,.65),0 1px 2px rgba(0,0,0,.8),inset 0 1px 0 rgba(255,255,255,.14),inset 0 -2px 3px rgba(0,0,0,.45),0 0 0 2px #0a0a0c,0 0 0 3.5px #4b4e55,0 0 0 4.5px #0a0a0c}
.sp16-knob-notch{position:absolute;left:50%;top:6%;width:3px;height:26%;margin-left:-1.5px;border-radius:2px;background:#dcdee3}
.sp16-knob-label{position:absolute;left:50%;transform:translateX(-50%);top:calc(100% + 9px)}
.sp16-knob:focus-visible{outline:2px solid rgba(160,190,255,.85);outline-offset:6px;border-radius:50%}
.sp16-led{position:absolute;width:9px;height:9px;border-radius:50%;background:#3a1212;box-shadow:inset 0 1px 1px rgba(0,0,0,.6),0 0 0 1px rgba(0,0,0,.45)}
.sp16-led[data-on="1"]{background:#ff4a3a;box-shadow:0 0 8px 2px rgba(255,74,58,.75)}
/* keys */
.sp16-key{appearance:none;position:absolute;display:flex;align-items:center;justify-content:center;padding:0;font:700 10.5px/1 ${FONT};letter-spacing:.05em;color:#eceef1;cursor:pointer;touch-action:manipulation;
 border:1px solid transparent;border-radius:3px;background:linear-gradient(180deg,#1d1e22 0%,#0e0e10 55%,#0a0a0c 100%) padding-box,linear-gradient(180deg,#80838b 0%,#43454b 45%,#26282c 100%) border-box;box-shadow:inset 0 1px 0 rgba(255,255,255,.13),inset 0 -2px 3px rgba(0,0,0,.55),0 0 0 1px #040405,0 1px 0 1px rgba(255,255,255,.05),0 3px 4px rgba(0,0,0,.6)}
.sp16-key:active{transform:translateY(1px);box-shadow:inset 0 2px 4px rgba(0,0,0,.7),0 0 0 1px #040405}
.sp16-key[aria-pressed="true"]{background:linear-gradient(180deg,#34363c 0%,#202226 100%) padding-box,linear-gradient(180deg,#9da0a8 0%,#53565c 50%,#33353a 100%) border-box;box-shadow:inset 0 1px 0 rgba(255,255,255,.2),inset 0 -2px 3px rgba(0,0,0,.45),0 0 0 1px #040405,0 0 9px rgba(190,198,215,.22)}
.sp16-key:disabled{opacity:.45;cursor:default}
.sp16-key:focus-visible{outline:2px solid rgba(160,190,255,.85);outline-offset:2px}
.sp16-key-sm{border-radius:5px;font-size:9px;letter-spacing:.06em;background:linear-gradient(180deg,#1b1c1f,#0d0d0f) padding-box,linear-gradient(180deg,#6d7078,#33353a 60%,#222428) border-box}
#sp16-preview-shift-key{background:linear-gradient(180deg,#4a4c52 0%,#33353a 100%) padding-box,linear-gradient(180deg,#8a8d94,#45474d 60%,#2a2c30) border-box;box-shadow:inset 0 1px 0 rgba(255,255,255,.2),inset 0 -2px 3px rgba(0,0,0,.4),0 0 0 1px #040405,0 3px 4px rgba(0,0,0,.6)}
#sp16-preview-rec-key{background:linear-gradient(180deg,#21100f,#0d0707);border-color:rgba(238,59,52,.7);box-shadow:inset 0 0 7px rgba(238,59,52,.3),inset 0 1px 0 rgba(255,150,140,.12),0 0 9px rgba(238,59,52,.4),0 0 0 1px rgba(0,0,0,.6),0 3px 4px rgba(0,0,0,.55)}
#sp16-preview-play-key{background:linear-gradient(180deg,#0f1d12,#070d08);border-color:rgba(55,224,90,.65);box-shadow:inset 0 0 7px rgba(55,224,90,.28),inset 0 1px 0 rgba(150,255,170,.12),0 0 9px rgba(55,224,90,.38),0 0 0 1px rgba(0,0,0,.6),0 3px 4px rgba(0,0,0,.55)}
#sp16-preview-play-key[aria-pressed="true"]{border-color:rgba(70,240,110,.9);box-shadow:inset 0 0 9px rgba(55,224,90,.45),0 0 13px rgba(55,224,90,.6),0 0 0 1px rgba(0,0,0,.6),0 3px 4px rgba(0,0,0,.55)}
#sp16-preview-rec-key[aria-pressed="true"]{border-color:rgba(255,90,80,.9);box-shadow:inset 0 0 9px rgba(238,59,52,.45),0 0 13px rgba(238,59,52,.6),0 0 0 1px rgba(0,0,0,.6),0 3px 4px rgba(0,0,0,.55)}
.sp16-key[data-tone="rec"][aria-pressed="true"],.sp16-key[data-tone="active"][aria-pressed="true"]{border-color:rgba(255,122,108,.7);box-shadow:0 0 12px rgba(255,74,58,.6)}
#sp16-preview-active-key,#sp16-preview-usb-stop-key{border-radius:50%;border:2px solid #20080a;background:radial-gradient(circle at 36% 26%,rgba(255,255,255,.28) 0%,rgba(255,255,255,0) 28%),radial-gradient(circle at 40% 32%,#d8392d,#7e130f 72%);box-shadow:0 0 0 1.5px #0a0a0c,0 0 0 3px #3b3d43,0 0 0 4px #08080a,0 3px 5px 3px rgba(0,0,0,.45),inset 0 -2px 3px rgba(0,0,0,.4)}
#sp16-preview-wake-up-key{border:1px solid transparent;border-radius:2px;background:linear-gradient(180deg,rgba(255,255,255,.05),rgba(0,0,0,.25));box-shadow:inset 0 1px 0 rgba(255,255,255,.1),0 0 0 1px rgba(0,0,0,.55);color:#cfd1d7;font-size:8px;letter-spacing:.04em;white-space:nowrap}
#sp16-preview-power-switch-block{position:absolute;border:2px solid #1d1e21;border-radius:3px;background:#070708;box-shadow:inset 0 0 0 1px #000,0 1px 0 rgba(255,255,255,.06),0 2px 4px rgba(0,0,0,.6)}
#sp16-preview-power-switch-block::before{content:"";position:absolute;left:4px;right:4px;top:4px;height:62%;border-radius:2px;background:linear-gradient(180deg,#4a4c52,#1a1b1e);box-shadow:inset 0 1px 0 rgba(255,255,255,.1)}
#sp16-preview-power-switch-led{position:absolute;left:22%;right:22%;bottom:12%;height:7%;border-radius:2px;background:#4ff06f;box-shadow:0 0 8px 2px rgba(79,240,111,.7)}
#sp16-preview-back-key{border-radius:9px}
#sp16-preview-home-key{border-radius:50%}
.sp16-bar-no{position:absolute;display:flex;align-items:center;justify-content:center;font-size:9px;font-weight:700;letter-spacing:.06em;line-height:1;color:#c9cbd2}
#sp16-preview-usb-stop-key[data-usb="on"]{box-shadow:0 0 0 1.5px #0a0a0c,0 0 0 3px #3b3d43,0 0 0 4px #08080a,0 0 12px 3px rgba(127,208,255,.6)}
#sp16-preview-active-key[aria-pressed="true"]{background:radial-gradient(circle at 36% 26%,rgba(255,255,255,.3) 0%,rgba(255,255,255,0) 28%),radial-gradient(circle at 40% 32%,#ff8a7a,#e1261a 70%);box-shadow:0 0 0 1.5px #0a0a0c,0 0 0 3px #3b3d43,0 0 0 4px #08080a,0 0 16px 4px rgba(255,74,58,.7)}
/* pads */
#sp16-preview-pad-grid{position:absolute;inset:0;pointer-events:none}
.sp16-pad-cell{position:absolute;pointer-events:auto}
.sp16-pad-no{position:absolute;left:1px;top:-13px;font-size:10px;font-weight:700;line-height:1;color:#c9cbd2}
.sp16-pad{position:absolute;inset:0;appearance:none;padding:0;border-radius:11px;border:0;cursor:pointer;touch-action:manipulation;overflow:hidden;
 box-shadow:inset 0 1px 0 rgba(255,255,255,.14),inset 0 0 12px rgba(255,255,255,.12),inset 0 -6px 10px rgba(0,0,0,.25),0 0 0 1px rgba(0,0,0,.55),0 2px 4px rgba(0,0,0,.5),0 0 18px 2px var(--pad-glow,transparent);transition:filter 90ms,box-shadow 90ms,transform 60ms}
.sp16-pad::before{content:"";position:absolute;inset:0;border-radius:inherit;pointer-events:none;background:radial-gradient(ellipse 62% 56% at 50% 46%,rgba(255,255,255,.34) 0%,rgba(255,255,255,.1) 55%,rgba(255,255,255,0) 100%),linear-gradient(180deg,rgba(255,255,255,.18) 0%,rgba(255,255,255,0) 22%)}
.sp16-pad[data-empty="1"]::before{opacity:.25}
.sp16-pad:active{transform:scale(.97)}
.sp16-pad[data-active="1"]{filter:brightness(1.3) saturate(1.1);box-shadow:inset 0 1px 0 rgba(255,255,255,.22),inset 0 0 18px rgba(255,255,255,.22),0 0 0 1px rgba(0,0,0,.55),0 0 30px 6px var(--pad-glow,rgba(255,255,255,.5))}
.sp16-pad[data-empty="1"]{box-shadow:inset 0 1px 0 rgba(255,255,255,.06),inset 0 -6px 10px rgba(0,0,0,.25),0 0 0 1px rgba(0,0,0,.55),0 2px 4px rgba(0,0,0,.5)}
.sp16-pad[data-muted="1"]{opacity:.5}
.sp16-pad:focus-visible{outline:2px solid rgba(160,190,255,.85);outline-offset:3px}
.sp16-pad-mark{position:absolute;right:4px;bottom:4px;height:14px;min-width:14px;padding:0 3px;display:flex;align-items:center;justify-content:center;font-size:9px;font-weight:700;line-height:1;color:#fff;background:rgba(160,20,20,.9);border-radius:3px}
.sp16-pad-mark[data-kind="fail"]{background:rgba(150,95,0,.95)}
/* button row */
#sp16-preview-length-plate{position:absolute;border-radius:3px;border:1px solid #08080a;background:linear-gradient(180deg,#3c3e43,#26272b);box-shadow:inset 0 1px 0 rgba(255,255,255,.12),0 1px 2px rgba(0,0,0,.6);display:flex;align-items:center;justify-content:center}
/* step keys */
.sp16-step-no{position:absolute;display:flex;justify-content:center;align-items:center}
.sp16-step-no span{min-width:16px;height:14px;display:flex;align-items:center;justify-content:center;font-size:9px;font-weight:700;line-height:1;color:#c9cbd2}
.sp16-step-no[data-box="1"] span{border:1px solid rgba(201,203,210,.4);border-radius:2px}
.sp16-step-key{--t:color-mix(in srgb,var(--tint,#7a7d86) 66%,#8e8a80);appearance:none;position:absolute;padding:0;border-radius:9px;cursor:pointer;touch-action:manipulation;overflow:hidden;
 border:1px solid rgba(8,8,10,.9);background:linear-gradient(180deg,rgba(70,72,80,.34) 0%,rgba(14,14,17,.5) 55%,rgba(4,4,6,.62) 100%);box-shadow:inset 0 1px 0 rgba(255,255,255,.16),inset 0 -1px 0 rgba(0,0,0,.55),inset 0 0 7px 1px rgba(0,0,0,.55),0 0 0 1px rgba(0,0,0,.45),0 2px 3px rgba(0,0,0,.6);transition:filter 70ms,box-shadow 90ms}
.sp16-step-key::before{content:"";position:absolute;inset:0;border-radius:inherit;pointer-events:none;background:linear-gradient(180deg,rgba(255,255,255,.2) 0%,rgba(255,255,255,0) 28%)}
.sp16-step-key[data-ev="1"],.sp16-step-key[data-state="dim"]{background:radial-gradient(ellipse 90% 70% at 50% 78%,color-mix(in srgb,var(--t) 88%,#fff) 0%,color-mix(in srgb,var(--t) 70%,transparent) 55%,transparent 100%),linear-gradient(180deg,color-mix(in srgb,var(--t) 52%,rgba(12,12,14,.7)) 0%,color-mix(in srgb,var(--t) 74%,rgba(8,8,10,.6)) 100%);border-color:color-mix(in srgb,var(--t) 38%,#08080a);box-shadow:inset 0 1px 0 rgba(255,255,255,.3),inset 0 -1px 0 rgba(0,0,0,.4),inset 0 0 8px rgba(0,0,0,.35),0 0 0 1px rgba(0,0,0,.4),0 0 9px color-mix(in srgb,var(--t) 42%,transparent),0 2px 3px rgba(0,0,0,.55)}
.sp16-step-key[data-state="dim"]{filter:brightness(.78) saturate(.85)}
.sp16-step-key[data-ev="1"]{filter:brightness(1.12);box-shadow:inset 0 1px 0 rgba(255,255,255,.4),inset 0 -1px 0 rgba(0,0,0,.35),0 0 0 1px rgba(0,0,0,.4),0 0 14px 1px color-mix(in srgb,var(--t) 62%,transparent),0 2px 3px rgba(0,0,0,.55)}
.sp16-step-key[data-out="1"]{opacity:.35}
.sp16-step-key[data-head="1"]{filter:brightness(1.5) saturate(1.1);box-shadow:inset 0 1px 0 rgba(255,255,255,.45),0 0 0 1px rgba(0,0,0,.4),0 0 16px 3px color-mix(in srgb,var(--t) 75%,#fff 25%)}
.sp16-step-key[data-sel="1"]{box-shadow:inset 0 0 0 1px rgba(255,255,255,.12),inset 0 1px 0 rgba(255,255,255,.35),0 0 0 1px rgba(0,0,0,.4),0 0 12px 1px color-mix(in srgb,var(--t) 55%,transparent)}
.sp16-step-key[data-len="1"]{background:linear-gradient(180deg,rgba(235,238,244,.78),rgba(160,165,176,.7));box-shadow:inset 0 1px 0 rgba(255,255,255,.6),0 0 8px rgba(220,226,238,.3),0 0 0 1px rgba(0,0,0,.4)}
.sp16-step-key[data-pending="1"]{outline:2px dashed rgba(235,238,244,.6);outline-offset:-5px;animation:sp16-blink 520ms steps(2,jump-none) infinite}
.sp16-step-key[data-state="off"]{background:linear-gradient(180deg,rgba(60,62,70,.3) 0%,rgba(12,12,15,.5) 55%,rgba(4,4,6,.6) 100%);box-shadow:inset 0 1px 0 rgba(255,255,255,.12),inset 0 -1px 0 rgba(0,0,0,.55),inset 0 0 7px 1px rgba(0,0,0,.55),0 0 0 1px rgba(0,0,0,.45),0 2px 3px rgba(0,0,0,.6)}
@keyframes sp16-blink{50%{opacity:.35}}
.sp16-key[data-lit="1"][aria-pressed="true"]{border-color:var(--key-tint);background:color-mix(in srgb,var(--key-tint) 38%,#0c0c0e);box-shadow:inset 0 0 6px color-mix(in srgb,var(--key-tint) 55%,transparent),0 0 12px color-mix(in srgb,var(--key-tint) 80%,transparent)}
.sp16-step-key:disabled{cursor:default}
.sp16-step-key:focus-visible{outline:2px solid rgba(160,190,255,.85);outline-offset:2px}
.sp16-step-face{position:absolute;inset:0;border-radius:9px;display:flex;align-items:center;justify-content:center;font:700 12px/1 ${FONT};color:#0b0c0e}
.sp16-step-key:not([data-ev="1"]) .sp16-step-face{color:#e9eaee}
.sp16-step-face[data-kind="slice"]{font-size:10px}
.sp16-pad-slice-no{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);padding:4px 8px;border-radius:4px;background:rgba(8,8,10,.58);color:#fff;font:700 12px/1 ${FONT};white-space:nowrap;pointer-events:none}
.sp16-pad[data-slice-cur="1"]{outline:2px solid #fff;outline-offset:-2px}
.sp16-bar-led{position:absolute;border-radius:2px;background:#1d6a30;box-shadow:inset 0 1px 1px rgba(0,0,0,.6),0 0 0 1px rgba(0,0,0,.4)}
.sp16-bar-led[data-tone="blue"]{background:#0e2238}
.sp16-bar-led[data-on="1"]{background:#42ee6b;box-shadow:0 0 8px 2px rgba(66,238,107,.75)}
.sp16-bar-led[data-on="1"][data-tone="blue"]{background:#3da4ff;box-shadow:0 0 8px 2px rgba(61,164,255,.8)}
.sp16-bar-key{appearance:none;position:absolute;padding:0;border-radius:9px;cursor:pointer;touch-action:manipulation;overflow:hidden;font:700 12px/1 ${FONT};color:#06121c;
 border:1px solid rgba(6,18,36,.85);background:radial-gradient(ellipse 85% 65% at 50% 60%,rgba(190,228,255,.95) 0%,rgba(110,184,245,.75) 55%,rgba(60,140,215,.55) 100%),linear-gradient(180deg,#7fc2f4,#2f86c6);opacity:.82;box-shadow:inset 0 1px 0 rgba(255,255,255,.45),inset 0 -1px 0 rgba(0,40,90,.5),inset 0 0 8px rgba(0,30,70,.35),0 0 0 1px rgba(0,0,0,.45),0 2px 3px rgba(0,0,0,.6)}
.sp16-bar-key::before{content:"";position:absolute;inset:0;border-radius:inherit;pointer-events:none;background:linear-gradient(180deg,rgba(255,255,255,.3) 0%,rgba(255,255,255,0) 30%)}
.sp16-bar-key[data-out="1"]{filter:saturate(.4)}
.sp16-bar-key[aria-pressed="true"]{opacity:1;box-shadow:inset 0 1px 0 rgba(255,255,255,.55),inset 0 -1px 0 rgba(0,40,90,.4),0 0 0 1px rgba(0,0,0,.45),0 0 13px rgba(95,180,238,.75)}
.sp16-bar-key:focus-visible{outline:2px solid rgba(160,190,255,.85);outline-offset:2px}
/* encoders */
.sp16-encoder{position:absolute;touch-action:none;cursor:ns-resize;border-radius:50%}
.sp16-encoder-cap{position:absolute;inset:0;border-radius:50%;background:radial-gradient(circle at 34% 24%,rgba(255,255,255,.14) 0%,rgba(255,255,255,0) 32%),repeating-conic-gradient(from 0deg,#1a1b1e 0deg 6deg,#2d2f34 6deg 12deg);box-shadow:0 4px 7px rgba(0,0,0,.65),0 1px 2px rgba(0,0,0,.8),0 0 0 2px #0a0a0c,0 0 0 3px #3d3f45,0 0 0 4px #0a0a0c,inset 0 1px 0 rgba(255,255,255,.14)}
.sp16-encoder-cap::after{content:"";position:absolute;inset:18%;border-radius:50%;background:radial-gradient(circle at 36% 26%,rgba(255,255,255,.16) 0%,rgba(255,255,255,0) 34%),radial-gradient(circle at 40% 30%,#3c3e45,#141518);box-shadow:inset 0 1px 0 rgba(255,255,255,.14),0 1px 2px rgba(0,0,0,.6)}
#sp16-preview-jog .sp16-encoder-cap{box-shadow:0 5px 9px rgba(0,0,0,.65),0 1px 2px rgba(0,0,0,.8),0 0 0 2px #0a0a0c,0 0 0 4px #6a6d74,0 0 0 5px #0a0a0c,inset 0 1px 0 rgba(255,255,255,.14)}
.sp16-encoder-dot{position:absolute;left:50%;top:7%;width:4px;height:4px;margin-left:-2px;border-radius:50%;background:#dcdee3;z-index:1}
.sp16-encoder:focus-visible{outline:2px solid rgba(160,190,255,.85);outline-offset:4px}
#sp16-preview-view-switch{display:flex;flex:none;align-self:center;height:20px;border:1px solid #484b52;border-radius:4px;overflow:hidden;background:#101113}
#sp16-preview-view-switch button{appearance:none;flex:1 1 0;min-width:0;padding:0 8px;border:0;background:transparent;color:#8b8e97;font:700 8px/1 ${FONT};letter-spacing:.12em;cursor:pointer;touch-action:manipulation;white-space:nowrap}
#sp16-preview-view-switch button[aria-pressed="true"]{background:#e9eaee;color:#0e0f11}
#sp16-preview-view-switch button:focus-visible{outline:2px solid #fff;outline-offset:-2px}
#sp16-preview-model-badge{position:absolute;text-align:center;display:flex;flex-direction:column;gap:6px}
#sp16-preview-model-name{font-size:13px;font-weight:700;letter-spacing:.14em;color:#e9eaee}
#sp16-preview-model-line{font-size:8px;font-weight:700;letter-spacing:.16em;color:#8b8e97}`;
