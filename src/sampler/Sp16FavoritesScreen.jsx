'use client';

// SP-16 preview, classic view: the FAVORITES screen (count line, the windowed star list in Sp16FavoritesList, UP / DOWN).
// Called as a plain function by Sp16LcdBody (not rendered as a component): no hooks in this file.
import React from 'react';
import { middleEllipsis, slotMoveTarget } from './sp16-preview-ui';
import Sp16FavoritesList from './Sp16FavoritesList';

export function Sp16FavoritesScreen({
  favFolder,
  favToggle,
  layoutKey,
  moveStarSel,
  peek,
  setStarSelId,
  starListRef,
  starRef,
  starScrollStore,
  starSel,
  starToggle,
  stars,
  tapPeek,
}) {
  const total = stars.length;
  const phoneRows = layoutKey === 'phone';
  return (
    <div id="sp16-preview-favorites-screen">
      <div id="sp16-preview-favorites-count" className="sp16-cap">{total ? `${total} ${total === 1 ? 'SONG' : 'SONGS'}${favFolder ? ` / SLOT ICON SENDS TO ${middleEllipsis(String(favFolder.name).toUpperCase(), 16)}` : ''}` : ''}</div>
      <Sp16FavoritesList
        favFolder={favFolder} favToggle={favToggle} phoneRows={phoneRows} peek={peek} setStarSelId={setStarSelId} starListRef={starListRef}
          starRef={starRef} starScrollStore={starScrollStore} starSel={starSel} starToggle={starToggle} stars={stars} tapPeek={tapPeek}
      />
      <div id="sp16-preview-favorites-bar">
        <span id="sp16-preview-favorites-hint" className="sp16-cap">{total > 1 ? 'ALT+ARROWS MOVE' : ''}</span>
        <button id="sp16-preview-favorites-up" type="button" className="sp16-lcd-btn" data-quiet="1"
          disabled={slotMoveTarget(starSel < 0 ? null : starSel, -1, total) === null} onClick={() => moveStarSel(-1)}>UP</button>
        <button id="sp16-preview-favorites-down" type="button" className="sp16-lcd-btn" data-quiet="1"
          disabled={slotMoveTarget(starSel < 0 ? null : starSel, 1, total) === null} onClick={() => moveStarSel(1)}>DOWN</button>
      </div>
    </div>
  );
}
