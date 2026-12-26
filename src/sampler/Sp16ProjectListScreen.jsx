'use client';

// SP-16 preview, classic view: the PROJECT / OPEN list screen (filters, sort chips, scene and song rows).
// Called as a plain function by Sp16LcdBody (not rendered as a component): no hooks in this file.
import React from 'react';
import { PEEK_ERRORS, dash, fileBase } from './sp16-lcd-consts';
import { LOAD_FILTERS, LOAD_SORTS, clamp, countLine, entryTags, favRefFor, findFavItem, findStar, folderBlocksAdd, middleEllipsis,
  nextSortState, shortDate, songNo, songTitle, toggleFilter } from './sp16-preview-ui';
import StepScroll from './Sp16StepScroll';
import Sp16UsbStrip from './Sp16UsbStrip';
import Sp16PeekButton from './Sp16PeekButton';
import { USB_ROOT_ID } from './sp16-usb-layout';
import Sp16LocalOpen from './Sp16LocalOpen';

export function Sp16ProjectListScreen({
  confirmItem,
  cursor,
  cycleLoad,
  expandedKey,
  favDoc,
  favFolder,
  favToggle,
  forgetStoredKey,
  items,
  keyStored,
  layoutKey,
  listBusy,
  listRef,
  loadItem,
  loadPrefs,
  localOpen,
  openFavoritesFromProject,
  openTarget,
  peek,
  requestOpen,
  rowIsCurrent,
  rows,
  sceneIsCurrent,
  scenes,
  setConfirmItem,
  setCursor,
  setLoadPrefs,
  shift,
  songCount,
  starToggle,
  tapPeek,
  toggleScene,
  usb,
  usbPress,
  usbWake,
  usbOnly,
  vis,
}) {
  const curRow = vis[cursor];
  const cur = openTarget(curRow);
  const baseName = (e) => fileBase(e.item.name);
  const favRefOf = (e) => (e && e.slot !== null ? favRefFor({ fileRef: { rootId: e.item.rootId, path: e.item.path }, slot: e.slot, songName: songTitle(e.item.name, e.slot, e.sceneName), bpm: e.bpm || null }) : null);
  const curFavRef = curRow?.kind === 'song' ? favRefOf(cur) : null; // a scene row has no star: only songs are starred
  const curStarItem = findStar(favDoc, curFavRef);
  const songLabel = (e) => `${songNo(e.slot)}${e.sceneName ? ` ${middleEllipsis(e.sceneName, 20)}` : ''}`;
  const curName = curRow?.kind === 'song' ? `${middleEllipsis(baseName(cur), 16)} ${songNo(cur.slot)}` : cur ? middleEllipsis(baseName(cur), 30) : '';
  return (
    <div id="sp16-preview-project-open-list">
      <div id="sp16-preview-load-controls">
        {LOAD_FILTERS.map((f) => (
          <button
            key={f} id={`sp16-preview-load-filter-${f.toLowerCase()}`} type="button" className="sp16-chip"
            aria-pressed={f === 'ALL' ? !loadPrefs.filters.length : loadPrefs.filters.includes(f)}
            onClick={() => setLoadPrefs((p) => ({ ...p, filters: toggleFilter(p.filters, f) }))}
          >
            {f}
          </button>
        ))}
        <button id="sp16-preview-load-favorites-shortcut" type="button" className="sp16-chip"
          onClick={openFavoritesFromProject}>{layoutKey === 'phone' ? 'FAVORITES' : 'FAVS'}</button>
        {usb && <button id="sp16-preview-load-usb" type="button" className="sp16-chip" aria-pressed={usb.status === 'on' && usbOnly}
          data-usb={usb.status} onClick={usbPress}>USB</button>}
        <Sp16LocalOpen local={localOpen} variant="chips" />
        <span className="sp16-chip-gap" />
        {LOAD_SORTS.map((k) => (
          <button
            key={k} id={`sp16-preview-load-sort-${k.toLowerCase()}`} type="button" className="sp16-chip" data-sort="1"
            aria-pressed={loadPrefs.sort === k} data-dir={loadPrefs.sort === k ? loadPrefs.dir : undefined}
            onClick={() => setLoadPrefs((p) => nextSortState(p, k))}
          >
            {loadPrefs.sort === k ? `${k}${loadPrefs.dir === 'desc' ? '-' : '+'}` : k}
          </button>
        ))}
        <span className="sp16-chip-gap" />
        <button id="sp16-preview-load-dupes" type="button" className="sp16-chip" aria-pressed={loadPrefs.dupes}
          onClick={() => setLoadPrefs((p) => ({ ...p, dupes: !p.dupes }))}>DUPES</button>
      </div>
      {usb && <Sp16UsbStrip usb={usb} onConnect={usbWake} />}
      <StepScroll id="sp16-preview-browser-list" scrollRef={listRef} role="list" rowSelector=".sp16-browser-item">
        {!listBusy && !rows.length && <span id="sp16-preview-browser-empty" style={{ padding: 6 }}>{items.length ? 'NO MATCH' : 'NO FILES'}</span>}
        {vis.map((r, idx) => {
          if (r.kind === 'scene') {
            const g = r.scene;
            const open = g.key === expandedKey;
            const nSongs = g.songs.length;
            return (
              <div
                key={g.key} id={`sp16-preview-scene-row-${r.n}`} className="sp16-browser-item sp16-scene-item" role="presentation"
                data-cursor={idx === cursor ? '1' : undefined} data-open={open ? '1' : undefined}
              >
                <button
                  id={`sp16-preview-scene-toggle-${r.n}`} type="button" className="sp16-row-cell" aria-expanded={open} disabled={!nSongs}
                  aria-label={open ? 'Hide songs' : 'Show songs'} title={open ? 'Hide songs' : 'Show songs'} onClick={() => toggleScene(g.key)}
                >
                  {open ? '\u25BE' : '\u25B8'}
                </button>
                <span className="sp16-row-spacer" />
                <span id={`sp16-preview-scene-row-slot-spacer-${r.n}`} className="sp16-row-spacer" />
                <button
                  id={`sp16-preview-browser-scene-${r.n}`} type="button" className="sp16-browser-row" role="listitem" data-idx={idx}
                  data-cursor={idx === cursor ? '1' : undefined} aria-current={sceneIsCurrent(g) ? 'true' : undefined} aria-expanded={nSongs ? open : undefined}
                  onClick={() => { if (nSongs) toggleScene(g.key); else setCursor(idx); }}
                >
                  <i className="sp16-browser-mark" />
                  <span>{middleEllipsis(baseName(g), 26)}</span>
                  {nSongs || g.item.rootId !== USB_ROOT_ID ? <span>{nSongs ? `${nSongs} SONGS` : ''}</span> : <span id={`sp16-preview-scene-row-usb-tag-${r.n}`} className="sp16-usb-tag">{g.item.ember ? 'USB EMBER' : 'USB'}</span>}
                  <span className="sp16-score"><i style={{ width: `${clamp(g.bestScore, 0, 100)}%` }} />{g.indexed ? g.bestScore : dash}</span>
                  <span>{g.bpm > 0 ? Math.round(g.bpm) : dash}</span>
                  <span />
                  <span className="sp16-browser-date"
                    title={g.mtime ? `Modified ${new Date(Number(g.mtime)).toLocaleString()}` : undefined}>{shortDate(g.mtime)}</span>
                  <span />
                </button>
              </div>
            );
          }
          const e = r.entry;
          const ps = peek.entryKey === e.key ? peek.status : 'idle';
          const rowFavRef = favRefOf(e);
          const rowStarOn = !!findStar(favDoc, rowFavRef);
          const rowSlotOn = !!findFavItem(favFolder, rowFavRef);
          const rowSlotFull = folderBlocksAdd(favFolder, rowFavRef);
          const slotName = favFolder ? favFolder.name : '';
          return (
            <div
              key={e.key} id={`sp16-preview-browser-item-shell-${idx}`} className="sp16-browser-item sp16-song-item" role="presentation"
              data-cursor={idx === cursor ? '1' : undefined} data-peek={ps === 'idle' ? undefined : ps}
            >
              <Sp16PeekButton
                id={`sp16-preview-load-peek-${idx}`} state={ps} pressed={ps === 'playing' || ps === 'loading'} error={peek.error} errors={PEEK_ERRORS}
                onClick={() => tapPeek(e)}
              />
              <button
                id={`sp16-preview-load-fav-${idx}`} type="button" className="sp16-row-cell sp16-row-fav" aria-pressed={rowStarOn}
                  data-on={rowStarOn ? '1' : '0'}
                disabled={!rowFavRef || !favDoc} aria-label={rowStarOn ? 'Remove from favorites' : 'Add to favorites'}
                title={rowStarOn ? 'Remove from favorites' : 'Add to favorites'}
                onClick={() => starToggle(rowFavRef)}
              >
                {rowStarOn ? '\u2605' : '\u2606'}
              </button>
              <button
                id={`sp16-preview-load-slot-${idx}`} type="button" className="sp16-row-cell sp16-row-slot" aria-pressed={rowSlotOn}
                  data-on={rowSlotOn ? '1' : '0'}
                disabled={!rowFavRef || !favFolder || rowSlotFull} aria-label={rowSlotOn ? `Remove from ${slotName}` : `Send to ${slotName || 'folder'}`}
                title={!favFolder ? 'Folders unavailable' : rowSlotFull ? `${slotName} is full` : `${rowSlotOn ? 'Remove from' : 'Send to'} ${slotName} (SHIFT: next folder)`}
                onClick={() => favToggle(rowFavRef)}
              >
                <i />
              </button>
              <button
                id={`sp16-preview-browser-item-${idx}`} type="button" className="sp16-browser-row" role="listitem" data-idx={idx}
                data-cursor={idx === cursor ? '1' : undefined} aria-current={rowIsCurrent(e) ? 'true' : undefined}
                onClick={() => setCursor(idx)}
              >
                <i className="sp16-browser-mark" />
                <span className="sp16-song-no">{songLabel(e)}</span>
                <span />
                <span className="sp16-score"><i style={{ width: `${clamp(e.score, 0, 100)}%` }} />{e.indexed ? e.score : dash}</span>
                <span>{e.bpm > 0 ? Math.round(e.bpm) : dash}</span>
                <span>{e.arrRows > 0 ? `${e.arrRows} ARR` : ''}</span>
                <span />
                <span title={entryTags(e, 3).join(' ')}>{entryTags(e, 1).join(' ')}</span>
              </button>
            </div>
          );
        })}
        {keyStored && <button id="sp16-preview-forget-key" type="button" onClick={forgetStoredKey}>FORGET KEY</button>}
      </StepScroll>
      <div id="sp16-preview-project-open-bar">
        {confirmItem ? (
          <>
            <span id="sp16-preview-open-confirm" className="sp16-cap"
              style={{ flex: 1, minWidth: 0, color: '#ffd24a' }}>{`OPEN ${middleEllipsis(baseName(confirmItem), 24)}?`}</span>
            <button id="sp16-preview-open-confirm-ok" type="button" className="sp16-lcd-btn"
              onClick={() => { const it = confirmItem; setConfirmItem(null); loadItem(it.item, { slot: it.slot }); }}>OK</button>
            <button id="sp16-preview-open-confirm-cancel" type="button" className="sp16-lcd-btn" data-quiet="1"
              onClick={() => setConfirmItem(null)}>CANCEL</button>
          </>
        ) : (
          <>
            <span id="sp16-preview-load-count" className="sp16-cap">{countLine(scenes.length, songCount)}</span>
            <span id="sp16-preview-project-open-name">{curName}</span>
            <button id="sp16-preview-load-prev" type="button" className="sp16-lcd-btn" data-quiet="1" disabled={!vis.length}
              onClick={() => cycleLoad(-1)}>PREV</button>
            <button id="sp16-preview-load-next" type="button" className="sp16-lcd-btn" data-quiet="1" disabled={!vis.length}
              onClick={() => cycleLoad(1)}>NEXT</button>
            <button id="sp16-preview-load-fav" type="button" className="sp16-lcd-btn" aria-pressed={!!curStarItem}
              data-on={curStarItem ? '1' : '0'} disabled={!curFavRef || !favDoc}
              title={shift ? 'Next folder' : curStarItem ? 'Remove from FAVORITES' : 'Add to FAVORITES (not a folder)'}
              onClick={() => (shift ? favToggle(curFavRef) : starToggle(curFavRef))}>{curStarItem ? 'FAVORITED' : 'FAVORITE'}</button>
            <button id="sp16-preview-project-open-button" type="button" className="sp16-lcd-btn" disabled={!cur} onClick={() => requestOpen(cur)}>OPEN</button>
          </>
        )}
      </div>
    </div>
  );
}
