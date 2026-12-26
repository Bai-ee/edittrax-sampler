'use client';

// SP-16 preview, classic view: picks the screen body (PROJECT / OPEN list, FAVORITES, FOLDERS, ARRANGER, SCENE select, HOME track grid).
// `lcd` is the session object Sp16Preview builds (state values and callbacks); each screen component gets only the props it uses. Returns { body, bodyKind }.
// bodyKind (phone): 'home' (the 4x4 tiles, re-flowed) | 'note' (key / status text, 1:1) | 'list' (every other screen: reflowed to the LCD width,
// lists step by whole rows).
import React from 'react';
import { Sp16ArrangerScreen } from './Sp16ArrangerScreen';
import { Sp16FavoritesScreen } from './Sp16FavoritesScreen';
import { Sp16FoldersScreen } from './Sp16FoldersScreen';
import { Sp16HomeGrid } from './Sp16HomeGrid';
import { Sp16ProjectListScreen } from './Sp16ProjectListScreen';
import { BANK_NAMES, sceneLabel } from './sp16-bank-follow-timing-view';
import { TRACKS, two } from './sp16-lcd-consts';
import { middleEllipsis } from './sp16-preview-ui';
import Sp16VoxScreen from './Sp16VoxScreen';
import Sp16LocalOpen from './Sp16LocalOpen';

/**
 * The busy-screen status text (Sp16LoadPanel): up while the library is being waited on (probe / list, a folder build, a save). A LOADING loadMsg is
 * the panel's own. Errors clear it.
 */
export function lcdLoadLabelOf({
  uiLock, building, saving, saveProgress, listBusy, showBrowser, items,
}) {
  return uiLock === 'checking' ? 'LOADING'
    : building ? building.text
      : saving ? (saveProgress?.text || 'SAVING')
        : listBusy && showBrowser && !items.length ? 'LOADING' : '';
}

export function buildClassicBody(lcd) {
  const {
    arr, arrDelete, arrEdit, arrFileRows, arrFlag, arrInsert, arrMove, arrRows, arrSecs, arrSel, arrSelRow, arrSource, arrStep, autoArr,
    autoShown, bank, barL, barR, buildInfo, building, chooseFavFolder, clickSlot, confirmDelete, confirmItem, cursor, cycleLoad,
    expandedKey, exportFolder, favDoc, favFolder, favState, favToggle, flow, folderMode, folderMsg, forgetStoredKey, hasBanks, items,
    keyDraft, keySlot, keyStored, layoutKey, listBusy, listRef, live, loadItem, loadPrefs, localOnly, localOpen, lockMsg, meta, moveSlot, moveStarSel, nameDraft,
    newFolder, openFavorites, openFavoritesFromProject, openFolder, openTarget, openVox, osd, padFace, peek, playFromRow, previewSlot,
    project, removeSlot, requestOpen, rowIsCurrent, rows, saveFolder, saveLines, saveOff, saving, sceneIsCurrent, sceneTint, scenes,
    scenesBySlot, selScene, selTrack, sendFolderToVirtual, setArrEdit, setArrSel, setConfirmItem, setCursor, setFolderMode, setFolderMsg,
    setKeyDraft, setLoadPrefs, setNameDraft, setSelTrack, setStarSelId, shift, showBrowser, slotDragStore, slotListRef, slotOpt,
    slotPointerDown, slotSel, songCount, starListRef, starRef, starScrollStore, starSel, starToggle, stars, startRename, stepMode, submitKey,
    submitRename, tapPeek, tileEls, toggleArr, toggleArrSource, toggleScene, tweakRaw, uiLock, usb, usbPress, usbWake, usbOnly, view,
    virtualOff, vis, vox, voxRef, voxScreenRef,
  } = lcd;
  // ── screen body ──
  // The screens are called as plain functions, not <Components>: so switching screens never remounts the tree. Keep them hook-free.
  let body;
  // phone: 'home' (the 4x4 track tiles, re-flowed) | 'note' (key / status text, 1:1) | 'list' (every other screen: reflowed to the LCD width)
  let bodyKind = 'list';
  // No library here (the public build): LOAD is OPEN FILE / OPEN FOLDER, before and after a local project is open.
  const localPanel = localOnly && (uiLock === 'off' || showBrowser);
  if (uiLock === 'checking' || uiLock === 'locked' || localPanel) bodyKind = 'note';
  if (uiLock === 'checking') body = null; // the busy screen (Sp16LoadPanel) covers this wait
  else if (localPanel) body = <Sp16LocalOpen local={localOpen} />;
  else if (uiLock === 'locked') {
    body = (
      <form id="sp16-preview-unlock-panel" onSubmit={submitKey}>
        <span id="sp16-preview-unlock-title">{lockMsg || 'KEY'}</span>
        <div id="sp16-preview-unlock-row">
          <input
            id="sp16-preview-unlock-input" type="password" autoComplete="off" value={keyDraft} aria-label="SP-16 library key"
            onChange={(e) => setKeyDraft(e.target.value)}
          />
          <button id="sp16-preview-unlock-key" type="submit">OK</button>
        </div>
      </form>
    );
  } else if (showBrowser) {
    body = Sp16ProjectListScreen({
      confirmItem, cursor, cycleLoad, expandedKey, favDoc, favFolder, favToggle, forgetStoredKey, items, keyStored, layoutKey,
      listBusy, listRef, loadItem, loadPrefs, openFavoritesFromProject, openTarget, peek, requestOpen, rowIsCurrent, rows,
      sceneIsCurrent, scenes, setConfirmItem, setCursor, setLoadPrefs, shift, songCount, starToggle, tapPeek, toggleScene, usb,
      usbPress, usbWake, usbOnly, vis, localOpen,
    });
  } else if (view === 'vox') {
    body = <Sp16VoxScreen ref={voxScreenRef} controller={voxRef.current} preview={vox} phone={layoutKey === 'phone'} />;
  } else if (view === 'favorites') {
    body = Sp16FavoritesScreen({
      favFolder, favToggle, layoutKey, moveStarSel, peek, setStarSelId, starListRef, starRef, starScrollStore, starSel,
      starToggle, stars, tapPeek,
    });
  } else if (view === 'folders') {
    body = Sp16FoldersScreen({
      buildInfo, building, chooseFavFolder, clickSlot, confirmDelete, exportFolder, favDoc, favFolder, favState, folderMode,
      folderMsg, moveSlot, nameDraft, newFolder, openFavorites, openFolder, openVox, peek, removeSlot, saveFolder, saveLines,
      saveOff, saving, sendFolderToVirtual, setFolderMode, setFolderMsg, setNameDraft, slotDragStore, slotListRef, slotOpt,
      slotPointerDown, slotSel, stars, startRename, submitRename, tapPeek, virtualOff,
    });
  } else if (view === 'arranger' && project) {
    body = Sp16ArrangerScreen({
      arr, arrDelete, arrEdit, arrFileRows, arrFlag, arrInsert, arrMove, arrRows, arrSecs, arrSel, arrSelRow, arrSource, arrStep,
      autoArr, autoShown, hasBanks, live, meta, osd, playFromRow, project, scenesBySlot, setArrEdit, setArrSel, toggleArr,
      toggleArrSource,
    });
  } else if (stepMode === 'scene' && flow.phase !== 'off') {
    body = (
      <div id="sp16-preview-scene-screen">
        <div id="sp16-preview-scene-screen-grid">
          {Array.from({ length: TRACKS }, (_, i) => {
            const sc = scenesBySlot.get(keySlot(i));
            const tint = sceneTint(sc);
            return (
              <div
                key={i} id={`sp16-preview-scene-screen-row-${i + 1}`} className="sp16-scene-cell"
                data-empty={!sc || sc.empty ? '1' : undefined} data-cur={keySlot(i) === selScene ? '1' : undefined}
                  data-prev={keySlot(i) === previewSlot ? '1' : undefined}
              >
                <span className="sp16-scene-no" style={{ background: sc && !sc.empty ? tint : '#3a3d44' }}>{two(i + 1)}</span>
                <span>{middleEllipsis(sc?.name || '', 22)}</span>
              </div>
            );
          })}
        </div>
        <div id="sp16-preview-scene-screen-hint">{flow.phase === 'pattern' ? `SCENE ${sceneLabel(previewSlot, hasBanks)}: PRESS A PATTERN KEY, OR SCENE TO CONFIRM` : `PRESS A SCENE KEY${hasBanks ? `, BANK ${BANK_NAMES[bank]} (SHIFT+SCENE: NEXT BANK)` : ''}`}</div>
      </div>
    );
  } else {
    bodyKind = 'home';
    body = Sp16HomeGrid({
      barL, barR, padFace, selTrack, setSelTrack, tileEls, tweakRaw,
    });
  }
  return { body, bodyKind };
}
