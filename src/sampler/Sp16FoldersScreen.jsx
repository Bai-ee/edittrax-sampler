'use client';

// SP-16 preview, classic view: the FOLDERS screen (folder list, slot list, build / save status).
// Called as a plain function by Sp16LcdBody (not rendered as a component): no hooks in this file.
import React from 'react';
import { favCountText, favErrorText, middleEllipsis, slotMoveTarget } from './sp16-preview-ui';
import StepScroll from './Sp16StepScroll';
import Sp16FolderSlotList from './Sp16FolderSlotList';

export function Sp16FoldersScreen({
  buildInfo,
  building,
  chooseFavFolder,
  clickSlot,
  confirmDelete,
  exportFolder,
  favDoc,
  favFolder,
  favState,
  folderMode,
  folderMsg,
  moveSlot,
  nameDraft,
  newFolder,
  openFavorites,
  openFolder,
  openVox,
  peek,
  removeSlot,
  saveFolder,
  saveLines,
  saveOff,
  saving,
  sendFolderToVirtual,
  setFolderMode,
  setFolderMsg,
  setNameDraft,
  slotDragStore,
  slotListRef,
  slotOpt,
  slotPointerDown,
  slotSel,
  stars,
  startRename,
  submitRename,
  tapPeek,
  virtualOff,
}) {
  const folders = favDoc?.folders || [];
  const baseItems = slotOpt && slotOpt.folderId === favFolder?.id ? slotOpt.items : favFolder?.items || [];
  const info = buildInfo && favFolder && buildInfo.folderId === favFolder.id && buildInfo.rev === (favDoc?.rev ?? 0) ? buildInfo : null;
  const statusLines = folderMsg ? [folderMsg] : building ? ['BACK CANCELS'] : saving ? [] : saveLines.length ? saveLines : info ? (info.lines.length ? info.lines : ['BUILT, NO WARNINGS']) : [];
  const shownLines = statusLines.length > 2 ? [statusLines[0], `${middleEllipsis(statusLines[1], 70)} +${statusLines.length - 2} MORE`] : statusLines;
  // the live drag preview (Sp16FolderSlotList) only reorders these items, so the length and the item under slotSel read the same here
  const filled = baseItems.length > 0;
  const canMove = (dir) => slotMoveTarget(slotSel, dir, baseItems.length) !== null;
  if (favState !== 'ok') {
    // VOX has its own gate (the samples route), so it stays reachable when favorites are loading, off, locked or erroring.
    return (
      <div id="sp16-preview-folders-unavailable-screen">
        <div id="sp16-preview-folders-unavailable-list-panel">
          <button id="sp16-preview-folders-vox-row" type="button" className="sp16-folder-row" onClick={openVox}>
            <span>VOX</span>
            <span>VOCAL STEMS</span>
          </button>
        </div>
        <span id="sp16-preview-folders-state">{favState === 'loading' ? '...' : favErrorText({ status: favState === 'locked' ? 401 : favState === 'off' ? 404 : 500 })}</span>
      </div>
    );
  }
  return (
    <div id="sp16-preview-folders-screen">
      <div id="sp16-preview-folders-main">
        <div id="sp16-preview-folder-list-panel">
          <button id="sp16-preview-folders-vox-row" type="button" className="sp16-folder-row" onClick={openVox}>
            <span>VOX</span>
            <span>VOCAL STEMS</span>
          </button>
          <button id="sp16-preview-folders-favorites-row" type="button" className="sp16-folder-row" onClick={openFavorites}>
            <span>FAVORITES</span>
            <span>{stars.length}</span>
          </button>
          <StepScroll id="sp16-preview-folder-list" role="list" rowSelector=".sp16-folder-row">
            {folders.map((f, i) => {
              const on = favFolder?.id === f.id;
              if (on && folderMode === 'rename') {
                return (
                  <div key={f.id} id={`sp16-preview-folder-row-${i}`} className="sp16-folder-row" role="listitem" aria-current="true">
                    <input
                      id="sp16-preview-folder-name-input" type="text" autoComplete="off" maxLength={32} value={nameDraft} aria-label="Folder name"
                      autoFocus onFocus={(e) => e.target.select()}
                      onChange={(e) => setNameDraft(e.target.value)}
                      onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); submitRename(); } else if (e.key === 'Escape') setFolderMode(null); }}
                    />
                    <span>{favCountText(f)}</span>
                  </div>
                );
              }
              return (
                <button
                  key={f.id} id={`sp16-preview-folder-row-${i}`} type="button" className="sp16-folder-row" role="listitem"
                    aria-current={on ? 'true' : undefined}
                  onClick={() => chooseFavFolder(f.id)}
                >
                  <span>{middleEllipsis(f.name, 20)}</span>
                  <span>{favCountText(f)}</span>
                </button>
              );
            })}
          </StepScroll>
          <div id="sp16-preview-folder-actions">
            {folderMode === 'rename' ? (
              <>
                <button id="sp16-preview-folder-name-ok" type="button" className="sp16-lcd-btn" onClick={submitRename}>OK</button>
                <button id="sp16-preview-folder-name-cancel" type="button" className="sp16-lcd-btn" data-quiet="1"
                  onClick={() => setFolderMode(null)}>CANCEL</button>
              </>
            ) : (
              <>
                <button id="sp16-preview-folder-new" type="button" className="sp16-lcd-btn" data-quiet="1" disabled={!!building}
                  onClick={newFolder}>NEW</button>
                <button id="sp16-preview-folder-rename" type="button" className="sp16-lcd-btn" data-quiet="1"
                  disabled={!favFolder || !!building} onClick={startRename}>RENAME</button>
                <button id="sp16-preview-folder-delete" type="button" className="sp16-lcd-btn" data-quiet="1"
                  disabled={folders.length < 2 || !!building} onClick={() => { setFolderMode('delete'); setFolderMsg(''); }}>DELETE</button>
              </>
            )}
          </div>
        </div>
        <div id="sp16-preview-folder-slots-panel">
          <Sp16FolderSlotList
            baseItems={baseItems} clickSlot={clickSlot} peek={peek} slotDragStore={slotDragStore} slotListRef={slotListRef}
              slotPointerDown={slotPointerDown} slotSel={slotSel} tapPeek={tapPeek}
          />
          <div id="sp16-preview-folder-slot-actions">
            <button id="sp16-preview-folder-slot-up" type="button" className="sp16-lcd-btn" data-quiet="1" disabled={!canMove(-1)}
              onClick={() => moveSlot(-1)}>UP</button>
            <button id="sp16-preview-folder-slot-down" type="button" className="sp16-lcd-btn" data-quiet="1" disabled={!canMove(1)}
              onClick={() => moveSlot(1)}>DOWN</button>
            <button id="sp16-preview-folder-slot-remove" type="button" className="sp16-lcd-btn" data-quiet="1"
              disabled={!baseItems[slotSel]} onClick={removeSlot}>REMOVE</button>
          </div>
        </div>
      </div>
      <div id="sp16-preview-folder-status">
        {shownLines.map((t, i) => <div key={i} data-dim={building ? '1' : undefined}>{middleEllipsis(t, 90)}</div>)}
      </div>
      <div id="sp16-preview-folder-bottom">
        {folderMode === 'save' ? (
          <>
            <span id="sp16-preview-folder-save-confirm">{`SAVE ${middleEllipsis(String(favFolder?.name || '').toUpperCase(), 20)} TO SP16?`}</span>
            <button id="sp16-preview-folder-save-ok" type="button" className="sp16-lcd-btn" onClick={saveFolder}>OK</button>
            <button id="sp16-preview-folder-save-cancel" type="button" className="sp16-lcd-btn" data-quiet="1"
              onClick={() => setFolderMode(null)}>CANCEL</button>
          </>
        ) : folderMode === 'virtual' ? (
          <>
            <span id="sp16-preview-folder-virtual-confirm">{`SEND ${middleEllipsis(String(favFolder?.name || '').toUpperCase(), 12)} TO VIRTUAL?`}</span>
            <button id="sp16-preview-folder-virtual-ok" type="button" className="sp16-lcd-btn" onClick={sendFolderToVirtual}>OK</button>
            <button id="sp16-preview-folder-virtual-cancel" type="button" className="sp16-lcd-btn" data-quiet="1"
              onClick={() => setFolderMode(null)}>CANCEL</button>
          </>
        ) : folderMode === 'delete' ? (
          <>
            <span id="sp16-preview-folder-delete-confirm">{`DELETE ${middleEllipsis(String(favFolder?.name || '').toUpperCase(), 24)}?`}</span>
            <button id="sp16-preview-folder-delete-ok" type="button" className="sp16-lcd-btn" onClick={confirmDelete}>OK</button>
            <button id="sp16-preview-folder-delete-cancel" type="button" className="sp16-lcd-btn" data-quiet="1"
              onClick={() => setFolderMode(null)}>CANCEL</button>
          </>
        ) : (
          <>
            <span id="sp16-preview-folder-progress">{building ? building.text : saving ? 'SAVING ...' : ''}</span>
            <button id="sp16-preview-folder-open" type="button" className="sp16-lcd-btn" disabled={!filled || !!building || saving}
              onClick={openFolder}>OPEN</button>
            <button id="sp16-preview-folder-export" type="button" className="sp16-lcd-btn" data-quiet="1" title="UNVERIFIED ON HARDWARE"
              disabled={!filled || !!building || saving} onClick={exportFolder}>EXPORT</button>
            {!saveOff && <button id="sp16-preview-folder-save" type="button" className="sp16-lcd-btn" data-quiet="1"
              disabled={!filled || !!building || saving} onClick={() => { setFolderMode('save'); setFolderMsg(''); }}>SAVE TO SP16</button>}
            {!virtualOff && <button id="sp16-preview-folder-virtual" type="button" className="sp16-lcd-btn" data-quiet="1"
              disabled={!filled || !!building || saving} onClick={() => { setFolderMode('virtual'); setFolderMsg(''); }}>TO VIRTUAL</button>}
          </>
        )}
      </div>
    </div>
  );
}
