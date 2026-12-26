'use client';

// SP-16 preview: ARRANGER EDIT (row fields, insert / delete / move, copy / paste, the ARR flag).
import { useState } from 'react';
import { clamp } from './sp16-preview-ui';
import { rowBpmStep } from './sp16-ember-arranger';

export function useSp16ArrangerEdit({
  arrChangeRef, stopPlay, playerRef, project, arrEdit, viewMode, arrSel, shift, scenesBySlot, patEdit, setArrSel, osd,
}) {
  // ARRANGER EDIT: the selected row's fields, row insert / delete / move and the ARR flag go through the edit list; the player gets the edited rows.
  arrChangeRef.current = (a) => { stopPlay(); playerRef.current?.setProjectArrangement(a); };
  const arrFileRows = project?.arrangement?.rows || [];
  const arrSelRow = (arrEdit || viewMode === 'ember') && arrSel !== null ? arrFileRows[arrSel] || null : null;
  const arrStep = (field, delta) => {
    if (!arrSelRow) return;
    // rows take scenes 1-16 only: banks B-D need sp16xBanks (out of scope)
    const slots = (project?.scenes || []).map((sc) => sc.slot).filter((slot) => slot < 16);
    const at = Math.max(0, slots.indexOf(arrSelRow.scene));
    const value = field === 'scene' ? slots[(at + delta + slots.length) % slots.length]
      : field === 'pattern' ? (arrSelRow.pattern + delta + 16) % 16
        : field === 'bpm' ? rowBpmStep(arrFileRows, arrSel, delta, { fine: shift, fallback: scenesBySlot.get(arrSelRow.scene)?.effectiveBpm ?? project?.bpm })
          : clamp(arrSelRow.repeats + delta, 1, 4);
    patEdit.arrangementEdit({ op: 'arr-set', row: arrSel, [field]: value });
  };
  const arrInsert = () => {
    const at = arrSelRow ? arrSel + 1 : arrFileRows.length;
    const from = arrSelRow || arrFileRows[arrFileRows.length - 1];
    patEdit.arrangementEdit({ op: 'arr-insert', at, scene: from && from.scene < 16 ? from.scene : (project?.scenes?.[0]?.slot ?? 0),
      pattern: from && from.pattern < 16 ? from.pattern : 0, repeats: 1 });
    setArrSel(at);
  };
  const arrDelete = () => {
    if (!arrSelRow) return;
    patEdit.arrangementEdit({ op: 'arr-delete', row: arrSel });
    setArrSel(arrFileRows.length > 1 ? Math.min(arrSel, arrFileRows.length - 2) : null);
  };
  const arrMove = (delta) => {
    if (!arrSelRow || arrSel + delta < 0 || arrSel + delta >= arrFileRows.length) return;
    patEdit.arrangementEdit({ op: 'arr-move', from: arrSel, to: arrSel + delta });
    setArrSel(arrSel + delta);
  };
  const arrFlag = () => patEdit.arrangementEdit({ op: 'arr-on', on: !project?.playArrangement });
  const [arrClip, setArrClip] = useState(null); // ARRANGER COPY: the copied row
  const arrCopy = () => { if (arrSelRow) { setArrClip({ ...arrSelRow }); osd(`ROW ${arrSel + 1} COPIED`); } };
  const arrPaste = () => { // PASTE: the copied row goes in before the focused row (at the end when none is focused)
    if (!arrClip) { osd('COPY A ROW FIRST'); return; }
    const at = arrSelRow ? arrSel : arrFileRows.length;
    patEdit.arrangementEdit({ op: 'arr-insert', at, scene: arrClip.scene, pattern: arrClip.pattern,
      repeats: clamp(arrClip.repeats || 1, 1, 4), bpm: arrClip.bpm || 0 });
    setArrSel(at);
  };
  return { arrFileRows, arrSelRow, arrStep, arrInsert, arrDelete, arrMove, arrFlag, arrClip, arrCopy, arrPaste };
}
