'use client';

// SP-16 preview, EMBER view: ARRANGER. Left column ARRANGEMENT (lamp), COPY, PASTE, DELETE; the table (No., POSITION, LENGTH, SCENE, PATTERN, REPEAT, BPM)
// and END OF ARRANGEMENT. The selector moves the focus, a push inserts a row before it (SHIFT + push plays from it); a tap focuses a row, a second
// tap plays from it.
// Every edit is an arrangement op (Sp16Preview arrStep / arrInsert / arrDelete / arrMove / arrCopy / arrPaste); the dock sets SCENE, PATTERN, REPEAT,
// BPM and MOVE ROW.
// AUTO ARR rows are shown read-only.
import React, { useEffect, useRef } from 'react';
import { middleEllipsis } from '../../sp16-preview-ui';
import StepScroll from '../../Sp16StepScroll';

export default function ArrangerPage({
  table, focusIdx, arr, playRow, autoArr, arrSource, canEdit, hasBanks, hasClip, onRow, onToggleArr, onInsert, onDelete, onCopy, onPaste, onSource,
}) {
  const listRef = useRef(null);
  useEffect(() => { // keep the focused row in view
    const list = listRef.current;
    const row = list?.children[focusIdx];
    if (!list || !row) return;
    if (row.offsetTop < list.scrollTop) list.scrollTop = row.offsetTop;
    else if (row.offsetTop + row.offsetHeight > list.scrollTop + list.clientHeight) list.scrollTop = row.offsetTop + row.offsetHeight - list.clientHeight;
  }, [focusIdx]);
  return (
    <div id="sp16-ember-arranger">
      <div id="sp16-ember-arranger-side">
        <button id="sp16-ember-arranger-toggle" type="button" className="sp16-ember-side-btn" aria-pressed={arr} onClick={onToggleArr}>ARRANGEMENT</button>
        <button id="sp16-ember-arranger-copy" type="button" className="sp16-ember-side-btn" disabled={!canEdit || focusIdx < 0} onClick={onCopy}>COPY</button>
        <button id="sp16-ember-arranger-paste" type="button" className="sp16-ember-side-btn" disabled={!canEdit || !hasClip} onClick={onPaste}>PASTE</button>
        <button id="sp16-ember-arranger-insert" type="button" className="sp16-ember-side-btn" disabled={!canEdit} onClick={onInsert}>INSERT</button>
        <button id="sp16-ember-arranger-delete" type="button" className="sp16-ember-side-btn" disabled={!canEdit || focusIdx < 0}
          onClick={onDelete}>DELETE</button>
        {!!autoArr && <button id="sp16-ember-arranger-source" type="button" className="sp16-ember-side-btn"
          aria-pressed={arrSource === 'auto'} onClick={onSource}>{arrSource === 'auto' ? 'AUTO ARR' : 'FILE'}</button>}
      </div>
      <div id="sp16-ember-arranger-table">
        <div className="sp16-ember-arr-cols"><span>NO.</span><span>POSITION</span><span>LENGTH</span><span>SCENE</span><span>PATTERN</span><span>REPEAT</span><span>BPM</span></div>
        <StepScroll id="sp16-ember-arranger-list" scrollRef={listRef} role="list" rowSelector=".sp16-ember-arr-row">
          {table.map((r, i) => (
            <button
              key={r.key} id={`sp16-ember-arranger-row-${i + 1}`} type="button" className="sp16-ember-arr-row" role="listitem"
              data-focus={focusIdx === i ? '1' : undefined} data-playing={playRow === i ? '1' : undefined} onClick={() => onRow(i)}
            >
              <span>{r.no}</span>
              <span>{r.position}</span>
              <span>{r.length}</span>
              <span>{`${r.scene} ${middleEllipsis(r.sceneName, 14)}`}</span>
              <span>{r.pattern}</span>
              <span>{r.repeat}</span>
              <span>{r.bpm}</span>
            </button>
          ))}
          {!table.length && <span id="sp16-ember-arranger-empty">NO ARRANGEMENT</span>}
          {!!table.length && <div id="sp16-ember-arranger-end">END OF ARRANGEMENT</div>}
          {canEdit && hasBanks && <div id="sp16-ember-arranger-bank-note"
            className="sp16-ember-arr-note">ROWS TAKE SCENES 01-16: BANK B-D SCENES CANNOT BE ARRANGED</div>}
        </StepScroll>
      </div>
    </div>
  );
}
