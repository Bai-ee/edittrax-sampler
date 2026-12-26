'use client';

// SP-16 preview: the drawn unit (top row, pads, key rows, step and bar keys, LCD, encoders, right column, phone drawer).
// A plain render function called from Sp16Preview, not a component: the elements belong to Sp16Preview, as when they were inline.
import Sp16LcdClassic from './Sp16LcdClassic';
import Sp16LcdEmber from './ember-ui/Sp16LcdEmber';
import ViewSwitch from './ember-ui/ViewSwitch';
import { Encoder } from './Sp16Knob';
import { Sp16StepKeys, Sp16BarKeys } from './Sp16StepKeys';
import Sp16PhoneDrawer from './Sp16PhoneDrawer';
import Sp16PadGrid from './Sp16PadGrid';
import Sp16TopRow from './Sp16TopRow';
import Sp16Boot from './Sp16Boot';
import Sp16LoadPanel from './Sp16LoadPanel';
import { SR_ONLY } from './sp16-lcd-consts';
import { LAYOUT, PHONE_NAV_KEYS, PHONE_MODE_KEYS, boxStyle, keyRowBox, encoderBox } from './sp16-preview-ui';

const KEY_ROW = [
  { id: 'track', label: 'TRACK' }, { id: 'mute', label: 'MUTE' }, { id: 'slice', label: 'SLICE' }, { id: 'scale', label: 'SCALE' },
  { id: 'shift', label: 'SHIFT' }, { id: 'rec', label: 'REC', tone: 'rec' }, { id: 'stop', label: 'STOP' }, { id: 'play', label: 'PLAY' },
  { id: 'scene-mode', label: 'SCENE' }, { id: 'pattern', label: 'PATTERN' },
];

export function renderSp16Stage({
  classicTrackOn, viewMode, project, decorative, view, setView, classicSample, muteMode, onMuteKey, slice, setShift, shift, patEdit, toggleRec,
  onStopKey, playing, onPlayKey, stepMode, onSceneKey, lengthMode, onPatternKey, stepLock, ember, backKey, openBrowse, layoutBoxes, curSceneTint, paused, keys,
  flow, keySlot, scenesBySlot, selScene, dispScene, previewSlot, padKeyTint, patScene, flowScene, dispPattern, arr, selPattern, evSteps, showBrowser,
  lenMode, pattern, editFocusOk, stepTint, phone, stepKeyEls, emberSeq, onStepKey, onEditStep, barStates, barLedEls, onBarKey, drawer, phoneBoxes,
  setViewMode, UW, UH, scale, layoutKey, setKnob, osd, overLed, fxOn, toggleFx, usb, usbStop, usbWake, padFace, selFace, selTrack, padEls, hitPad,
  lcd, lock, listBusy, loadMsg, sampleProgress, busyLabel, busyFrac, sliceKnobs, cycleLoad, encoderReadout, sliceJog, jogDelta, jogPress,
}) {
  const keyDefs = [
    { ...KEY_ROW[0], on: classicTrackOn,
      onClick: () => { if (viewMode === 'ember' || !project) decorative('TRACK'); else { if (view !== 'play') setView('play'); classicSample.toggle(); } } },
    { ...KEY_ROW[1], on: muteMode, onClick: onMuteKey },
    { ...KEY_ROW[2], on: slice.on, onClick: slice.key },
    { ...KEY_ROW[3], onClick: () => decorative('SCALE') },
    { ...KEY_ROW[4], on: shift, onClick: () => setShift((v) => !v) },
    { ...KEY_ROW[5], on: patEdit.armed, onClick: toggleRec },
    { ...KEY_ROW[6], onClick: onStopKey },
    { ...KEY_ROW[7], on: playing, onClick: onPlayKey },
    { ...KEY_ROW[8], on: stepMode === 'scene', onClick: onSceneKey },
    { ...KEY_ROW[9], on: stepMode === 'pattern' || lengthMode, onClick: onPatternKey },
  ];
  const renderPhoneKey = (k) => {
    if (k === 'back') return <button key="back" id="sp16-preview-back-key" type="button" className="sp16-key"
      onClick={stepLock.held ? stepLock.clearLocks : ember.on ? ember.back : backKey}><span>BACK</span></button>;
    if (k === 'home') return <button key="home" id="sp16-preview-home-key" type="button" className="sp16-key"
      onClick={ember.on ? ember.homeKey : openBrowse}><span>HOME</span></button>;
    return renderKey(keyDefs[k], k, false);
  };
  const renderKey = (k, i, boxed) => (
    <button
      key={k.id} id={`sp16-preview-${k.id}-key`} type="button" className="sp16-key" data-tone={k.tone}
        style={{ ...(boxed ? boxStyle(keyRowBox(i, layoutBoxes)) : null),
          ...(k.id === 'scene-mode' || k.id === 'pattern' ? { '--key-tint': curSceneTint } : null) }}
      data-paused={k.id === 'play' && paused ? '1' : undefined}
      data-lit={k.id === 'scene-mode' || k.id === 'pattern' ? '1' : undefined}
        data-color={k.id === 'scene-mode' || k.id === 'pattern' ? curSceneTint : undefined}
      aria-pressed={k.on === undefined ? undefined : !!k.on} onClick={k.onClick} disabled={k.id === 'shift' && !project}
    >
      {k.id === 'rec' && <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><circle cx="6" cy="6" r="5" fill="#ff4a3a" /></svg>}
      {k.id === 'stop' && <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><rect x="1.5" y="1.5" width="9" height="9" fill="#f4f5f7" /></svg>}
      {k.id === 'play' && <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M2 1l9 5-9 5z" fill="#42ee6b" /></svg>}
      <span style={['rec', 'stop', 'play'].includes(k.id) ? SR_ONLY : undefined}>{k.label}</span>
    </button>
  );

  const stepKeysEl = (
    <Sp16StepKeys
      keys={keys} stepMode={stepMode} flow={flow} keySlot={keySlot} scenesBySlot={scenesBySlot} selScene={selScene} dispScene={dispScene}
        previewSlot={previewSlot}
      padKeyTint={padKeyTint} patScene={patScene} flowScene={flowScene} dispPattern={dispPattern} playing={playing} arr={arr} selPattern={selPattern}
      evSteps={evSteps} slice={slice} showBrowser={showBrowser} lengthMode={lengthMode} lenMode={lenMode} pattern={pattern} viewMode={viewMode}
      patEdit={patEdit} editFocusOk={editFocusOk} stepTint={stepTint} phone={phone} layoutBoxes={layoutBoxes} stepKeyEls={stepKeyEls} project={project}
      emberSeq={emberSeq} onStepKey={onStepKey} onEditStep={onEditStep}
    />
  );
  const barKeysEl = <Sp16BarKeys barStates={barStates} phone={phone} layoutBoxes={layoutBoxes} barLedEls={barLedEls} project={project} onBarKey={onBarKey} />;

  // ── phone: the SEQUENCE drawer (peek: handle zone, LENGTH + bar keys, transport; pulled up: the 16 step keys + the view switch) ──
  const drawerEl = phone && (
    <Sp16PhoneDrawer
      drawer={drawer} phoneBoxes={phoneBoxes} viewMode={viewMode} setViewMode={setViewMode} stepMode={stepMode} flow={flow}
      stepKeys={stepKeysEl} barKeys={barKeysEl} transportKeys={[4, 5, 6, 7].map((i) => renderKey(keyDefs[i], i, false))}
    />
  );

  return (
    <div id="sp16-preview-stage" style={{ width: UW * (phone ? 1 : scale), height: UH * (phone ? 1 : scale) }}>
      <div id="sp16-preview-unit" data-layout={layoutKey} data-scale={scale.toFixed(3)}
        style={phone ? { width: UW, height: UH } : { transform: `scale(${scale})` }}>

        {!phone && (
          <Sp16TopRow setKnob={setKnob} osd={osd} overLed={overLed} fxOn={fxOn} toggleFx={toggleFx} usb={usb} usbStop={usbStop} usbWake={usbWake} />
        )}

        {/* ── pads ── */}
        <Sp16PadGrid slice={slice} padFace={padFace} selFace={selFace} selTrack={selTrack} layoutBoxes={layoutBoxes} phone={phone}
          padEls={padEls} hitPad={hitPad} />

        {/* ── button row: TRACK MUTE SLICE SCALE | SHIFT REC STOP PLAY | SCENE PATTERN (+ LENGTH plate). Phone: nav row, mode row and the drawer instead ── */}
        {!phone && (
          <div id="sp16-preview-key-row" role="group" aria-label="Keys">
            {keyDefs.map((k, i) => renderKey(k, i, true))}
            <span id="sp16-preview-length-plate" className="sp16-cap" style={{ ...boxStyle(layoutBoxes.lengthPlate), fontSize: 7 }}>LENGTH</span>
          </div>
        )}
        {phone && (
          <>
            <div id="sp16-preview-phone-key-row" role="group" aria-label="Navigation keys" style={boxStyle(layoutBoxes.navRow)}>
              {PHONE_NAV_KEYS.map((k) => renderPhoneKey(k))}
            </div>
            <div id="sp16-preview-phone-mode-row" role="group" aria-label="Pad modes" style={boxStyle(layoutBoxes.modeRow)}>
              {PHONE_MODE_KEYS.map((k) => renderPhoneKey(k))}
            </div>
          </>
        )}

        {/* ── step keys (steps / scenes / patterns) and the bar keys; phone: they live in the drawer ── */}
        {!phone && (
          <div id="sp16-preview-step-row" role="group"
            aria-label={stepMode === 'scene' && flow.phase === 'scene' ? 'Scenes' : stepMode === 'steps' ? 'Steps' : 'Patterns'}>
            {stepKeysEl}
            {barKeysEl}
          </div>
        )}

        {/* ── screen ── */}
        <div id="sp16-preview-lcd" style={boxStyle(layoutBoxes.lcd)} data-playing={playing ? '1' : '0'}>
          {viewMode === 'ember' ? <Sp16LcdEmber lcd={lcd} /> : <Sp16LcdClassic lcd={lcd} />}
          <Sp16Boot lock={lock} listBusy={listBusy} loadMsg={loadMsg} loaded={!!project} sampleText={sampleProgress} />
          <Sp16LoadPanel loadMsg={loadMsg} sampleText={sampleProgress} busyLabel={busyLabel} busyFrac={busyFrac} />
        </div>

        {/* ── encoders under the screen ── */}
        {!phone && (
        <div id="sp16-preview-encoder-row">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <Encoder
              key={i} id={`sp16-preview-encoder-${i + 1}`} box={encoderBox(i, layoutBoxes)}
              onDelta={ember.on || stepLock.held || sliceKnobs ? (n) => ember.dockTurn(i,
                n) : showBrowser ? (n) => cycleLoad(Math.sign(n)) : () => encoderReadout(i)}
                onPress={() => (ember.on || sliceKnobs ? ember.dockTurn(i, 0) : showBrowser ? cycleLoad(1) : encoderReadout(i))}
            />
          ))}
        </div>
        )}

        {/* ── right of the screen ── */}
        <div id="sp16-preview-right-column">
          {!phone && <span id="sp16-preview-back-cap" className="sp16-cap sp16-abs sp16-cap-mid" style={boxStyle(LAYOUT.backCap)}>BACK</span>}
          {!phone && <button id="sp16-preview-back-key" type="button" className="sp16-key sp16-key-sm" style={boxStyle(LAYOUT.backKey)}
            onClick={stepLock.held ? stepLock.clearLocks : ember.on ? ember.back : backKey}><span style={SR_ONLY}>BACK</span></button>}
          {!phone && <span id="sp16-preview-home-cap" className="sp16-cap sp16-abs sp16-cap-mid" style={boxStyle(LAYOUT.homeCap)}>HOME</span>}
          {!phone && <button id="sp16-preview-home-key" type="button" className="sp16-key sp16-key-sm" style={boxStyle(LAYOUT.homeKey)}
            onClick={ember.on ? ember.homeKey : openBrowse}><span style={SR_ONLY}>HOME</span></button>}
          {!phone && (
            <>
              <Encoder id="sp16-preview-jog" box={LAYOUT.jog} onDelta={sliceJog ? slice.jog : ember.on ? ember.jog : jogDelta}
                onPress={ember.on ? ember.jogPress : jogPress} />
              <div id="sp16-preview-model-badge" style={boxStyle(LAYOUT.badge)}>
                <span id="sp16-preview-model-name">SP-16 PREVIEW</span>
                <span id="sp16-preview-model-line">STEP SAMPLER</span>
                <ViewSwitch mode={viewMode} onChange={setViewMode} />
              </div>
            </>
          )}
        </div>
        {drawerEl}
      </div>
    </div>
  );
}
