'use client';

// SP-16 virtual unit, USB mode: the user's USB stick on their computer, opened through the browser (File System Access API, Chrome / Edge).
// WAKE UP works like the unit's: the first time the browser needs the user to pick the stick once (browsers cannot list drives); after
// that the stored handle reconnects with one press. The stick is scanned like the unit does (the SP-16 folder up to two levels down, EMBER,
// the project to open on wake). Read-only until SAVE TO USB: connect asks for read access only; a save asks for write access at that moment.
// status: unsupported (Safari, phones) | idle (nothing picked yet) | reconnect (a stored stick needs one press) | connecting | on
import {
  useCallback, useEffect, useMemo, useRef, useState,
} from 'react';
import {
  findCard, listCard, readCardFile, resolvePath, usbRoot, usbSamplePath, usbSupported, wakeProject,
} from './sp16-usb-layout';
import { loadUsbHandle, saveUsbHandle, forgetUsbHandle } from './sp16-usb-store';
import { buildUsbSave, writeUsbSave, stickReader } from './sp16-usb-save';
import { readSp16File } from './sp16-project-reader';
import { unwrapContainer } from './ember/prj/container.mjs';
import { parse as parseTree } from './ember/prj/valuetree.mjs';
import { platformInflate } from './ember/compression.js';

const permission = async (handle, mode, ask) => {
  const fn = ask ? handle?.requestPermission : handle?.queryPermission;
  if (typeof fn !== 'function') return 'granted'; // handles without a permission model (origin-private folders) are always ours
  try { return await fn.call(handle, { mode }); } catch { return 'denied'; }
};

export const USB_UNSUPPORTED_TEXT = 'USB NEEDS CHROME OR EDGE ON A COMPUTER';
export const USB_NO_CARD_TEXT = 'NO SP-16 USB FOUND';
export const USB_SELECT_TEXT = 'SELECT YOUR USB';

/** d: { phone } */
export default function useSp16Usb({ phone }) {
  const supported = !phone && usbSupported();
  const [status, setStatus] = useState(supported ? 'idle' : 'unsupported');
  const [info, setInfo] = useState(null); // { name, ember }
  const [items, setItems] = useState([]);
  const [msg, setMsg] = useState('');
  const [hasStored, setHasStored] = useState(false);
  const [backup, setBackup] = useState(null); // { name, bytes } of a server library backup that failed: offered as a local download
  const rootRef = useRef(null); // the picked folder (permissions live on it)
  const cardRef = useRef(null); // the SP-16 folder inside it
  const storedRef = useRef(null);

  /** projectFilePath of a card-relative project blob (System/data.rsm), or null. */
  const readUnitPath = useCallback(async (path) => {
    const bytes = cardRef.current ? await readCardFile(cardRef.current, path) : null;
    if (!bytes) return null;
    const root = parseTree((await unwrapContainer(bytes, { inflate: platformInflate })).payload);
    const v = root?.props?.find((p) => p.name === 'projectFilePath')?.var?.value;
    return typeof v === 'string' ? v : null;
  }, []);

  /** Scans a picked folder. Resolves { ok:true, wake } or { ok:false } (no SP-16 layout: the message says so). */
  const open = useCallback(async (handle) => {
    setStatus('connecting'); setMsg('');
    const found = await findCard(handle);
    if (!found) { setStatus(storedRef.current ? 'reconnect' : 'idle'); setMsg(USB_NO_CARD_TEXT); return { ok: false }; }
    const listed = await listCard(found.card);
    rootRef.current = handle; cardRef.current = found.card;
    setInfo({ name: handle.name || 'USB', ember: found.ember || listed.ember });
    setItems(listed.items);
    setStatus('on');
    const wake = await wakeProject(found.card, listed.items, readUnitPath).catch(() => null);
    return { ok: true, wake };
  }, [readUnitPath]);

  useEffect(() => { // a stored stick: reconnect silently when the browser still grants read access, else wait for WAKE UP
    if (!supported) { setStatus('unsupported'); return undefined; }
    setStatus((s) => (s === 'unsupported' ? 'idle' : s));
    let alive = true;
    loadUsbHandle().then(async (h) => {
      if (!alive || !h) return;
      storedRef.current = h; setHasStored(true);
      if ((await permission(h, 'read', false)) === 'granted') { if (alive) await open(h); } else if (alive) setStatus('reconnect');
    });
    return () => { alive = false; };
  }, [supported, open]);

  /**
   * WAKE UP / USB press (must run inside the press): a stored stick reconnects with one permission prompt, no picker; otherwise (first use,
   * `pick`, or a stored stick that is gone) the folder picker opens. Resolves { result: 'on'|'cancel'|'nocard'|'unsupported', wake, first }.
   */
  const connect = useCallback(async ({ pick = false } = {}) => {
    if (!supported) { setMsg(USB_UNSUPPORTED_TEXT); return { result: 'unsupported' }; }
    if (storedRef.current && !pick) {
      if ((await permission(storedRef.current, 'read', true)) === 'granted') {
        const r = await open(storedRef.current);
        if (r.ok) return { result: 'on', wake: r.wake };
      }
    }
    const first = !storedRef.current;
    if (first) setMsg(USB_SELECT_TEXT);
    let handle;
    try { handle = await window.showDirectoryPicker({ id: 'sp16-usb', mode: 'read' }); } catch { setMsg(first ? USB_SELECT_TEXT : ''); return { result: 'cancel' }; }
    const r = await open(handle);
    if (!r.ok) return { result: 'nocard' };
    storedRef.current = handle; setHasStored(true); saveUsbHandle(handle);
    return { result: 'on', wake: r.wake, first };
  }, [supported, open]);

  /** Scan again (WAKE UP while on): fresh list and the wake project. */
  const rescan = useCallback(async () => (rootRef.current ? open(rootRef.current) : { ok: false }), [open]);

  /** EJECT: the session lets go of the stick (the stored handle stays for a one-press reconnect). */
  const eject = useCallback(() => {
    rootRef.current = null; cardRef.current = null;
    setItems([]); setInfo(null); setMsg('');
    setStatus(storedRef.current ? 'reconnect' : 'idle');
  }, []);
  /** FORGET: eject and drop the stored handle. Nothing on the stick is touched. */
  const forget = useCallback(async () => {
    storedRef.current = null; setHasStored(false);
    await forgetUsbHandle();
    rootRef.current = null; cardRef.current = null;
    setItems([]); setInfo(null); setMsg('');
    setStatus(supported ? 'idle' : 'unsupported');
  }, [supported]);

  const refresh = useCallback(async () => {
    if (!cardRef.current) return;
    setItems((await listCard(cardRef.current)).items);
  }, []);

  const readFile = useCallback((path) => (cardRef.current ? readCardFile(cardRef.current, path) : Promise.resolve(null)), []);
  /** Sample bytes from the stick's Samples/ ($Int0 / $Ext0 refs), or null. */
  const readSample = useCallback(async (ref) => {
    const p = usbSamplePath(ref);
    return p && cardRef.current ? readCardFile(cardRef.current, p) : null;
  }, []);

  /**
   * SAVE TO USB: write access is asked first (inside the press), then the build, the sample copies, the "-vN.prj" write (a failed write
   * removes what the save created) and the read-back parse.
   * a: { readPath, sourceName, saveDir, saveName, ops, tempo, librarySample(ref), onProgress(frac, text) }.
   * Resolves { file, path, copied, skipped, missing, unverified, bytes, stick }; throws UsbSaveError & co.
   */
  const save = useCallback(async ({
    readPath, sourceName, saveDir, saveName, ops, tempo, librarySample, onProgress = () => {},
  }) => {
    const root = rootRef.current;
    const card = cardRef.current;
    if (!root || !card) throw Object.assign(new Error('USB NOT CONNECTED'), { code: 'SOURCE_GONE' });
    if ((await permission(root, 'readwrite', true)) !== 'granted') throw Object.assign(new Error('write not allowed'), { name: 'NotAllowedError' });
    onProgress(0.05, 'SAVING 5%');
    const source = await readCardFile(card, readPath);
    if (!source) throw Object.assign(new Error('source gone'), { code: 'SOURCE_GONE' });
    const built = await buildUsbSave({
      name: sourceName, source, ops, tempo, stick: stickReader(card), readSample: librarySample, sampleFolder: undefined, onProgress,
    });
    const verify = async (bytes, file) => { // inside the save: a project that does not parse back is rolled back with the samples
      const parsed = await readSp16File(bytes, file);
      if (!parsed?.scenes?.length) throw Object.assign(new Error('saved file does not read back'), { code: 'VERIFY' });
    };
    const res = await writeUsbSave(card, { dir: saveDir, baseName: saveName }, built, { onProgress, verify });
    await refresh();
    return {
      ...res, missing: built.missing, unverified: built.unverified, bytes: built.bytes, stick: info?.name || root.name || 'USB',
    };
  }, [refresh, info]);

  const hasSample = useCallback(async (ref) => {
    const p = usbSamplePath(ref);
    return !!(p && cardRef.current && (await resolvePath(cardRef.current, p)));
  }, []);

  const root = useMemo(() => (status === 'on' ? usbRoot(items) : null), [status, items]);
  // one object per change of its parts (Sp16Preview lists `usb` in callbacks and memos)
  return useMemo(() => ({
    status, info, items, msg, setMsg, root, connect, rescan, eject, forget, refresh, readFile, readSample, hasSample, save, supported,
      hasStored, backup, setBackup,
  }), [status, info, items, msg, root, connect, rescan, eject, forget, refresh, readFile, readSample, hasSample, save, supported, hasStored,
    backup]);
}
