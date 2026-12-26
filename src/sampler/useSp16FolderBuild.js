'use client';

// SP-16 preview: building, saving, opening and exporting a FAV folder's master package.
import { useCallback, useRef, useState } from 'react';
import {
  BUILD_PROGRESS_START, SAVE_PROGRESS_START, buildProgressFrac, buildProgressNext, buildProgressText, buildReportLines, folderExportName,
  middleEllipsis, saveErrorText, saveProgressNext, saveProgressView,
} from './sp16-preview-ui';
import { downloadBytes } from './download-bytes';
import { fetchLibraryBytes } from './sp16-library-client';
import { saveFolderToSp16 } from './sp16-favorites-client';
import { OSD_LONG_MS } from './sp16-lcd-consts';

export function useSp16FolderBuild({
  favDocRef, buildCacheRef, setFolderMsg, favFolder, setFolderMode, setSaveLines, refreshList, setSaveOff, osd, setFolderVirtualSent, setVirtualOff,
  loadFromMemory,
}) {
  const [building, setBuilding] = useState(null); // { text } while a folder build runs
  const [buildInfo, setBuildInfo] = useState(null); // { folderId, rev, lines } of the last finished build
  const [saving, setSaving] = useState(false); // SAVE TO SP16 running (the server builds and writes the file)
  const [saveProgress, setSaveProgress] = useState(null); // { text, frac } of the running save (the server streams its progress); null when idle
  const buildAbortRef = useRef(null); // AbortController of the running folder build (BACK cancels it)

  // Builds the folder's master package (cached per folder + doc rev, in memory only). Resolves { bytes, name, report, lines } or null.
  const buildFolder = useCallback(async (folder) => {
    if (!folder || buildAbortRef.current) return null;
    const rev = favDocRef.current?.rev ?? 0;
    const hit = buildCacheRef.current.get(folder.id);
    if (hit && hit.rev === rev) { setBuildInfo({ folderId: folder.id, rev, lines: hit.lines }); setFolderMsg(''); return hit; }
    const controller = new AbortController();
    buildAbortRef.current = controller;
    let prog = { ...BUILD_PROGRESS_START, total: folder.items.length };
    setFolderMsg(''); setBuildInfo(null); setBuilding({ text: buildProgressText(prog), frac: buildProgressFrac(prog) });
    try {
      const buildFolderPackage = async () => { throw new Error('NOT IN THIS BUILD'); }; // the FAV folder builder is not in the public build
      const out = await buildFolderPackage(folder, {
        fetchLibraryBytes,
        signal: controller.signal,
        name: folder.name,
        onProgress: (e) => { prog = buildProgressNext(prog,
          e); if (!controller.signal.aborted) setBuilding({ text: buildProgressText(prog), frac: buildProgressFrac(prog) }); },
      });
      const entry = { rev, bytes: out.bytes, name: out.name, report: out.report, lines: buildReportLines(out.report) };
      buildCacheRef.current.set(folder.id, entry);
      setBuildInfo({ folderId: folder.id, rev, lines: entry.lines });
      return entry;
    } catch (err) {
      if (err?.name === 'AbortError') setFolderMsg('BUILD CANCELLED');
      else if (err?.code === 'NO_ITEMS') { setFolderMsg('NO USABLE SONGS'); setBuildInfo({ folderId: folder.id, rev, lines: buildReportLines({ missing: err.missing }) }); } else setFolderMsg(`BUILD FAILED ${String(err?.message || '').toUpperCase().slice(0, 40)}`.trim());
      return null;
    } finally { buildAbortRef.current = null; setBuilding(null); }
  }, []);
  // SAVE TO SP16: the server builds the folder and writes it to the server library FAV EXPORTS folder; nothing travels through the browser.
  const saveFolder = useCallback(async () => {
    const folder = favFolder;
    setFolderMode(null);
    if (!folder?.items?.length) { setFolderMsg('FOLDER EMPTY'); return; }
    setFolderMsg(''); setSaveLines([]); setSaving(true); setSaveProgress(saveProgressView(SAVE_PROGRESS_START));
    let prog = SAVE_PROGRESS_START;
    const onProgress = (e) => { prog = saveProgressNext(prog, e); setSaveProgress(saveProgressView(prog)); };
    let res;
    try { res = await saveFolderToSp16(folder.id, { onProgress }); } catch { res = { status: 0 }; }
    setSaving(false); setSaveProgress(null);
    if (res?.ok) { setSaveLines([`SAVED FAV EXPORTS/${res.file}`, ...buildReportLines(res.report)]); refreshList(true); return; }
    if (res?.status === 404) setSaveOff(true);
    const t = saveErrorText(res);
    setFolderMsg(t); osd(t, OSD_LONG_MS);
  }, [favFolder, osd, refreshList]);
  // TO VIRTUAL: same server-side build, written into the VIRTUAL SP16 folder (the SP-16 plays from there); the server then re-indexes the library.
  const sendFolderToVirtual = useCallback(async () => {
    const folder = favFolder;
    setFolderMode(null);
    if (!folder?.items?.length) { setFolderMsg('FOLDER EMPTY'); return; }
    setFolderMsg(''); setSaveLines([]); setSaving(true); setSaveProgress(saveProgressView(SAVE_PROGRESS_START));
    let prog = SAVE_PROGRESS_START;
    const onProgress = (e) => { prog = saveProgressNext(prog, e); setSaveProgress(saveProgressView(prog)); };
    let res;
    try { res = await saveFolderToSp16(folder.id, { target: 'virtual', onProgress }); } catch { res = { status: 0 }; }
    setSaving(false); setSaveProgress(null);
    if (res?.ok) {
      setSaveLines([`SAVED VIRTUAL SP16/${res.file}`, ...buildReportLines(res.report)]);
      setFolderVirtualSent((n) => n + 1);
      refreshList(true);
      return;
    }
    if (res?.status === 404) setVirtualOff(true);
    const t = saveErrorText(res);
    setFolderMsg(t); osd(t, OSD_LONG_MS);
  }, [favFolder, osd, refreshList]);
  const openFolder = useCallback(async () => {
    const folder = favFolder;
    if (!folder?.items?.length) { setFolderMsg('FOLDER EMPTY'); return; }
    const out = await buildFolder(folder);
    if (!out) return;
    loadFromMemory(`folder:${folder.id}:${out.rev}`, out.bytes, folder.name, { first: true, folderName: folder.name, rootId: folder.items[0].rootId });
  }, [favFolder, buildFolder, loadFromMemory]);
  const exportFolder = useCallback(async () => {
    const folder = favFolder;
    if (!folder?.items?.length) { setFolderMsg('FOLDER EMPTY'); return; }
    const out = await buildFolder(folder);
    if (!out) return;
    const fileName = folderExportName(folder.name);
    downloadBytes(out.bytes, fileName, 5000);
    setFolderMsg(`EXPORTED ${middleEllipsis(fileName, 40)}`);
  }, [favFolder, buildFolder]);
  return { building, setBuilding, buildInfo, saving, saveProgress, buildAbortRef, saveFolder, sendFolderToVirtual, openFolder, exportFolder };
}
