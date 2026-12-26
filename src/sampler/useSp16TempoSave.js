'use client';

// SP-16 preview: the HOME BPM edit (scene or project tempo, heard at once) and SAVE (to the virtual folder or the USB stick).
import { useCallback } from 'react';
import { saveTempoEditToVirtual, savePatternEditsToVirtual, savedEditText, backupUsbSave } from './sp16-virtual-client';
import { USB_ROOT_ID } from './sp16-usb-layout';
import { usbSavedText, usbSaveErrorText } from './sp16-usb-save';
import { applyTempoEdits, setTempoEdit, stepBpm, tempoEdited, tempoPayload } from './sp16-bpm-edit';
import { readStoredKey, fetchLibraryBytes } from './sp16-library-client';
import { OSD_LONG_MS } from './sp16-lcd-consts';
import { libraryWord } from './sp16-edition.js';
import { LOCAL_ROOT_ID, localSaveErrorText, localSavedText } from './sp16-local-open';

const USB_SAVE_RESULT_HOLD_MS = 2200; // the USB save result stays on the busy screen this long

export function useSp16TempoEdit({
  tempoBaseRef, projectNowRef, tempoEdits, setTempoEdits, setTempoSaved, setProject, playerRef, project, scene, dispScene, bpmEdit, view, setView,
  setEmberPage, setBpmEdit, shift,
}) {
  const commitTempo = useCallback((nextEdits) => {
    const base = tempoBaseRef.current;
    const p = projectNowRef.current;
    if (!base || !p || nextEdits === tempoEdits) return;
    const t = applyTempoEdits(p, base, nextEdits);
    setTempoEdits(nextEdits); setTempoSaved(null);
    setProject({ ...p, bpm: t.projectBpm, scenes: t.scenes });
    playerRef.current?.setTempo(t.projectBpm, t.scenes);
  }, [tempoEdits]);
  const nudgeBpm = useCallback((delta) => {
    const base = tempoBaseRef.current;
    if (!base || !project || !bpmEdit) return;
    if (bpmEdit === 'project') { commitTempo(setTempoEdit(tempoEdits, base, { target: 'project', value: stepBpm(project.bpm, delta) })); return; }
    if (!scene) return;
    commitTempo(setTempoEdit(tempoEdits, base, { target: 'scene', slot: dispScene, value: stepBpm(scene.bpm, delta, project.bpm) }));
  }, [project, scene, dispScene, bpmEdit, tempoEdits, commitTempo]);
  const inheritBpm = useCallback(() => {
    const base = tempoBaseRef.current;
    if (!base || !scene) return;
    commitTempo(setTempoEdit(tempoEdits, base, { target: 'scene', slot: dispScene, value: 0 }));
  }, [scene, dispScene, tempoEdits, commitTempo]);
  const toggleBpmEdit = useCallback(() => {
    if (!project) return;
    if (view !== 'play') setView('play');
    setEmberPage(null);
    setBpmEdit((cur) => (cur ? null : (shift ? 'project' : 'scene')));
  }, [project, view, shift]);

  return { nudgeBpm, inheritBpm, toggleBpmEdit };
}

export function useSp16TempoSave({
  fileRef, editedAny, tempoSaving, setTempoSaving, patEdit, setUsbSaving, tempoEdits, usb, setTempoSaved, osd, refreshList, tempoSaved, loadItem,
  saveLocalFile,
}) {
  const saveTempo = useCallback(async () => {
    const ref = fileRef;
    // SAVE TO FILE: a file opened from the computer downloads as a new "<stem>-vN.prj" (the USB writer, in the browser, no server call)
    if (ref?.local) {
      if (!editedAny || tempoSaving || !saveLocalFile) return;
      setTempoSaving(true);
      const ops = patEdit.opsRef.current;
      try {
        const res = await saveLocalFile({ ops, tempo: tempoEdited(tempoEdits) ? tempoPayload(tempoEdits) : undefined });
        setTempoSaved({ file: res.file, rootId: LOCAL_ROOT_ID, path: null });
        osd(localSavedText(res.file, res), OSD_LONG_MS);
      } catch (err) {
        const refused = (err?.code === 'FX_REFUSED' || err?.code === 'TRACK_REFUSED') && patEdit.opsRef.current === ops && patEdit.dropOp(err.opIndex);
        osd(refused ? `${usbSaveErrorText(err)} (EDIT DROPPED, SAVE AGAIN)` : localSaveErrorText(err), OSD_LONG_MS);
      } finally {
        setTempoSaving(false);
      }
      return;
    }
    if (!ref?.path || !ref.rootId || !editedAny || tempoSaving) return;
    // SAVE TO USB: a NEW "<stem>-vN.prj" on the stick like the unit saves (write access is asked now, inside the press), then a server library backup
    if (ref.rootId === USB_ROOT_ID) {
      setTempoSaving(true);
      const ops = patEdit.opsRef.current;
      setUsbSaving({ text: 'SAVING 0%', frac: 0 });
      const fileName = ref.path.split('/').pop();
      const sourceName = /\.rsm$/i.test(fileName) ? ref.name : fileName; // the resume state reads as the .prj it names
      const dirOf = (p) => p.split('/').slice(0, -1).join('/');
      const target = ref.savePath ? { saveDir: dirOf(ref.savePath), saveName: ref.savePath.split('/').pop() }
        : /\.prj$/i.test(fileName) ? { saveDir: dirOf(ref.path), saveName: fileName }
          : { saveDir: 'Projects', saveName: fileName.replace(/\.[^.]+$/, '.prj') }; // a .tpkg / .scn saves as a .prj in Projects/, as the unit does
      let result = null;
      try {
        const res = await usb.save({
          readPath: ref.path, sourceName, ...target, ops, tempo: tempoEdited(tempoEdits) ? tempoPayload(tempoEdits) : undefined,
          librarySample: async (r) => (await fetchLibraryBytes({ op: 'sample', root: USB_ROOT_ID, ref: r })).bytes || null,
          onProgress: (frac, text) => setUsbSaving({ frac: frac * 0.9, text }),
        });
        setTempoSaved({ file: res.file, rootId: USB_ROOT_ID, path: res.path, inLibrary: true });
        setUsbSaving({ frac: 0.92, text: `BACKUP TO ${libraryWord}` });
        const bk = await backupUsbSave(res.bytes, { stick: res.stick, name: res.file }, { key: readStoredKey() });
        if (bk.ok) usb.setBackup(null); else usb.setBackup({ name: res.file, bytes: res.bytes });
        result = bk.ok ? `USB SAVED, ${libraryWord} BACKUP SAVED` : `USB SAVED, ${libraryWord} BACKUP FAILED`;
        osd(`${usbSavedText(res.file, res)}${bk.ok ? `. ${libraryWord} BACKUP ${bk.file}` : `. ${bk.message}: DOWNLOAD IT FROM THE USB ROW`}`, OSD_LONG_MS);
      } catch (err) {
        const refused = (err?.code === 'FX_REFUSED' || err?.code === 'TRACK_REFUSED') && patEdit.opsRef.current === ops && patEdit.dropOp(err.opIndex);
        osd(refused ? `${usbSaveErrorText(err)} (EDIT DROPPED, SAVE AGAIN)` : usbSaveErrorText(err), OSD_LONG_MS);
      } finally {
        setTempoSaving(false);
        // the result stays on the busy screen a moment
        if (result) { setUsbSaving({ frac: 1, text: result }); setTimeout(() => setUsbSaving(null), USB_SAVE_RESULT_HOLD_MS); } else setUsbSaving(null);
      }
      return;
    }
    setTempoSaving(true);
    const ops = patEdit.opsRef.current;
    // a bank scene's tempo goes through the edit route, which reports it UNVERIFIED
    const tempoInBanks = Object.keys(tempoEdits.scenes).some((k) => Number(k) >= 16);
    const res = ops.length || tempoInBanks
      ? await savePatternEditsToVirtual({ rootId: ref.rootId, path: ref.path, ops,
        ...(tempoEdited(tempoEdits) ? { edits: tempoPayload(tempoEdits) } : {}) }, { key: readStoredKey() })
      : await saveTempoEditToVirtual({ rootId: ref.rootId, path: ref.path, edits: tempoPayload(tempoEdits) }, { key: readStoredKey() });
    setTempoSaving(false);
    if (res.ok) {
      setTempoSaved(res);
      osd(savedEditText(res.file,
        { inLibrary: res.inLibrary, missing: res.missing || [], unverified: res.unverified || [], virtualOnly: !!res.virtualOnly }), OSD_LONG_MS);
      refreshList(true);
      return;
    }
    // a refused op is dropped only when no edit came in during the save (a newer list has other indices)
    if (res.code === 'FX_REFUSED' && patEdit.opsRef.current === ops && patEdit.dropOp(res.opIndex)) { osd(`${res.message} (EDIT DROPPED, SAVE AGAIN)`, OSD_LONG_MS); return; }
    osd(res.message, OSD_LONG_MS);
  }, [fileRef, tempoEdits, tempoSaving, editedAny, patEdit, osd, refreshList, usb, saveLocalFile]);
  const openTempoSaved = useCallback(() => {
    if (!tempoSaved?.rootId || !tempoSaved.path) return;
    loadItem({ rootId: tempoSaved.rootId, path: tempoSaved.path, name: tempoSaved.file, kind: 'tpkg' });
  }, [tempoSaved, loadItem]);

  return { saveTempo, openTempoSaved };
}
