'use client';

// SP-16 preview, classic view: the FOLDERS slot list (16 slots, the live drag preview, the drop marker and the drag ghost). A component of its own so
// a slot drag (a new position on every pointer move) re-renders this list only. The drag lives in `slotDragStore` (useSp16SlotDrag writes it).
import React from 'react';
import { FAV_SLOTS, PEEK_ERRORS } from './sp16-lcd-consts';
import { folderPeekEntry, previewOrder, slotLabel } from './sp16-preview-ui';
import Sp16PeekButton from './Sp16PeekButton';
import { useSp16StoreValue } from './useSp16ValueStore';

export default function Sp16FolderSlotList({
  baseItems, clickSlot, peek, slotDragStore, slotListRef, slotPointerDown, slotSel, tapPeek,
}) {
  const slotDrag = useSp16StoreValue(slotDragStore); // { from, to (null = outside the list), x, y, offX, offY, w, h, item, mark } | null
  const slotItems = slotDrag && slotDrag.to !== null ? previewOrder(baseItems, slotDrag.from, slotDrag.to) : baseItems; // live preview while dragging
  const shownSel = slotDrag ? (slotDrag.to ?? slotDrag.from) : slotSel;
  return (
    <div id="sp16-preview-folder-slot-list" role="list" ref={slotListRef} data-sorting={slotDrag ? '1' : undefined}>
      {Array.from({ length: FAV_SLOTS }, (_, i) => {
        const it = slotItems[i];
        const pe = it ? folderPeekEntry(it) : null;
        const ps = pe && peek.entryKey === pe.key ? peek.status : 'idle';
        const busy = ps === 'playing' || ps === 'loading';
        return (
          <div key={i} id={`sp16-preview-folder-slot-shell-${i + 1}`} className="sp16-slot-shell" role="presentation"
            aria-current={shownSel === i ? 'true' : undefined}>
            <button
              id={`sp16-preview-folder-slot-${i + 1}`} type="button" className="sp16-slot" role="listitem"
              data-empty={it ? undefined : '1'} aria-current={shownSel === i ? 'true' : undefined} data-peekable={it ? '1' : undefined}
              data-peek={ps === 'idle' ? undefined : ps}
              data-dragging={slotDrag && slotDrag.to === i ? '1' : undefined} data-drop-target={slotDrag && slotDrag.to === i ? '1' : undefined}
              onClick={() => clickSlot(i)} onPointerDown={(e) => slotPointerDown(e, i)} onContextMenu={(e) => e.preventDefault()}
            >
              <span>{slotLabel(it, i, it ? 13 : 16)}</span>
            </button>
            {pe && (
              <Sp16PeekButton
                id={`sp16-preview-folder-peek-${i}`} className="sp16-row-cell sp16-slot-peek" state={ps} pressed={busy}
                  error={peek.error} errors={PEEK_ERRORS}
                onPointerDown={(e) => e.stopPropagation()} onClick={(e) => { e.stopPropagation(); tapPeek(pe); }}
              />
            )}
          </div>
        );
      })}
      {slotDrag && slotDrag.mark && (
        <div id="sp16-preview-folder-drop-marker"
          style={{ left: slotDrag.mark.x, top: slotDrag.mark.y, width: slotDrag.mark.w, height: slotDrag.mark.h }} />
      )}
      {slotDrag && (
        <div
          id="sp16-preview-folder-drag-ghost" className="sp16-slot" data-peekable="1" aria-hidden="true"
          style={{ left: slotDrag.x - slotDrag.offX, top: slotDrag.y - slotDrag.offY, width: slotDrag.w, height: slotDrag.h }}
        >
          <span>{slotLabel(slotDrag.item, slotDrag.to ?? slotDrag.from, 13)}</span>
        </div>
      )}
    </div>
  );
}
