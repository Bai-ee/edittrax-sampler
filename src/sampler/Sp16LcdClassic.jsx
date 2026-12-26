'use client';

// SP-16 preview, classic view: the LCD glass (top bar, header fields, body, parameter row, soft keys and the EMBER edit strips).
// `lcd` is the session object Sp16Preview builds; EMBER mode draws a different glass from the same session.
import React from 'react';
import { buildClassicBody } from './Sp16LcdBody';
import { BANK_NAMES, newSceneBlocker, sceneLabel } from './sp16-bank-follow-timing-view';
import { Ico } from './Sp16LcdIcons';
import { SR_ONLY, dash, two } from './sp16-lcd-consts';
import Sp16BankRow from './Sp16BankRow';
import { LcdPageCount, LcdPhoneContext } from './Sp16StepScroll';
import Sp16FollowRow from './Sp16FollowRow';
import Sp16FxRow from './Sp16FxRow';
import Sp16PatternEditRow from './Sp16PatternEditRow';
import Sp16TimingRow from './Sp16TimingRow';
import Sp16ProbBlockRow from './Sp16ProbBlockRow';
import Sp16ClassicSample from './Sp16ClassicSample';
import Sp16SliceStrip, { SLICE_STRIP_CSS } from './Sp16SliceStrip';
import { TopCenter, TopStatus } from './Sp16LcdTop';
import { padRegionInfo } from './sp16-slice-edit';
import { clamp, lengthText, middleEllipsis, panLabel, pitchLabel, stretchLabel, triggerLabel } from './sp16-preview-ui';

export default function Sp16LcdClassic({ lcd }) {
  const {
    arr, autoShown, autoTweak, bank, bankInf, bpm, bpmEdit, bpmTouched, canSaveTempo, cycleEmberPage, decorative, dispPattern, dispScene, editBlock,
    editFocusOk, editLength, editProb, editVelocity, editedAny, emberPage, emberTag, favFolder, favItem, favRef, fileRef, flow, followRule,
    followScope, fxPage, goHome, hasBanks, inheritBpm, lcdMainRef, longPattern, newScene,
    nudgeBpm, onExit, onOpenInArrange, openArranger, openBrowse, openFolders, openInArrange, openTempoSaved, osd, osdApi, patEdit,
    patLength, pattern, paused, phone, playing, pressAutoArr, pressFav, previewSlot, project, reachBlocks, saveTempo,
    scene, selFace, selTrack, setBank, setBpmEdit, setEmberPage, setFollowScope, shift, showBlock, showBrowser, stepFieldRef, stepFollow, stepMode,
    stepTimingField, tempoSaved, tempoSaving, timingReset, timingValue, toggleBankPage, toggleBpmEdit, toggleFollowPage, toggleFxPage,
    toggleTimingPage, toggleTweakAB, tweakHeard, tweakNow, uiLock, view,
  } = lcd;
  // TRACK key: the TRACK pages take the body, the parameter row and the soft keys
  const trackPage = !!lcd.classicTrackOn && !showBrowser && view === 'play' && uiLock === 'open';
  const built = buildClassicBody(lcd);
  const body = trackPage ? <Sp16ClassicSample c={lcd.classicSample} track={selTrack} face={selFace} phone={!!phone} /> : built.body;
  const bodyKind = trackPage ? 'list' : built.bodyKind;
  const selPad = scene?.tracks?.[selTrack];
  const selRaw = lcd.tweakRaw(selTrack);
  const padInfo = padRegionInfo(selPad);
  // ARRANGER EDIT owns the bottom of the LCD: the soft keys would cover its strip
  const showSoft = !trackPage && uiLock === 'open' && !!project && !showBrowser && view !== 'folders' && view !== 'vox' && view !== 'favorites' && !(view === 'arranger' && lcd.arrEdit && lcd.arrSource === 'file') && !(stepMode === 'scene' && flow.phase !== 'off');
  const showParams = !trackPage && uiLock === 'open' && !showBrowser && view !== 'arranger' && view !== 'folders' && view !== 'vox' && view !== 'favorites' && !(stepMode === 'scene' && flow.phase !== 'off');
  return (
          <LcdPhoneContext.Provider value={!!phone}>
            <div id="sp16-preview-lcd-glass" data-screen={phone ? bodyKind : undefined}>
              {lcd.slice?.on && <style id="sp16-slice-strip-styles">{SLICE_STRIP_CSS}</style>}
              <div id="sp16-preview-lcd-topbar">
                <button id="sp16-preview-lcd-home" type="button" onClick={trackPage ? lcd.classicSample.close : goHome}>
                  {trackPage ? 'TRACK' : view === 'vox' ? 'VOX' : view === 'favorites' ? 'FAVORITES' : view === 'folders' ? 'FOLDERS' : showBrowser ? 'PROJECT' : view === 'arranger' ? 'ARRANGER' : stepMode === 'scene' && flow.phase !== 'off' ? 'SCENE' : 'HOME'}
                </button>
                <TopCenter osdApi={osdApi}><TopStatus lcd={lcd} /></TopCenter>
                {phone && editedAny && <span id="sp16-preview-lcd-edited-badge">EDITED</span>}
                {phone && onExit && (
                  <button id="sp16-preview-phone-exit-key" type="button" aria-label="Back to ARRANGE" onClick={onExit}>ARRANGE</button>
                )}
                <LcdPageCount />
                <div id="sp16-preview-lcd-flags">
                  <span className="sp16-flag">IN</span>
                  <span className="sp16-flag">OUT</span>
                  <i className="sp16-flag-dot" />
                  <i className="sp16-flag-play" data-on={playing ? '1' : '0'} data-paused={paused ? '1' : undefined} />
                  <span id="sp16-preview-lcd-sync-flag" className="sp16-flag" data-on={arr ? '1' : '0'}>{arr ? 'ARR' : 'SYNC'}</span>
                </div>
              </div>

              <div id="sp16-preview-lcd-header">
                <button id="sp16-preview-file-icon" type="button" className="sp16-field sp16-field-icon"
                  onClick={openBrowse}><Ico k="file" /><span style={SR_ONLY}>Browse files</span></button>
                <button id="sp16-preview-lcd-project-button" type="button" className="sp16-field"
                  style={{ width: fileRef?.preview ? 112 : 100, textAlign: 'left', alignItems: 'flex-start', font: 'inherit',
                  color: 'inherit', cursor: 'pointer' }} onClick={openBrowse}>
                  <span className="sp16-field-lbl">PROJECT</span>
                  <span id="sp16-preview-lcd-project" className="sp16-field-val" style={fileRef?.preview ? { fontSize: 8 } : undefined}>{project ? (fileRef?.preview ? `${fileRef.folderName ? 'FOLDER' : 'PREVIEW'}: ${middleEllipsis(fileRef.folderName || project.name, 9)}` : middleEllipsis(project.name, 14)) : dash}</span>
                </button>
                <button id="sp16-preview-lcd-bpm-field" type="button" className="sp16-field" style={{ width: 44 }} disabled={!project}
                  data-edit={bpmEdit ? '1' : undefined} data-edited={bpmTouched ? '1' : undefined} aria-pressed={!!bpmEdit}
                  onClick={toggleBpmEdit}><span className="sp16-field-lbl">BPM</span><span id="sp16-preview-lcd-bpm"
                  className="sp16-field-val">{Number.isFinite(bpm) ? Number(bpm).toFixed(1) : dash}</span></button>
                <div id="sp16-preview-lcd-quantize-field" className="sp16-field"
                  style={{ width: 52 }}><span className="sp16-field-lbl">QUANTIZE</span><span id="sp16-preview-lcd-quantize"
                  className="sp16-field-val" style={{ fontSize: 8 }}>PATTERN</span></div>
                <button id="sp16-preview-lcd-scene" type="button" className="sp16-field"
                  style={{ width: hasBanks ? 40 : 36, font: 'inherit', cursor: 'pointer' }} disabled={!project}
                  data-hot={previewSlot !== null ? '1' : undefined} data-edit={emberPage ? '1' : undefined}
                  aria-pressed={emberPage === 'bank'}
                  onClick={toggleBankPage}><span className="sp16-field-lbl">SCENE</span>{' '}<span className="sp16-field-val"
                  style={previewSlot !== null ? { color: '#ffd24a' } : undefined}>{sceneLabel(previewSlot ?? dispScene, hasBanks)}</span></button>
                <button id="sp16-preview-lcd-pattern" type="button" className="sp16-field" style={{ width: emberTag ? 78 : 44, font: 'inherit', cursor: 'pointer' }} disabled={!project} data-edit={emberPage === 'follow' ? '1' : undefined} aria-pressed={emberPage === 'follow'} onClick={toggleFollowPage}><span className="sp16-field-lbl">PATTERN</span>{' '}<span className="sp16-field-val">{two(dispPattern + 1)}</span>{emberTag && <span id="sp16-preview-lcd-ember-tag">EMBER</span>}</button>
                <div id="sp16-preview-lcd-step-field" className="sp16-field" style={{ width: 70 }}><span className="sp16-field-lbl">{phone ? 'STEP' : 'BAR.BEAT.STEP'}</span><span id="sp16-preview-lcd-step" className="sp16-field-val" ref={stepFieldRef}>{phone ? '1.1.1' : '001:01:01'}</span></div>
                <button id="sp16-preview-lcd-icon-arranger" type="button" className="sp16-field sp16-field-icon"
                  aria-pressed={view === 'arranger'} onClick={openArranger}><Ico k="arranger" /><span style={SR_ONLY}>Arranger</span></button>
                <button id="sp16-preview-lcd-icon-folders" type="button" className="sp16-field sp16-field-icon"
                  aria-pressed={view === 'folders'} disabled={uiLock !== 'open'}
                  onClick={openFolders}><Ico k="folders" /><span style={SR_ONLY}>Folders</span></button>
                {['mixer', 'route', 'gear'].map((k) => (
                  <button key={k} id={`sp16-preview-lcd-icon-${k}`} type="button" className="sp16-field sp16-field-icon"
                    aria-pressed={k === 'mixer' ? emberPage === 'fx' : undefined} disabled={k === 'mixer' && !project}
                    onClick={k === 'mixer' ? toggleFxPage : () => decorative(k.toUpperCase())}><Ico k={k} /><span style={SR_ONLY}>{k}</span></button>
                ))}
              </div>

              <div id="sp16-preview-lcd-main" ref={lcdMainRef} data-screen={phone ? bodyKind : undefined}>
                {body}
              </div>

              {showParams && (
                <div id="sp16-preview-lcd-bottom">
                  <div
                    id="sp16-preview-track-tab" role="button" tabIndex={0} aria-pressed={emberPage === 'timing'}
                      style={{ background: selFace.hasSample ? selFace.base : '#8d9099', cursor: 'pointer' }}
                    onClick={toggleTimingPage} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggleTimingPage(); } }}
                  >{phone ? `T${selTrack + 1}` : `TRACK ${selTrack + 1}`}</div>
                  {lcd.slice?.on ? (
                    <div id="sp16-preview-slice-row"><Sp16SliceStrip v={lcd.slice.view} phone={phone}
                      color={selFace.hasSample ? selFace.base : '#e9eaee'} /></div>
                  ) : (
                  <div id="sp16-preview-param-row">
                    <div className="sp16-param">
                      <span className="sp16-param-lbl" data-red="1">VOLUME</span>
                      <span className="sp16-param-val" id="sp16-preview-param-volume" data-tweaked={selRaw !== null ? '1' : undefined}>
                        {selRaw !== null ? selRaw : Number.isFinite(selPad?.volume) ? selPad.volume : dash}
                        <span className="sp16-param-bar"><i style={{ width: `${clamp((selRaw !== null ? selRaw : Number.isFinite(selPad?.volume) ? selPad.volume : 0) / 127, 0, 1) * 100}%`, display: 'block' }} /></span>
                      </span>
                    </div>
                    <div className="sp16-param"><span className="sp16-param-lbl" data-red="1">PAN</span><span className="sp16-param-val"
                      id="sp16-preview-param-pan">{selPad ? panLabel(selPad.pan) : dash}</span></div>
                    <div className="sp16-param"><span className="sp16-param-lbl">PITCH</span><span className="sp16-param-val"
                      id="sp16-preview-param-pitch">{selPad?.sample ? pitchLabel(selPad.pitchCent) : dash}</span></div>
                    <div className="sp16-param"><span className="sp16-param-lbl">{phone ? 'STRETCH' : 'TIME STRETCH'}</span><span className="sp16-param-val" id="sp16-preview-param-stretch">{selPad?.sample ? stretchLabel(selPad.stretchMode) : dash}</span></div>
                    <div className="sp16-param"><span className="sp16-param-lbl">LOOP</span><span className="sp16-param-val"
                      id="sp16-preview-param-loop">{selPad?.sample ? (selPad.bLoop ? 'ON' : 'OFF') : dash}</span></div>
                    <div className="sp16-param"><span className="sp16-param-lbl">{phone ? 'TRIG' : 'TRIGGER MODE'}</span><span className="sp16-param-val" id="sp16-preview-param-trigger">{selPad?.sample ? triggerLabel(selPad.triggerMode) : dash}</span></div>
                    {[['start', 'START', padInfo?.start], ['loop-start', phone ? 'LP START' : 'LOOP START', padInfo?.loop],
                      ['length', 'LENGTH', padInfo?.length], ['slices', 'SLICES', padInfo ? padInfo.slices || 'OFF' : undefined]].map(([k, lbl, v]) => (
                      <div key={k} className="sp16-param sp16-param-region"
                        id={`sp16-preview-param-${k}-cell`}><span className="sp16-param-lbl">{lbl}</span><span className="sp16-param-val"
                        id={`sp16-preview-param-${k}`}>{v ?? dash}</span></div>
                    ))}
                  </div>
                  )}
                </div>
              )}

              {showSoft && bpmEdit && (
                <div id="sp16-preview-bpm-edit-row" role="group" aria-label={`BPM edit, ${bpmEdit}`} data-target={bpmEdit}>
                  <button id="sp16-preview-bpm-edit-target" type="button" className="sp16-soft" title="Switch between the scene tempo and the project tempo" onClick={() => setBpmEdit(bpmEdit === 'scene' ? 'project' : 'scene')}>{bpmEdit === 'scene' ? `SCENE ${sceneLabel(dispScene, hasBanks)}` : 'PROJECT'}</button>
                  {[['minus-1', '-1', -1], ['minus-0-1', '-.1', -0.1], ['plus-0-1', '+.1', 0.1], ['plus-1', '+1', 1]].map(([id, label, d]) => (
                    <button key={id} id={`sp16-preview-bpm-${id}`} type="button" className="sp16-soft"
                      aria-label={`BPM ${d > 0 ? 'plus' : 'minus'} ${Math.abs(d)}`} disabled={!(bpmEdit === 'project' ? project : scene)}
                      onClick={() => nudgeBpm(d)}>{label}</button>
                  ))}
                  {bpmEdit === 'scene' && <button id="sp16-preview-bpm-inherit" type="button" className="sp16-soft"
                    aria-pressed={!(scene?.bpm > 0)} title="Scene follows the project tempo" onClick={inheritBpm}>INHERIT</button>}
                  <button id="sp16-preview-bpm-edit-done" type="button" className="sp16-soft" onClick={() => setBpmEdit(null)}>DONE</button>
                </div>
              )}
              {showSoft && !bpmEdit && !patEdit.armed && emberPage === 'bank' && (
                <Sp16BankRow
                  phone={phone} bank={bank} has={bankInf.has} next={bankInf.next} blocker={newSceneBlocker(bankInf)} sceneCount={project.scenes.length}
                  onBank={(b) => { setBank(b); osd(`BANK ${BANK_NAMES[b]}`); }} onNew={newScene} onPage={cycleEmberPage} onDone={() => setEmberPage(null)}
                />
              )}
              {showSoft && !bpmEdit && !patEdit.armed && emberPage === 'follow' && (
                <Sp16FollowRow
                  phone={phone} scope={followScope} rule={followRule} onScope={setFollowScope} onStep={stepFollow} onPage={cycleEmberPage}
                    onDone={() => setEmberPage(null)}
                />
              )}
              {showSoft && !bpmEdit && !patEdit.armed && emberPage === 'timing' && (
                <Sp16TimingRow
                  phone={phone} track={selTrack} value={timingValue} reset={timingReset} onStep={stepTimingField} onPage={cycleEmberPage}
                    onDone={() => setEmberPage(null)}
                />
              )}
              {showSoft && !bpmEdit && !patEdit.armed && emberPage === 'fx' && (
                <Sp16FxRow phone={phone} page={fxPage} track={selTrack} onPage={cycleEmberPage} onDone={() => setEmberPage(null)} />
              )}
              {showSoft && !bpmEdit && patEdit.armed && (
                <Sp16ProbBlockRow
                  phone={phone} hasFocus={editFocusOk} prob={editProb} onProb={(d) => patEdit.nudgeProb(d, editProb)} onProbOff={patEdit.defaultProb}
                  block={showBlock} blocks={reachBlocks} long={longPattern} onBlock={editBlock}
                />
              )}
              {showSoft && !bpmEdit && patEdit.armed && (
                <Sp16PatternEditRow
                  hasFocus={editFocusOk} velocity={editVelocity} length={patLength}
                  onVelocity={(d) => patEdit.nudgeVelocity(d, editVelocity, shift)} onVelocityDefault={patEdit.defaultVelocity} onLength={editLength}
                  onClear={() => { if (pattern && !pattern.legacy) patEdit.clearPattern(dispScene, dispPattern); else osd('NO PATTERN HERE'); }} onDone={() => patEdit.setArmed(false)}
                />
              )}
              {showSoft && !bpmEdit && !patEdit.armed && !emberPage && (
                <div id="sp16-preview-soft-keys">
                  <button id="sp16-preview-fav" type="button" className="sp16-soft" aria-pressed={!!favItem} disabled={!favRef}
                    aria-label={fileRef?.local ? 'FAV: LOCAL FILE' : undefined}
                    title={`Add to folder ${String(favFolder?.name || '').toUpperCase()}`} onClick={pressFav}>FAV</button>
                  <button id="sp16-preview-auto-tweak" type="button" className="sp16-soft" aria-pressed={!!tweakNow}
                    onClick={autoTweak}>{phone ? 'TWEAK' : 'AUTO TWEAK'}</button>
                  <button id="sp16-preview-auto-tweak-ab" type="button" className="sp16-soft" aria-pressed={!!tweakHeard}
                    data-side={tweakNow ? (tweakNow.heard ? 'B' : 'A') : undefined} disabled={!tweakNow}
                    onClick={toggleTweakAB}>{tweakNow ? (tweakNow.heard ? (phone ? 'A/B B' : 'A/B: B') : (phone ? 'A/B A' : 'A/B: A')) : 'A/B'}</button>
                  <button id="sp16-preview-auto-arr" type="button" className="sp16-soft" aria-pressed={autoShown}
                    onClick={pressAutoArr}>{phone ? 'A-ARR' : 'AUTO ARR'}</button>
                  <button id="sp16-preview-open-in-arrange" type="button" className="sp16-soft" disabled={!onOpenInArrange || !!fileRef?.local}
                    aria-label={fileRef?.local ? 'TO ARRANGE: LOCAL FILE' : undefined}
                    onClick={openInArrange}>{phone ? 'TO ARR' : 'TO ARRANGE'}</button>
                  {editedAny && !tempoSaved && (
                    <button id="sp16-preview-save-virtual" type="button" className="sp16-soft" disabled={!canSaveTempo || tempoSaving}
                      data-target={fileRef?.local ? 'file' : undefined}
                      onClick={saveTempo}>{phone ? 'SAVE' : fileRef?.local ? 'SAVE TO FILE' : fileRef?.rootId === 'usb' ? 'SAVE TO USB' : 'SAVE TO VIRTUAL'}</button>
                  )}
                  {tempoSaved && !fileRef?.local && ( // a download has nothing to open
                    <button id="sp16-preview-open-saved-virtual" type="button" className="sp16-soft"
                      disabled={!tempoSaved.rootId || !tempoSaved.path} title="Open the saved file"
                      onClick={openTempoSaved}>{phone ? 'OPEN' : 'OPEN SAVED'}</button>
                  )}
                </div>
              )}
            </div>
          </LcdPhoneContext.Provider>
  );
}
