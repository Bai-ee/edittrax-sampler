'use client';

// SP-16 preview, EMBER view: the SCENE and PATTERN pick pop-ups (opened from the SCENE / PATTERN boxes of the SCENE MANAGER) and the BPM / QUANTIZE pop-up
// (opened from the BPM box). A pick closes the pop-up. BPM edits call the preview's own tempo functions through `bpm`; TAP, SWING, KEY, QUANTIZE are drawn dim.
import React, { useEffect, useState } from 'react';
import EmberPopup from '../EmberPopup';
import { Cell } from './SceneManagerPage';
import {
  sceneCells, patternCells, bpmText, BPM_POPUP_TABS, BPM_TARGETS, BPM_STEPS, BPM_MIN, BPM_MAX,
} from '../../sp16-ember-scene';
import { BANK_NAMES } from '../../sp16-bank-follow-timing-view';

export function ScenePopup({
  sm, scenesBySlot, onClose,
}) {
  const cells = sceneCells(sm.bank, scenesBySlot, { sel: sm.selScene, playing: sm.dispScene });
  return (
    <EmberPopup id="sp16-ember-scene-popup" title="SCENE" onClose={onClose}>
      <div id="sp16-ember-scene-popup-banks" className="sp16-ember-pop-row">
        {BANK_NAMES.map((letter, b) => (
          <button
            key={letter} id={`sp16-ember-scene-popup-bank-${letter.toLowerCase()}`} type="button" className="sp16-ember-pop-btn" aria-pressed={b === sm.bank}
            disabled={!sm.bankInf.has[b]} onClick={() => sm.setBank(b)}
          >{`BANK ${letter}`}</button>
        ))}
      </div>
      <div id="sp16-ember-scene-popup-grid" className="sp16-ember-pop-grid">
        {cells.map((c) => <Cell key={c.slot} idPrefix="sp16-ember-scene-popup-cell" c={c} onPick={(x) => { if (sm.pickScene(x)) onClose(); }} />)}
      </div>
    </EmberPopup>
  );
}

export function PatternPopup({ sm, scene, onClose }) {
  const cells = patternCells(scene, { sel: sm.dispPattern, playing: sm.dispPattern });
  return (
    <EmberPopup id="sp16-ember-pattern-popup" title="PATTERN" onClose={onClose}>
      <div id="sp16-ember-pattern-popup-grid" className="sp16-ember-pop-grid">
        {cells.map((c) => <Cell key={c.i} idPrefix="sp16-ember-pattern-popup-cell" c={c} tag={c.tag}
          onPick={(x) => { if (sm.pickPatternCell(x)) onClose(); }} />)}
      </div>
    </EmberPopup>
  );
}

/**
 * `bpm`: { value, target, setTarget(t), nudge(delta), inherit(), touched, hasScene, onScene }. The tempo edit target is set while the pop-up is open
 * and cleared when it closes.
 */
export function BpmPopup({ bpm, initial, setEdit, onClose }) {
  const [target, setTargetState] = useState(initial === 'project' || !bpm.hasScene ? 'project' : 'scene');
  useEffect(() => { setEdit(target); }, [target, setEdit]);
  useEffect(() => () => setEdit(null), [setEdit]);
  const atMin = Number.isFinite(bpm.value) && bpm.value <= BPM_MIN;
  const atMax = Number.isFinite(bpm.value) && bpm.value >= BPM_MAX;
  const step = (d) => bpm.nudge(d);
  return (
    <EmberPopup id="sp16-ember-bpm-popup" title="BPM / QUANTIZE" onClose={onClose}>
      <div id="sp16-ember-bpm-tabs" className="sp16-ember-pop-row">
        {BPM_POPUP_TABS.map((t) => (
          <button
            key={t.id} id={`sp16-ember-bpm-tab-${t.id}`} type="button" className="sp16-ember-pop-btn" data-live={t.live ? '1' : '0'}
              aria-pressed={t.live ? true : undefined}
            aria-disabled={t.live ? undefined : 'true'} onClick={t.live ? undefined : () => bpm.onDim(t.label)}
          >{t.label}</button>
        ))}
      </div>
      <div id="sp16-ember-bpm-targets" className="sp16-ember-pop-row">
        {BPM_TARGETS.map((t) => (
          <button
            key={t.id} id={`sp16-ember-bpm-target-${t.id}`} type="button" className="sp16-ember-pop-btn" aria-pressed={target === t.id}
            disabled={t.id === 'scene' && !bpm.hasScene} onClick={() => setTargetState(t.id)}
          >{t.label}</button>
        ))}
      </div>
      <div id="sp16-ember-bpm-value" role="status">{bpmText(bpm.value)}</div>
      <div id="sp16-ember-bpm-steps" className="sp16-ember-pop-row">
        <button id="sp16-ember-bpm-minus-1" type="button" className="sp16-ember-pop-btn" disabled={atMin} onClick={() => step(-BPM_STEPS.coarse)}>-1</button>
        <button id="sp16-ember-bpm-minus-tenth" type="button" className="sp16-ember-pop-btn" disabled={atMin}
          onClick={() => step(-BPM_STEPS.fine)}>-0.1</button>
        <button id="sp16-ember-bpm-plus-tenth" type="button" className="sp16-ember-pop-btn" disabled={atMax} onClick={() => step(BPM_STEPS.fine)}>+0.1</button>
        <button id="sp16-ember-bpm-plus-1" type="button" className="sp16-ember-pop-btn" disabled={atMax} onClick={() => step(BPM_STEPS.coarse)}>+1</button>
      </div>
      <div id="sp16-ember-bpm-actions-row" className="sp16-ember-pop-row">
        <button id="sp16-ember-bpm-inherit" type="button" className="sp16-ember-pop-btn" disabled={target !== 'scene' || !bpm.hasScene}
          onClick={bpm.inherit}>FOLLOW PROJECT</button>
        <button id="sp16-ember-bpm-ok" type="button" className="sp16-ember-pop-btn" onClick={onClose}>OK</button>
      </div>
      <span id="sp16-ember-bpm-note">SELECTOR: 1 BPM A CLICK, SHIFT 0.1. NEEDS SAVE TO KEEP.</span>
    </EmberPopup>
  );
}
