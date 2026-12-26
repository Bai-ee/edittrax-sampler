'use client';

// SP-16 preview, OPEN FILE / OPEN FOLDER: opens a project from the user's computer through the in-memory load path. Nothing is uploaded.
// OPEN FILE: a .tpkg (samples inside) plays at once; a .prj whose samples sit on disk asks for OPEN FOLDER, which reads them from the
// picked folder (showDirectoryPicker, else an <input webkitdirectory>) and opens the file again. OPEN FOLDER with no samples wanted
// opens the newest project in the picked folder, reading its samples from the same folder.
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  LOCAL_ROOT_ID, buildLocalSave, fileListDirectory, folderCard, folderProject, folderSampleReader, libraryRefsOf, localFileKind, localSaveName,
} from './sp16-local-open';
import { OSD_LONG_MS } from './sp16-lcd-consts';
import { downloadBytes } from './download-bytes';

const DOWNLOAD_REVOKE_MS = 60000;

export const LOCAL_MISSING_TEXT = 'SAMPLES MISSING: OPEN FOLDER';
export const LOCAL_NOTE_TEXT = 'FILES STAY ON THIS COMPUTER';

/**
 * d: { localRef (the player reads an open local project's samples through it: the folder reader, or null), loadFromMemory, picker
 * (the browser can open a folder picker), osd, fileRef, loadTokenRef (the loader's latest-load token) }. Returns the controls' state and handlers.
 */
export default function useSp16LocalOpen({ localRef, loadFromMemory, picker, osd, fileRef, loadTokenRef }) {
  const lastRef = useRef(null); // { name, bytes } of the open local file while it still wants a folder (opened again when one arrives)
  const idRef = useRef(0);
  const sourceRef = useRef(null); // { name, bytes, reader } of the open local file: SAVE TO FILE rebuilds from it
  const takenRef = useRef(new Set()); // download names SAVE TO FILE used this session (lower case)
  const [needsFolder, setNeedsFolder] = useState(false); // the open local file has samples no picked folder resolved
  const wantsFolder = !!fileRef?.local && needsFolder;

  // Another kind of load (library, USB, preview) replaced the local file: drop its bytes and reader, and ignore a sample check still running.
  const otherLoad = !!fileRef && !fileRef.local;
  useEffect(() => {
    if (!otherLoad) return;
    idRef.current += 1;
    sourceRef.current = null;
    lastRef.current = null;
    localRef.current = null;
    setNeedsFolder(false);
  }, [otherLoad, fileRef, localRef]);

  const openBytes = useCallback((name, bytes, reader) => {
    idRef.current += 1;
    const id = idRef.current;
    loadFromMemory(`local-${id}`, bytes, name, {
      rootId: LOCAL_ROOT_ID,
      local: true,
      onParsed: (parsed) => { // runs before the project reaches the player, only for a file that parsed
        localRef.current = reader;
        sourceRef.current = { name, bytes, reader };
        const token = loadTokenRef?.current; // the loader's token of this load: any later load (library, USB, preview) changes it
        const refs = libraryRefsOf(parsed);
        lastRef.current = refs.length ? { name, bytes } : null;
        const settle = (n) => {
          if (idRef.current !== id || loadTokenRef?.current !== token) return; // a later open, or another kind of load, won
          setNeedsFolder(n > 0);
          if (n) osd(LOCAL_MISSING_TEXT, OSD_LONG_MS);
        };
        if (!reader || !refs.length) { settle(refs.length); return; }
        Promise.all(refs.map((r) => reader.hasSample(r).catch(() => false))).then((has) => settle(has.filter((h) => !h).length));
      },
    });
  }, [localRef, loadFromMemory, osd, loadTokenRef]);

  /** OPEN FILE: the picked file (a File from the input). */
  const openFile = useCallback(async (file) => {
    if (!file) return;
    if (!localFileKind(file.name)) { osd('LOAD FAILED', OSD_LONG_MS); return; }
    let bytes;
    try { bytes = new Uint8Array(await file.arrayBuffer()); } catch { osd('LOAD FAILED', OSD_LONG_MS); return; }
    openBytes(file.name, bytes, null);
  }, [openBytes, osd]);

  /** A picked folder (directory handle, or fileListDirectory of an input): the open file's samples, else a project to open. */
  const openFolder = useCallback(async (root) => {
    if (!root) return;
    const card = await folderCard(root);
    if (wantsFolder && lastRef.current) { openBytes(lastRef.current.name, lastRef.current.bytes, folderSampleReader(root, card)); return; }
    const found = await folderProject(root, card).catch(() => null);
    if (!found) { osd('NO FILES', OSD_LONG_MS); return; }
    openBytes(found.name, found.bytes, folderSampleReader(root, card));
  }, [wantsFolder, openBytes, osd]);

  /** OPEN FOLDER as a button (browsers with the folder picker; must run inside the press). */
  const pressFolder = useCallback(async () => {
    let root;
    try { root = await window.showDirectoryPicker({ id: 'sp16-local', mode: 'read' }); } catch { return; } // cancelled
    await openFolder(root);
  }, [openFolder]);

  /** OPEN FOLDER through <input webkitdirectory> (every other browser). */
  const openFolderFiles = useCallback((files) => (files?.length ? openFolder(fileListDirectory(files)) : undefined), [openFolder]);

  /** SAVE TO FILE: the edited project as a new "<stem>-vN.prj" download (built in the browser, nothing is sent). Throws UsbSaveError. */
  const saveFile = useCallback(async ({ ops, tempo }) => {
    const src = sourceRef.current;
    if (!src) throw new Error('no local file open');
    const built = await buildLocalSave({ name: src.name, source: src.bytes, ops, tempo, reader: src.reader });
    const file = localSaveName(src.name, takenRef.current);
    takenRef.current.add(file.toLowerCase());
    downloadBytes(built.bytes, file, DOWNLOAD_REVOKE_MS);
    return { file, ...built };
  }, []);

  return {
    wantsFolder, picker: !!picker, openFile, pressFolder, openFolderFiles, saveFile,
  };
}
