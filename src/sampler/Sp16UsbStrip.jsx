'use client';

// SP-16 virtual unit, PROJECT list: the USB status row (the user's stick, opened in the browser). Shown while a stick is on, waiting for
// a one-press reconnect, opening, or when there is a USB message (no SP-16 folder, browser not supported). Nothing shows otherwise.
// Its style block also carries the USB chip look, so it is always mounted with the list (the USB STOP key's lit look is in sp16-shell-css.js).
import React from 'react';
import { middleEllipsis } from './sp16-preview-ui';
import { USB_NO_CARD_TEXT } from './useSp16Usb';
import { downloadBytes } from './download-bytes';
import { USB_STRIP_CSS } from './sp16-usb-strip-css.js';
import { libraryWord } from './sp16-edition.js';
export { USB_STRIP_CSS };

/** usb: the useSp16Usb result. */
export default function Sp16UsbStrip({ usb, onConnect }) {
  const { status, info, items, msg } = usb;
  let row = null;
  if (msg) {
    row = (
      <div id="sp16-usb-strip" data-section="sp16-usb" data-tone="msg" role="status">
        <span id="sp16-usb-strip-label">USB</span>
        <span id="sp16-usb-strip-note">{msg}</span>
        {msg === USB_NO_CARD_TEXT && <button id="sp16-usb-strip-pick-again" type="button" className="sp16-lcd-btn"
          onClick={() => onConnect({ pick: true })}>PICK AGAIN</button>}
        <button id="sp16-usb-strip-ok" type="button" className="sp16-lcd-btn" data-quiet={msg === USB_NO_CARD_TEXT ? '1' : undefined}
          onClick={() => usb.setMsg('')}>OK</button>
      </div>
    );
  } else if (status === 'on') {
    row = (
      <div id="sp16-usb-strip" data-section="sp16-usb" data-tone="on" role="status">
        <span id="sp16-usb-strip-label">USB</span>
        <span id="sp16-usb-strip-name">{middleEllipsis(info?.name || 'USB', 22)}</span>
        {info?.ember && <span id="sp16-usb-strip-ember">EMBER</span>}
        <span id="sp16-usb-strip-note">{usb.backup ? `${libraryWord} BACKUP FAILED: DOWNLOAD IT HERE` : `${items.length} FILE${items.length === 1 ? '' : 'S'}, READ ONLY UNTIL SAVE`}</span>
        {usb.backup && <button id="sp16-usb-strip-download" type="button" className="sp16-lcd-btn"
          onClick={() => { downloadBytes(usb.backup.bytes, usb.backup.name, 30000, { rel: 'noopener' }); usb.setBackup(null); }}>DOWNLOAD BACKUP</button>}
        <button id="sp16-usb-strip-eject" type="button" className="sp16-lcd-btn" onClick={usb.eject}>EJECT</button>
        <button id="sp16-usb-strip-forget" type="button" className="sp16-lcd-btn" data-quiet="1" onClick={usb.forget}>FORGET</button>
      </div>
    );
  } else if (status === 'reconnect' || status === 'connecting') {
    row = (
      <div id="sp16-usb-strip" data-section="sp16-usb" data-tone="wait" role="status">
        <span id="sp16-usb-strip-label">USB</span>
        <span id="sp16-usb-strip-note">{status === 'connecting' ? 'SCANNING THE USB' : 'PRESS WAKE UP TO RECONNECT THE USB'}</span>
        {status === 'reconnect' && <button id="sp16-usb-strip-wake" type="button" className="sp16-lcd-btn" onClick={() => onConnect()}>WAKE UP</button>}
        {status === 'reconnect' && <button id="sp16-usb-strip-forget" type="button" className="sp16-lcd-btn" data-quiet="1"
          onClick={usb.forget}>FORGET</button>}
      </div>
    );
  }
  return (
    <>
      <style id="sp16-usb-strip-styles">{USB_STRIP_CSS}</style>
      {row}
    </>
  );
}
