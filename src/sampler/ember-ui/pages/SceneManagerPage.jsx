'use client';

// SP-16 preview, EMBER view: SCENE MANAGER, PATTERN view. Left column PATTERN (live), SEQ. and TRACK (dim); a row of 16 scene cells (bank A-D) and a row
// of 16 pattern cells, each with a lamp; the follow action line; buttons NEW COPY, NEW EMPTY, SCENE BPM (live) and COPY, PASTE, DELETE, FILE (dim).
// Picks, banks, follow rules and new scenes all call the preview's own functions (`sm`); nothing here writes project data.
import React, { useEffect } from 'react';
import useArmedConfirm from '../../useArmedConfirm';
import StepScroll from '../../Sp16StepScroll';
import {
  sceneCells, patternCells, patternReadout, followLine, sceneTitle,
} from '../../sp16-ember-scene';
import { BANK_NAMES } from '../../sp16-bank-follow-timing-view';
import { middleEllipsis } from '../../sp16-preview-ui';

export function Cell({
  idPrefix, c, onPick, tag,
}) {
  return (
    <button
      id={`${idPrefix}-${c.i + 1}`} type="button" className="sp16-ember-sm-cell" data-exists={c.exists ? '1' : '0'} data-selected={c.selected ? '1' : undefined}
      data-focus={c.focus ? '1' : undefined} data-playing={c.playing ? '1' : undefined} aria-disabled={c.exists ? undefined : 'true'} onClick={() => onPick(c)}
    >
      <i className="sp16-ember-sm-lamp" />
      {tag ? <span className="sp16-ember-sm-tag">{tag}</span> : null}
      <span>{c.label}</span>
    </button>
  );
}

export default function SceneManagerPage({
  sm, focus, project, scene, pattern, scenesBySlot, hasBanks, onDim, onScenePopup, onPatternPopup, onBpm,
}) {
  const [delArmed, setDelArmed] = useArmedConfirm(2500); // DELETE asks once (SURE), then clears the shown pattern
  useEffect(() => { setDelArmed(false); }, [sm.dispScene, sm.dispPattern]);
  const sceneList = sceneCells(sm.bank, scenesBySlot, { sel: sm.selScene, playing: sm.dispScene, focus });
  const patternList = patternCells(scene, { sel: sm.dispPattern, playing: sm.dispPattern });
  const blocker = sm.blocker;
  const status = blocker || `${sm.sceneCount} SCENES, NEXT ${sm.nextText}`;
  return (
    <StepScroll id="sp16-ember-scene-manager" data-section="sp16-ember-scene-manager" fill nominal={44}>
      <div id="sp16-ember-scene-manager-side">
        <button id="sp16-ember-sm-view-pattern" type="button" className="sp16-ember-sm-btn" aria-pressed="true">PATTERN</button>
        <button id="sp16-ember-sm-view-seq" type="button" className="sp16-ember-sm-btn" data-live="0" aria-disabled="true"
          onClick={() => onDim('SEQ.')}>SEQ.</button>
        <button id="sp16-ember-sm-view-track" type="button" className="sp16-ember-sm-btn" data-live="0" aria-disabled="true"
          onClick={() => onDim('TRACK')}>TRACK</button>
      </div>
      <div id="sp16-ember-scene-manager-main">
        <div id="sp16-ember-sm-scene-head" className="sp16-ember-sm-head">
          <button id="sp16-ember-sm-scene-title" type="button"
            onClick={onScenePopup}>{middleEllipsis(project ? sceneTitle(sm.dispScene, scene?.name, hasBanks) : 'NO PROJECT', 28)}</button>
          <span id="sp16-ember-sm-bank-label">{`BANK ${BANK_NAMES[sm.bank]}`}</span>
        </div>
        <div id="sp16-ember-sm-scene-grid" className="sp16-ember-sm-grid" role="group" aria-label="Scenes">
          {sceneList.map((c) => <Cell key={c.slot} idPrefix="sp16-ember-scene-cell" c={c} onPick={sm.pickScene} />)}
        </div>
        <div id="sp16-ember-sm-pattern-head" className="sp16-ember-sm-head">
          <button id="sp16-ember-sm-pattern-title" type="button" onClick={onPatternPopup}>{patternReadout(pattern, sm.dispPattern)}</button>
        </div>
        <div id="sp16-ember-sm-pattern-grid" className="sp16-ember-sm-grid" role="group" aria-label="Patterns">
          {patternList.map((c) => <Cell key={c.i} idPrefix="sp16-ember-pattern-cell" c={c} tag={c.tag} onPick={sm.pickPatternCell} />)}
        </div>
        <div id="sp16-ember-scene-manager-follow">{followLine(sm.followScope, sm.followRule,
          { arr: sm.arr, hasTarget: !!scene && (sm.followScope === 'scene' || (!!pattern && !pattern.legacy)) })}</div>
        <div id="sp16-ember-scene-manager-actions">
          <button id="sp16-ember-sm-follow-scope" type="button" className="sp16-ember-sm-btn" aria-pressed={sm.followScope === 'scene'}
            onClick={() => sm.setFollowScope(sm.followScope === 'scene' ? 'pattern' : 'scene')}>
            {sm.followScope === 'scene' ? 'FOLLOW SCENE' : 'FOLLOW PTN'}
          </button>
          <button id="sp16-ember-sm-new-copy" type="button" className="sp16-ember-sm-btn" disabled={!!blocker}
            onClick={() => sm.newScene(false)}>NEW COPY</button>
          <button id="sp16-ember-sm-new-empty" type="button" className="sp16-ember-sm-btn" disabled={!!blocker}
            onClick={() => sm.newScene(true)}>NEW EMPTY</button>
          <button id="sp16-ember-sm-scene-bpm" type="button" className="sp16-ember-sm-btn" disabled={!scene} onClick={onBpm}>SCENE BPM</button>
          <button id="sp16-ember-sm-copy" type="button" className="sp16-ember-sm-btn" disabled={!pattern || pattern.legacy}
            onClick={sm.copyPattern}>COPY</button>
          <button id="sp16-ember-sm-paste" type="button" className="sp16-ember-sm-btn" disabled={!sm.ptnClip || !pattern || pattern.legacy}
            onClick={sm.pastePattern}>PASTE</button>
          <button id="sp16-ember-sm-delete" type="button" className="sp16-ember-sm-btn" aria-pressed={delArmed}
            disabled={!pattern || pattern.legacy}
            onClick={() => { if (delArmed) { setDelArmed(false); sm.deletePattern(); } else setDelArmed(true); }}>{delArmed ? 'SURE' : 'DELETE'}</button>
          <button id="sp16-ember-sm-file" type="button" className="sp16-ember-sm-btn" data-live="0" aria-disabled="true"
            onClick={() => onDim('FILE')}>FILE</button>
        </div>
        <div id="sp16-ember-scene-manager-status">{status}</div>
      </div>
    </StepScroll>
  );
}
