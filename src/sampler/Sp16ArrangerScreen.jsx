'use client';

// SP-16 preview, classic view: the ARRANGER screen (arrangement rows and the edit row).
// Called as a plain function by Sp16LcdBody (not rendered as a component): no hooks in this file.
import React from 'react';
import { dash, two } from './sp16-lcd-consts';
import { middleEllipsis } from './sp16-preview-ui';
import Sp16ArrangementEditRow from './Sp16ArrangementEditRow';
import StepScroll from './Sp16StepScroll';

export function Sp16ArrangerScreen({
  arr,
  arrDelete,
  arrEdit,
  arrFileRows,
  arrFlag,
  arrInsert,
  arrMove,
  arrRows,
  arrSecs,
  arrSel,
  arrSelRow,
  arrSource,
  arrStep,
  autoArr,
  autoShown,
  hasBanks,
  live,
  meta,
  osd,
  playFromRow,
  project,
  scenesBySlot,
  setArrEdit,
  setArrSel,
  toggleArr,
  toggleArrSource,
}) {
  const playRow = live && arr && meta ? meta.arrRow : null;
  return (
    <div id="sp16-preview-arranger-screen">
      <div id="sp16-preview-arranger-top">
        <button id="sp16-preview-arranger-toggle" type="button" className="sp16-lcd-btn" data-quiet="1" aria-pressed={arr}
          onClick={() => { if (arrRows.length) { toggleArr(); osd(arr ? 'ARRANGEMENT OFF' : 'ARRANGEMENT ON'); } else osd('NO ARRANGEMENT'); }}>
          {`ARRANGEMENT ${arr ? 'ON' : 'OFF'}`}
        </button>
        <button id="sp16-preview-arranger-edit" type="button" className="sp16-lcd-btn" data-quiet="1" aria-pressed={arrEdit && !autoShown}
          disabled={autoShown} onClick={() => { setArrEdit((e) => !e); setArrSel(null); }}>EDIT</button>
        {!!autoArr && (
          <>
            <button id="sp16-preview-arranger-source" type="button" className="sp16-lcd-btn" data-quiet="1"
              aria-pressed={arrSource === 'file'} onClick={toggleArrSource}>FILE</button>
            <span id="sp16-preview-arranger-auto-info">{arrSource === 'auto' ? `AUTO ARR ${autoArr.seed}` : `FILE ROWS, AUTO ARR ${autoArr.seed} OFF`}</span>
          </>
        )}
      </div>
      <div className="sp16-arr-cols" data-sec={arrSecs ? '1' : undefined}><span /><span>NO.</span><span>SCENE</span><span>PATTERN</span><span>REPEAT</span><span>BPM</span>{arrSecs && <span>SECTION</span>}</div>
      <StepScroll id="sp16-preview-arranger-list" role="list" rowSelector=".sp16-arr-row">
        {arrRows.map((r, i) => (
          <button
            key={i} id={`sp16-preview-arranger-row-${i + 1}`} type="button" className="sp16-arr-row" role="listitem"
            data-playing={playRow === i ? '1' : undefined} data-sel={arrEdit && !autoShown && arrSel === r.row ? '1' : undefined}
              data-sec={arrSecs ? '1' : undefined}
            onClick={() => { if (arrEdit && !autoShown) setArrSel(r.row); else playFromRow(i); }}
          >
            <span>{playRow === i ? '>' : ''}</span>
            <span>{two(i + 1)}</span>
            <span>{`${two(r.scene + 1)} ${middleEllipsis(scenesBySlot.get(r.scene)?.name || '', arrSecs ? 14 : 24)}`}</span>
            <span>{two((Number.isInteger(r.pattern) ? r.pattern : 0) + 1)}</span>
            <span>{Math.max(1, r.repeats || 1)}</span>
            <span>{r.bpm > 0 ? Number(r.bpm).toFixed(1) : dash}</span>
            {arrSecs && <span className="sp16-arr-sec"
              id={`sp16-preview-arranger-section-${i + 1}`}>{arrSecs[i]?.first ? arrSecs[i].text.replace(/ P[\d/]+$/, '') : ''}</span>}
          </button>
        ))}
        {!arrRows.length && <span id="sp16-preview-arranger-empty" style={{ padding: 6 }}>NO ARRANGEMENT</span>}
        {!!arrRows.length && <div id="sp16-preview-arranger-end">END OF ARRANGEMENT</div>}
        {arrEdit && !autoShown && hasBanks && <div id="sp16-preview-arranger-bank-note">ROWS TAKE SCENES 01-16: BANK B-D SCENES CANNOT BE ARRANGED</div>}
      </StepScroll>
      {arrEdit && !autoShown && (
        <Sp16ArrangementEditRow
          row={arrSelRow} rowNo={arrSel === null ? 0 : arrSel + 1} rowCount={arrFileRows.length} arrOn={!!project.playArrangement}
          onStep={arrStep} onInsert={arrInsert} onDelete={arrDelete} onMove={arrMove} onArr={arrFlag}
        />
      )}
    </div>
  );
}
