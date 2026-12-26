// SP-16 boot sequence stylesheet (injected by Sp16Boot only while the sequence is active). Composite-only animation: opacity, filter, transform.
// Dim model: the unit stays visible but dark. Cascade targets (pads, keys, step / bar keys) are dimmed with a filter and each
// one gets a CSS animation (set by Sp16Boot as data-boot-fx + --boot-delay) from dim, to a short bright flash, to its own live look.
// Everything else (unit face, captions, frames) is dimmed with the same filter and fades in together at READY.

const DIM = 'brightness(.42) saturate(.5)';
const FLASH = 'brightness(1.9) saturate(1.2)';

// Elements the cascade lights one by one (also what Sp16Boot stamps): real buttons, keys and pads only.
export const CASCADE_TARGETS = '.sp16-pad,.sp16-key,.sp16-step-key,.sp16-bar-key';
// Analog dials (knobs, encoders) are dimmed with the unit and settle with it at READY, but never get the light flash.
export const DIAL_TARGETS = '.sp16-knob,.sp16-encoder';
const T = CASCADE_TARGETS;
const D = `${T},${DIAL_TARGETS}`;
const BOXES = '.sp16-group,#sp16-preview-model-badge,#sp16-preview-power-switch-block'; // containers dimmed as a whole
const LEAVES = '.sp16-cap,.sp16-pad-no,.sp16-step-no,.sp16-bar-no,.sp16-bar-led,#sp16-preview-over-led,#sp16-preview-usb-link,#sp16-preview-filter-divider';
const S = '#sp16-preview-shell[data-boot="on"]';
const R = '#sp16-preview-shell[data-boot="ready"]';
const UNIT = '#sp16-preview-unit';
const UNIT_SHADOW = 'inset 0 1px 0 rgba(255,255,255,.07),inset 0 -2px 6px rgba(0,0,0,.6),inset 0 0 22px rgba(0,0,0,.35),0 18px 40px rgba(0,0,0,.55)';

export const BOOT_FONT_FAMILY = '"SP16 Barlow", "Helvetica Neue", Arial, sans-serif';

export const BOOT_CSS = `
@font-face{font-family:"SP16 Barlow";src:url("/fonts/barlow-latin-500-normal.woff2") format("woff2");font-weight:500;font-style:normal;font-display:swap}
@keyframes sp16-boot-lit{0%{filter:${DIM}}12%{filter:${FLASH}}48%{filter:${FLASH}}}

/* off: the whole unit is dark but readable */
${S} ${UNIT}{box-shadow:inset 0 0 0 999px rgba(0,0,0,.5),${UNIT_SHADOW}}
${S} ${UNIT}::before{filter:${DIM}}
${S} :is(${D}):not([data-boot-fx]){filter:${DIM}}
${S} :is(${BOXES}){filter:${DIM}}
${S} :is(${LEAVES}):not(:is(${D},${BOXES}) *){filter:${DIM}}
${S} [data-boot-fx]{animation:sp16-boot-lit 260ms var(--boot-delay,0ms) backwards}

/* ready: everything settles to its live look */
${R} ${UNIT}{box-shadow:inset 0 0 0 999px rgba(0,0,0,0),${UNIT_SHADOW};transition:box-shadow 300ms ease-out}
${R} ${UNIT}::before{transition:filter 300ms ease-out}
${R} :is(${D},${BOXES},${LEAVES}){transition:filter 300ms ease-out !important}

/* LCD overlay */
#sp16-boot-overlay{position:absolute;inset:8px;z-index:6;border-radius:6px;overflow:hidden;pointer-events:none;opacity:1;transition:opacity 300ms ease-out;font-family:${BOOT_FONT_FAMILY};font-weight:500;color:#efe9e2;
 background:radial-gradient(110% 90% at 50% 40%,#1c1915 0%,#0b0b0a 70%) #0b0b0a;--boot-s:.55;--boot-k:1}
#sp16-boot-overlay[data-phase="fade"]{opacity:0}
#sp16-boot-overlay[data-fade="fast"]{transition-duration:200ms}
#sp16-boot-overlay[data-reduced="1"]{transition-duration:300ms}
#sp16-boot-stage{position:absolute;top:0;left:calc(50% - 400px * var(--boot-s));width:800px;height:480px;transform-origin:0 0;transform:scale(var(--boot-s));display:flex;flex-direction:column;align-items:center;padding-top:calc(74px - 10px * var(--boot-k))}
#sp16-boot-brand-row{flex:none;height:200px;display:flex;align-items:center;justify-content:center}
#sp16-boot-edittrax-logo{flex:none;width:224px;height:200px;display:block;animation:sp16-boot-logo-in 500ms cubic-bezier(.2,.8,.2,1) 250ms backwards}
@keyframes sp16-boot-logo-in{from{opacity:0;transform:scale(.92)}to{opacity:1;transform:none}}
#sp16-boot-sub{margin-top:30px;font-size:calc(22px * var(--boot-k));line-height:1;letter-spacing:.28em;padding-left:.28em;color:#a59e98;white-space:nowrap}
#sp16-boot-small-print{margin-top:14px;font-size:calc(18px * var(--boot-k));line-height:1.2;color:#7d7570;text-align:center}
#sp16-boot-status{margin-top:26px;display:grid;font-size:calc(20px * var(--boot-k));line-height:1.1;color:#ddd6cf;text-align:center}
#sp16-boot-status span{grid-area:1 / 1;transition:opacity 120ms linear}
#sp16-boot-status-ready{opacity:0}
#sp16-boot-overlay[data-status="ready"] #sp16-boot-status-loading{opacity:0}
#sp16-boot-overlay[data-status="ready"] #sp16-boot-status-ready{opacity:1}
#sp16-boot-bar{margin-top:8px;width:200px;height:3px;background:#3a2e27;overflow:hidden;flex:none}
#sp16-boot-bar-fill{width:100%;height:3px;background:#d4a94f;transform-origin:0 50%;transform:scaleX(0);transition:transform 140ms linear;will-change:transform}
#sp16-boot-footer{position:absolute;left:18px;right:18px;bottom:14px;display:flex;flex-wrap:wrap;justify-content:space-between;gap:2px 24px;font-size:calc(18px * var(--boot-k));line-height:1.1;color:#7d7570}
#sp16-boot-footer-build{margin-left:auto}

/* phone: laid out natively, 11px minimum */
#sp16-boot-overlay[data-layout="phone"]{--boot-s:1;--boot-k:1}
#sp16-boot-overlay[data-layout="phone"] #sp16-boot-stage{inset:0;left:0;width:auto;height:auto;transform:none;padding:10px 12px 8px;justify-content:center}
#sp16-boot-overlay[data-layout="phone"] #sp16-boot-brand-row{height:120px}
#sp16-boot-overlay[data-layout="phone"] #sp16-boot-edittrax-logo{width:135px;height:120px}
#sp16-boot-overlay[data-layout="phone"] #sp16-boot-sub{margin-top:14px;font-size:11px;letter-spacing:.24em;padding-left:.24em;white-space:normal;text-align:center}
#sp16-boot-overlay[data-layout="phone"] #sp16-boot-small-print{margin-top:8px;font-size:11px;line-height:1.25}
#sp16-boot-overlay[data-layout="phone"] #sp16-boot-status{margin-top:14px;font-size:12px}
#sp16-boot-overlay[data-layout="phone"] #sp16-boot-bar{margin-top:6px}
#sp16-boot-overlay[data-layout="phone"] #sp16-boot-footer{position:static;margin-top:14px;flex-direction:column;align-items:center;text-align:center;gap:2px;font-size:11px;line-height:1.25}
#sp16-boot-overlay[data-layout="phone"] #sp16-boot-footer-build{margin-left:0}

@media (prefers-reduced-motion:reduce){
 ${S} [data-boot-fx]{animation:none}
 #sp16-boot-edittrax-logo{animation:none}
 #sp16-boot-bar-fill{transition:none}
}
`;
