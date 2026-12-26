'use client';

// SP-16 preview: the USB keys (WAKE UP, USB STOP, the USB chip of the PROJECT list).
import { useCallback } from 'react';
import { USB_NO_CARD_TEXT, USB_SELECT_TEXT, USB_UNSUPPORTED_TEXT } from './useSp16Usb';
import { USB_ROOT_ID } from './sp16-usb-layout';
import { OSD_LONG_MS, OSD_NORMAL_MS } from './sp16-lcd-consts';

export function useSp16UsbKeys({ usb, osd, setUsbOnly, usbJumpRef, loadItem, setView, setCursor }) {
  // USB (the USB STOP key, and the USB chip of the PROJECT list): connect the user's stick, or eject it when it is on.
  // USB, like the unit: WAKE UP connects the stick (first time: the user picks it once; then one press), scans it and opens its current
  // project so it plays at once; WAKE UP while it is on scans again. USB STOP ejects. The USB chip of the PROJECT list connects, and while
  // the stick is on flips the list between the stick only and everything.
  const usbWake = useCallback(async ({ pick = false } = {}) => {
    if (usb.status !== 'on' && !usb.hasStored && usb.supported) osd(USB_SELECT_TEXT, OSD_LONG_MS);
    const r = usb.status === 'on' && !pick ? { result: 'on', wake: (await usb.rescan()).wake } : await usb.connect({ pick });
    if (r.result === 'on') {
      setUsbOnly(true); usbJumpRef.current = !r.wake; // no project to open: the list lands on the stick's first file
      if (r.wake) {
        loadItem({ ...r.wake, rootId: USB_ROOT_ID });
        osd(`USB ON: ${String(r.wake.name).toUpperCase().slice(0, 40)}`, OSD_NORMAL_MS);
      } else { setView('load'); osd('USB ON: NO PROJECT ON IT YET', OSD_NORMAL_MS); }
    // the PROJECT list carries the USB row with the message
    } else if (r.result === 'nocard' || r.result === 'unsupported') { setView('load'); osd(r.result === 'nocard' ? USB_NO_CARD_TEXT : USB_UNSUPPORTED_TEXT, OSD_LONG_MS); }
  }, [usb, osd, loadItem]);
  const usbStop = useCallback(() => {
    if (usb.status === 'on') { usb.eject(); osd('USB EJECTED: WAKE UP RECONNECTS', OSD_NORMAL_MS); return; }
    usbWake();
  }, [usb, osd, usbWake]);
  const usbPress = useCallback(() => {
    if (usb.status === 'on') { setUsbOnly((v) => !v); setCursor(0); return; }
    usbWake();
  }, [usb.status, usbWake]);
  return { usbWake, usbStop, usbPress };
}
