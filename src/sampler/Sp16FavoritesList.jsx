'use client';

// SP-16 preview, classic view: the FAVORITES list (the windowed star rows inside their stepped scroller). A component of its own so a scroll (a new
// scrollTop on every scroll event) re-renders this list only. The scrollTop lives in `starScrollStore` (owned by useSp16StarList).
import React from 'react';
import { FAV_LIST_H, FAV_WINDOW_MIN, PEEK_ERRORS } from './sp16-lcd-consts';
import { findFavItem, folderBlocksAdd, slotLabel, starPeekEntry } from './sp16-preview-ui';
import StepScroll from './Sp16StepScroll';
import Sp16PeekButton from './Sp16PeekButton';
import { PHONE_ROW_H } from './sp16-lcd-scroll';
import { VOX_ROW_H, windowRange } from './sp16-vox-ui';
import { useSp16StoreValue } from './useSp16ValueStore';

export default function Sp16FavoritesList({
  favFolder, favToggle, phoneRows, peek, setStarSelId, starListRef, starRef, starScrollStore, starSel, starToggle, stars, tapPeek,
}) {
  const starScroll = useSp16StoreValue(starScrollStore);
  const total = stars.length;
  const favRowH = phoneRows ? PHONE_ROW_H : VOX_ROW_H;
  const win = total > FAV_WINDOW_MIN ? windowRange({ scrollTop: starScroll, viewportH: phoneRows ? 4 * PHONE_ROW_H * 2 : FAV_LIST_H,
    rowH: favRowH, total }) : { start: 0, end: total };
  const slotName = favFolder ? favFolder.name : '';
  return (
    <StepScroll id="sp16-preview-favorites-list" scrollRef={starListRef} role="list"
      onScroll={(e) => starScrollStore.set(e.currentTarget.scrollTop)} pitch={phoneRows ? PHONE_ROW_H : undefined} rowCount={total}>
      {!total && <span id="sp16-preview-favorites-empty">TAP {'\u2606'} ON ANY SONG</span>}
      {!!total && (
        <div id="sp16-preview-favorites-list-body" style={{ height: total * favRowH }}>
          {stars.slice(win.start, win.end).map((x, k) => {
            const i = win.start + k;
            const ref = starRef(x);
            const entry = starPeekEntry(x);
            const ps = peek.entryKey === entry.key ? peek.status : 'idle';
            const slotOn = !!findFavItem(favFolder, ref);
            const slotFull = folderBlocksAdd(favFolder, ref);
            return (
              <div
                key={x.id} id={`sp16-preview-favorites-item-${i}`} className="sp16-browser-item sp16-fav-line" role="presentation"
                style={{ top: i * favRowH, height: favRowH }} data-cursor={starSel === i ? '1' : undefined} data-peek={ps === 'idle' ? undefined : ps}
              >
                <Sp16PeekButton
                  id={`sp16-preview-favorites-peek-${i}`} state={ps} pressed={ps === 'playing' || ps === 'loading'} error={peek.error} errors={PEEK_ERRORS}
                  onClick={() => tapPeek(entry)}
                />
                <button
                  id={`sp16-preview-favorites-star-${i}`} type="button" className="sp16-row-cell sp16-row-fav" aria-pressed="true" data-on="1"
                  aria-label="Remove from favorites" title="Remove from favorites" onClick={() => starToggle(ref)}
                >
                  {'\u2605'}
                </button>
                <button
                  id={`sp16-preview-favorites-slot-${i}`} type="button" className="sp16-row-cell sp16-row-slot" aria-pressed={slotOn}
                    data-on={slotOn ? '1' : '0'}
                  disabled={!favFolder || slotFull} aria-label={slotOn ? `Remove from ${slotName}` : `Send to ${slotName || 'folder'}`}
                  title={!favFolder ? 'Folders unavailable' : slotFull ? `${slotName} is full` : `${slotOn ? 'Remove from' : 'Send to'} ${slotName}`}
                  onClick={() => favToggle(ref)}
                >
                  <i />
                </button>
                <button
                  id={`sp16-preview-favorites-name-${i}`} type="button" className="sp16-fav-name" role="listitem"
                    aria-current={starSel === i ? 'true' : undefined}
                  onClick={() => setStarSelId(x.id)}
                >
                  <span>{slotLabel(x, i, 34)}</span>
                </button>
              </div>
            );
          })}
        </div>
      )}
    </StepScroll>
  );
}
