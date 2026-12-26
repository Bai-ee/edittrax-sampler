'use client';

// SP-16 preview: FOLDERS slot drag and drop (pointer drag, Alt+Arrow moves).
import { useCallback, useEffect, useRef, useState } from 'react';
import { previewOrder, slotIndexFromPoint } from './sp16-preview-ui';
import { createValueStore } from './useSp16ValueStore';

const SLOT_HOLD_MS = 150; // touch: press-and-hold before a slot lifts

export function useSp16SlotDrag({ favFolder, slotMoveBusyRef, setSlotSel, favRun, folderFail, slotClickBlockRef, view, slotSel, moveSlot }) {
  const slotDragRef = useRef(null); // drag in flight: { pid, active, to, cleanup }
  const slotListRef = useRef(null);
  // FOLDERS drag: { from, to (null = outside the list), x, y, offX, offY, w, h, item, mark } | null. A store, not state: it changes on every pointer
  // move and only Sp16FolderSlotList draws it.
  const [slotDragStore] = useState(() => createValueStore(null));
  const setSlotDrag = slotDragStore.set;
  const [slotOpt, setSlotOpt] = useState(null); // { folderId, items }: the dropped order, shown until moveItem answers

  // Drop: show the new order at once, one moveItem with the final index, roll back (and flash the error) on any failure incl. a 409 rev conflict.
  const commitSlotMove = useCallback(async (from, to) => {
    const folder = favFolder;
    const item = folder?.items?.[from];
    if (!item || from === to || slotMoveBusyRef.current) return;
    slotMoveBusyRef.current = true;
    setSlotOpt({ folderId: folder.id, items: previewOrder(folder.items, from, to) });
    setSlotSel(to);
    try {
      const res = await favRun('moveItem', { folderId: folder.id, itemId: item.id, to });
      if (res.status !== 200) { setSlotSel(from); folderFail(res, folder); }
    } finally { slotMoveBusyRef.current = false; setSlotOpt(null); }
  }, [favFolder, favRun, folderFail]);
  const commitSlotMoveRef = useRef(commitSlotMove);
  commitSlotMoveRef.current = commitSlotMove;
  // Pointer drag of a filled slot: touch picks up after a ~150ms hold, mouse after 4px. Esc / pointercancel / dropping outside the list cancels.
  const slotPointerDown = useCallback((e, i) => {
    const count = favFolder?.items?.length || 0;
    const list = slotListRef.current;
    if (slotDragRef.current || e.button > 0 || !list || i >= count || slotMoveBusyRef.current) return;
    const touch = e.pointerType === 'touch';
    const drag = { pid: e.pointerId, active: false, to: i, timer: 0, cleanup: null, lx: e.clientX, ly: e.clientY };
    const measure = (cx, cy, first) => {
      const lr = list.getBoundingClientRect();
      const sc = list.offsetWidth ? lr.width / list.offsetWidth : 1;
      const rects = [...list.querySelectorAll('button.sp16-slot')].map((b) => b.getBoundingClientRect());
      const idx = slotIndexFromPoint(cx, cy, rects);
      const to = idx < 0 ? null : Math.min(idx, count - 1);
      drag.to = to;
      const tr = to === null ? null : rects[to];
      const mark = tr ? { x: (tr.left - lr.left) / sc, y: (tr.top - lr.top) / sc, w: tr.width / sc, h: tr.height / sc } : null;
      setSlotDrag((prev) => {
        if (first) {
          const sr = rects[i];
          return { from: i, to, x: (cx - lr.left) / sc, y: (cy - lr.top) / sc, offX: (cx - sr.left) / sc, offY: (cy - sr.top) / sc,
            w: sr.width / sc, h: sr.height / sc, item: favFolder.items[i], mark };
        }
        return prev && { ...prev, to, x: (cx - lr.left) / sc, y: (cy - lr.top) / sc, mark };
      });
    };
    const guard = (ev) => { if (drag.active && ev.cancelable) ev.preventDefault(); }; // no page scroll once a slot is lifted
    const finish = (commit) => {
      const wasActive = drag.active;
      const to = drag.to;
      drag.cleanup();
      if (!wasActive) return;
      slotClickBlockRef.current = Date.now();
      setSlotDrag(null);
      if (commit && to !== null && to !== i) commitSlotMoveRef.current(i, to);
    };
    const onMove = (ev) => {
      if (ev.pointerId !== drag.pid) return;
      drag.lx = ev.clientX; drag.ly = ev.clientY;
      if (!drag.active) {
        const dist = Math.hypot(ev.clientX - e.clientX, ev.clientY - e.clientY);
        if (touch) { if (dist > 8) drag.cleanup(); return; } // a finger that travels before the hold is a scroll / swipe, not a pick-up
        if (dist <= 4) return;
        drag.active = true; setSlotSel(i); measure(ev.clientX, ev.clientY, true);
        return;
      }
      measure(ev.clientX, ev.clientY, false);
    };
    const onUp = (ev) => { if (ev.pointerId === drag.pid) finish(true); };
    const onCancel = (ev) => { if (ev.pointerId === drag.pid) finish(false); };
    const onKey = (ev) => {
      if (ev.key === 'Escape' && drag.active) { ev.preventDefault(); ev.stopPropagation(); finish(false); }
    };
    drag.cleanup = () => {
      clearTimeout(drag.timer);
      window.removeEventListener('pointermove', onMove); window.removeEventListener('pointerup', onUp); window.removeEventListener('pointercancel', onCancel);
      window.removeEventListener('keydown', onKey, true); window.removeEventListener('touchmove', guard);
      if (slotDragRef.current === drag) slotDragRef.current = null;
    };
    window.addEventListener('pointermove', onMove); window.addEventListener('pointerup', onUp); window.addEventListener('pointercancel', onCancel);
    window.addEventListener('keydown', onKey, true); window.addEventListener('touchmove', guard, { passive: false });
    slotDragRef.current = drag;
    if (touch) {
      drag.timer = setTimeout(() => {
        drag.active = true; setSlotSel(i);
        measure(drag.lx, drag.ly, true);
      }, SLOT_HOLD_MS);
    }
  }, [favFolder]);
  useEffect(() => () => { slotDragRef.current?.cleanup?.(); }, []);
  useEffect(() => { if (view !== 'folders') { slotDragRef.current?.cleanup?.(); setSlotDrag(null); } }, [view]);
  // Alt+ArrowUp / Alt+ArrowDown moves the selected slot.
  useEffect(() => {
    if (view !== 'folders') return undefined;
    const onKey = (e) => {
      if (!e.altKey || e.ctrlKey || e.metaKey || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return;
      if (/^(INPUT|TEXTAREA|SELECT)$/.test(e.target?.tagName || '') || slotSel === null || slotDragRef.current?.active) return;
      e.preventDefault();
      moveSlot(e.key === 'ArrowUp' ? -1 : 1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [view, slotSel, moveSlot]);
  return { slotListRef, slotDragStore, slotOpt, slotPointerDown };
}
