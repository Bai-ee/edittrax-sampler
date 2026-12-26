'use client';

// SP-16 preview: the 16 step keys (steps, scenes or patterns, by mode) and the four bar keys with their LEDs.
import React from 'react';
import { two, SR_ONLY } from './sp16-lcd-consts';
import {
  boxStyle, stepNoBox, stepKeyBox, barNoBox, barLedBox, barKeyBox,
} from './sp16-preview-ui';

export function Sp16StepKeys({
  keys, stepMode, flow, keySlot, scenesBySlot, selScene, dispScene, previewSlot, padKeyTint, patScene, flowScene, dispPattern, playing, arr, selPattern,
  evSteps, slice, showBrowser, lengthMode, lenMode, pattern, viewMode, patEdit, editFocusOk, stepTint, phone, layoutBoxes, stepKeyEls, project,
    emberSeq, onStepKey, onEditStep,
}) {
  return keys.map((k, i) => {
    const n = i + 1;
    let ev = false;
    let sel = false;
    let pending = false;
    let out = false;
    let tint = stepTint;
    let clickable = false;
    let editable = false; // REC armed (or the EMBER SEQUENCE page up): a tap toggles the step
    let lenKey = false;
    let focused = false; // the step the VELOCITY control edits
    let face = null;
    let sliceNo = null; // SLICE mode: the slice this step plays (1-based)
    let state;
    if (stepMode === 'scene' && flow.phase === 'scene') {
      const slot = keySlot(i);
      const sc = scenesBySlot.get(slot);
      const filledScene = !!sc && !sc.empty;
      sel = slot === selScene; clickable = !!sc;
      tint = padKeyTint(i); // step key n wears pad n's colour
      // chosen / playing scene bright, other filled scenes dim, empty unlit
      state = !filledScene ? 'off' : (slot === selScene || slot === dispScene || slot === previewSlot) ? 'bright' : 'dim';
      ev = state === 'bright';
      face = 'scene';
    } else if (stepMode === 'scene' || stepMode === 'pattern') {
      const ps = patScene;
      const patt = ps?.patterns?.find((p) => p.index === i);
      clickable = !!patt;
      sel = flowScene ? false : i === dispPattern;
      pending = !flowScene && playing && !arr && i === selPattern && selPattern !== dispPattern;
      tint = padKeyTint(i); // step key n wears pad n's colour (the file has no per-pattern colour)
      state = !patt ? 'off' : (sel || pending) ? 'bright' : patt.events.length ? 'dim' : 'off'; // current pattern bright, patterns with events dim, empty unlit
      ev = state === 'bright';
      face = 'pattern';
    } else {
      ev = evSteps.has(k.step); out = !k.inRange;
      if (ev && slice.stepSlices.has(k.step)) sliceNo = slice.stepSlices.get(k.step) + 1;
      editable = !showBrowser && stepMode === 'steps' && !lengthMode && lenMode !== 2 && !!pattern && !pattern.legacy && k.inRange;
      // EMBER LENGTH / TRACK LENGTH: the key sets a length
      lenKey = viewMode === 'ember' && lenMode > 0 && stepMode === 'steps' && !!pattern && !pattern.legacy && (lenMode === 1 || k.inRange);
      focused = editable && editFocusOk && patEdit.focus.step === k.step;
    }
    return (
      <React.Fragment key={i}>
        {!phone && <span className="sp16-step-no" data-box={n % 4 === 1 ? '1' : undefined} style={boxStyle(stepNoBox(i, layoutBoxes))}><span>{n}</span></span>}
        <button
          id={`sp16-preview-step-key-${n}`} type="button" className="sp16-step-key" ref={(el) => { stepKeyEls.current[i] = el; }}
          data-ev={ev ? '1' : undefined} data-sel={sel ? '1' : undefined} data-out={out ? '1' : undefined} data-pending={pending ? '1' : undefined}
          data-len={lengthMode ? '1' : undefined} data-slice={sliceNo ?? undefined} data-state={state} data-color={tint}
            data-edit={editable ? '1' : undefined} data-focus={focused ? '1' : undefined}
          disabled={!project} style={{ ...(phone ? null : boxStyle(stepKeyBox(i, layoutBoxes))), '--tint': tint }}
            aria-pressed={stepMode === 'steps' ? (editable ? ev : undefined) : sel}
          onPointerDown={editable || lenKey ? () => emberSeq.holdStep(k.step, ev) : undefined}
            onPointerUp={editable || lenKey ? () => emberSeq.releaseStep(k.step) : undefined}
            onPointerLeave={editable || lenKey ? () => emberSeq.releaseStep(k.step) : undefined}
            onPointerCancel={editable || lenKey ? () => emberSeq.releaseStep(k.step) : undefined}
          onClick={() => { if (clickable) onStepKey(i); else if (lenKey) emberSeq.pressStep(k.step, ev); else if (editable) onEditStep(k.step, ev); }}
        >
          {face === 'scene' && <span id={`sp16-preview-scene-key-${n}`} className="sp16-step-face">{two(n)}</span>}
          {face === 'pattern' && <span id={`sp16-preview-pattern-key-${n}`} className="sp16-step-face">{two(n)}</span>}
          {sliceNo !== null && <span id={`sp16-preview-step-key-${n}-slice`} className="sp16-step-face" data-kind="slice">{two(sliceNo)}</span>}
          {phone && !face && sliceNo === null && <span id={`sp16-preview-step-key-${n}-no`} className="sp16-step-face">{two(n)}</span>}
        </button>
      </React.Fragment>
    );
  });
}

export function Sp16BarKeys({
  barStates, phone, layoutBoxes, barLedEls, project, onBarKey,
}) {
  const barCell = (i, kids) => (phone ? <span key={i} id={`sp16-preview-bar-cell-${i + 1}`}
    className="sp16-bar-cell">{kids}</span> : <React.Fragment key={i}>{kids}</React.Fragment>);
  return [0, 1, 2, 3].map((i) => barCell(i, (
    <>
      {!phone && <span id={`sp16-preview-bar-no-${i + 1}`} className="sp16-bar-no" aria-hidden="true" style={boxStyle(barNoBox(i, layoutBoxes))}>{i + 1}</span>}
      <span id={`sp16-preview-bar-led-${i + 1}`} className="sp16-bar-led" ref={(el) => { barLedEls.current[i] = el; }} data-on="0"
        style={phone ? undefined : boxStyle(barLedBox(i, layoutBoxes))} />
      <button
        id={`sp16-preview-bar-key-${i + 1}`} type="button" className="sp16-bar-key" style={phone ? undefined : boxStyle(barKeyBox(i, layoutBoxes))}
        data-out={barStates[i].inRange ? undefined : '1'} data-blue={barStates[i].blue ? '1' : undefined}
        aria-pressed={barStates[i].pressed} disabled={!project} onClick={() => onBarKey(i)}
      >
        <span style={phone ? undefined : SR_ONLY}>{i + 1}</span>
      </button>
    </>
  )));
}
