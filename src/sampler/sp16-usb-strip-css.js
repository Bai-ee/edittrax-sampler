// SP-16 preview: the stylesheet of the PROJECT list USB status row. Injected by Sp16UsbStrip.
import { PHONE as P } from './sp16-css-tokens.js';

export const USB_STRIP_CSS = `
#sp16-usb-strip{flex:none;height:17px;display:flex;align-items:center;gap:5px;padding:0 2px;border:1px solid #34373d;border-radius:2px;color:#c9ccd3;font-size:7px;letter-spacing:.08em;white-space:nowrap;overflow:hidden}
#sp16-usb-strip-label{color:#0e0f11;background:#7fd0ff;padding:1px 3px;border-radius:2px;font-weight:700}
#sp16-usb-strip-name{min-width:0;overflow:hidden;text-overflow:ellipsis}
#sp16-usb-strip-ember{color:#ffb36b}
#sp16-usb-strip-note{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;color:#9a9ea7}
#sp16-usb-strip[data-tone="msg"] #sp16-usb-strip-note{color:#ffd24a}
#sp16-usb-strip .sp16-lcd-btn{height:13px;padding:0 5px;font-size:6.5px}
#sp16-preview-load-usb[aria-pressed="true"]{background:#7fd0ff;border-color:#7fd0ff;color:#0e0f11}
.sp16-usb-tag{color:#7fd0ff}
${P} #sp16-usb-strip{height:44px;gap:6px;font-size:11px;letter-spacing:.03em;padding:0 4px}
${P} #sp16-usb-strip .sp16-lcd-btn{height:44px;padding:0 10px;font-size:11px}
${P} #sp16-usb-strip-note{white-space:normal;line-height:1.2;text-overflow:clip;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical}
${P} #sp16-preview-load-usb{position:relative}
${P} #sp16-preview-load-usb::after{content:"";position:absolute;left:-2px;right:-2px;top:-8px;bottom:-8px}
`;
