'use client';

// SP-16 preview, EMBER view: BROWSE (TRACK MENU > BROWSE). One list like the unit: the folder path, a search, folders then samples. Tap a sample
// to focus and hear it (AUTO), tap it again to hear it again; LOAD puts it on the selected track (the selector push does the same). State and
// actions: useEmberBrowse (`b`).
import React, { useEffect, useRef } from 'react';
import StepScroll from '../../Sp16StepScroll';
import { EmberIcon } from '../ember-icons';
import { browseTitle, msText } from '../../sp16-ember-browse';
import { middleEllipsis } from '../../sp16-preview-ui';

const INDEX_TEXT = { idle: 'LOADING SAMPLES', loading: 'LOADING SAMPLES' };

export default function BrowsePage({
  b, track, face, phone, auditionState,
}) {
  const listRef = useRef(null);
  useEffect(() => { // keep the focused row in view (manual scrollTop, as EmberList)
    const list = listRef.current;
    const row = list?.children[b.focus];
    if (!list || !row) return;
    if (row.offsetTop < list.scrollTop) list.scrollTop = row.offsetTop;
    else if (row.offsetTop + row.offsetHeight > list.scrollTop + list.clientHeight) list.scrollTop = row.offsetTop + row.offsetHeight - list.clientHeight;
  }, [b.focus, b.rows]);
  const playingRef = auditionState.status === 'playing' ? auditionState.key : null;
  const file = b.row?.kind === 'file' ? b.row.item : null;
  const waiting = INDEX_TEXT[b.index.status];
  const status = b.status || (b.busy ? 'LOADING' : b.note) || (playingRef && file && playingRef === file.ref ? 'PLAYING' : '');
  return (
    <div id="sp16-ember-browse" className="sp16-ember-sample-page" style={{ '--track': face?.hasSample ? face.base : '#8d9099' }}>
      <div id="sp16-ember-browse-bar">
        <EmberIcon name="browse" className="sp16-ember-sample-head-ico" />
        <span id="sp16-ember-browse-title">{browseTitle(b.path, b.query, phone)}</span>
        <input
          id="sp16-ember-browse-search" type="search" value={b.query} placeholder="SEARCH" spellCheck={false} autoComplete="off" aria-label="Search samples"
          onChange={(e) => b.setQuery(e.target.value)}
          // typing belongs to the box: the studio's key shortcuts (space, arrows, letters) listen on window and must not see these keys
          onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Escape') e.currentTarget.blur(); }}
          onKeyUp={(e) => e.stopPropagation()}
        />
        <span id="sp16-ember-browse-count">{b.rows.filter((r) => r.kind === 'file').length || ''}</span>
      </div>
      <StepScroll id="sp16-ember-browse-rows" className="sp16-ember-list-rows" role="list" scrollRef={listRef} rowSelector=".sp16-ember-row">
        {b.rows.map((r, i) => (
          <button
            key={r.key} id={`sp16-ember-browse-row-${i}`} type="button" className="sp16-ember-row sp16-ember-browse-row" role="listitem" data-kind={r.kind}
            data-focus={b.focus === i ? '1' : undefined} data-live="1" data-playing={r.item && playingRef === r.item.ref ? '1' : undefined}
            onClick={() => b.tap(i)}
          >
            {r.kind === 'up' ? <EmberIcon name="back"
              className="sp16-ember-browse-ico" /> : <EmberIcon name={r.kind === 'folder' ? 'project' : 'smpl'} className="sp16-ember-browse-ico" />}
            <span className="sp16-ember-browse-name">{r.kind === 'up' ? 'UP' : middleEllipsis(r.label, phone ? 30 : 44)}</span>
            <span className="sp16-ember-row-val">{r.kind === 'folder' ? r.count : r.kind === 'file' ? msText(r.item.ms) : ''}</span>
          </button>
        ))}
      </StepScroll>
      {!b.rows.length && <div id="sp16-ember-browse-empty">{waiting || b.status || (b.query ? 'NO MATCH' : 'NO SAMPLES')}</div>}
      <div id="sp16-ember-browse-actions">
        <button id="sp16-ember-browse-preview" type="button" className="sp16-ember-sample-btn" disabled={!file} onClick={() => b.preview(file)}>
          {playingRef && file && playingRef === file.ref ? 'STOP' : 'PREVIEW'}
        </button>
        <button id="sp16-ember-browse-auto" type="button" className="sp16-ember-sample-btn" aria-pressed={b.auto ? 'true' : 'false'}
          onClick={() => b.setAuto(!b.auto)}>AUTO</button>
        <span id="sp16-ember-browse-status"
          data-tone={b.status || /NOT|COULD|TOO|LOCKED/.test(status) ? 'bad' : status.startsWith('LOADED') ? 'ok' : undefined}>{status}</span>
        <button id="sp16-ember-browse-load" type="button" className="sp16-ember-sample-btn" data-primary="1" disabled={!file || !!b.busy}
          onClick={() => b.load(file)}>
          {`LOAD TO TRACK ${track + 1}`}
        </button>
      </div>
    </div>
  );
}
