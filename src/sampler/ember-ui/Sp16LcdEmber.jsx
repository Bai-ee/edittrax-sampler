'use client';

// SP-16 preview, EMBER view: the LCD glass drawn in EMBER's page structure (top line, header, body, dock). Same session as the classic glass:
// `lcd` is the object Sp16Preview builds, `lcd.ember` the navigation from useEmberSession. Screens EMBER has no page for yet (the OPEN list, FOLDERS,
// FAVORITES, VOX, the SCENE select and the key / status notes) are the classic bodies, drawn inside this frame.
import React from 'react';
import { buildClassicBody } from '../Sp16LcdBody';
import { TopCenter, TopStatus } from '../Sp16LcdTop';
import { LcdPageCount, LcdPhoneContext } from '../Sp16StepScroll';
import EmberHeader from './EmberHeader';
import EmberDock from './EmberDock';
import Sp16SliceStrip, { SLICE_STRIP_CSS } from '../Sp16SliceStrip';
import HomePage from './pages/HomePage';
import TrackMenuPage from './pages/TrackMenuPage';
import ArrangerPage from './pages/ArrangerPage';
import SequencePage from './pages/SequencePage';
import LengthPopup from './pages/LengthPopup';
import SoundPages from './pages/SoundPages';
import BrowsePage from './pages/BrowsePage';
import SamplingPage from './pages/SamplingPage';
import { EMBER_SAMPLE_CSS } from './ember-sample-css';
import { ListPage, AboutPopup } from './pages/ListPages';
import SceneManagerPage from './pages/SceneManagerPage';
import { ScenePopup, PatternPopup, BpmPopup } from './pages/ScenePopups';
import { isSoundPage } from '../sp16-ember-fx';
import { EMBER_CSS } from './ember-css';
import { EMBER_ICONS_CSS, EMBER_ICON_STYLE } from './ember-icons';
import { SCENE_CSS } from './pages/scene-css';
import { EMBER_SEQ_CSS } from './ember-seq-css';
import { pathTail } from '../sp16-ember-nav';
import { dash } from '../sp16-lcd-consts';
import { sceneLabel } from '../sp16-bank-follow-timing-view';

// Phone list pages: the header folds into the top line (only the project / back button stays) so the list gets the LCD height.
const COMPACT_PHONE_PAGES = ['arranger', 'project', 'utility', 'display', 'apps', 'tools'];

function EmberBody({ lcd }) {
  const {
    ember: e, padFace, tileEls, selTrack, barL, barR, evSteps, keys, scene, viewMode, project, hasBanks, arr, autoArr, arrSource, scenesBySlot,
  } = lcd;
  const page = e.page;
  if (page === 'home') return <HomePage padFace={padFace} tileEls={tileEls} selTrack={selTrack} onTrack={e.tapTrack} barL={barL} barR={barR} />;
  if (page === 'trackmenu') return <TrackMenuPage face={padFace(selTrack)} track={selTrack} focus={e.focus} keys={keys} evSteps={evSteps} onTile={e.tapTile} />;
  if (page === 'sequence') return <SequencePage face={padFace(selTrack)} track={selTrack} seq={lcd.emberSeq} onDim={lcd.decorative} phone={lcd.phone} />;
  if (page === 'arranger') {
    return (
      <ArrangerPage
        table={e.table} focusIdx={e.focusIdx} arr={arr} playRow={e.playRow} autoArr={autoArr} arrSource={arrSource} canEdit={arrSource === 'file' && !!scene}
        hasBanks={hasBanks} hasClip={!!lcd.arrClip} onRow={e.tapArrRow} onToggleArr={lcd.toggleArrFromEmber} onInsert={lcd.arrInsert}
          onDelete={lcd.arrDelete} onCopy={lcd.arrCopy} onPaste={lcd.arrPaste} onSource={lcd.toggleArrSource}
      />
    );
  }
  if (page === 'scenemanager') {
    return (
      <SceneManagerPage
        sm={e.sm} focus={e.focus} project={project} scene={lcd.scene} pattern={lcd.pattern} scenesBySlot={scenesBySlot} hasBanks={hasBanks}
          onDim={lcd.decorative}
        onScenePopup={() => e.openPopup('scene')} onPatternPopup={() => e.openPopup('pattern')} onBpm={() => e.openPopup('bpm')}
      />
    );
  }
  if (isSoundPage(page)) return <SoundPages lcd={lcd} />;
  if (page === 'browse') return <BrowsePage b={e.browse} track={selTrack} face={padFace(selTrack)} phone={lcd.phone} auditionState={e.auditionState} />;
  if (page === 'sampling') return <SamplingPage sampling={e.sampling} tools={e.sampleTools} track={selTrack} face={padFace(selTrack)}
    phone={lcd.phone} auditionState={e.auditionState} onStop={e.stopAudition} />;
  const listPage = page === 'about' ? 'apps' : page;
  return (
    <>
      <ListPage
        page={listPage} focus={e.focus} projectName={project?.name} viewMode={viewMode} rowLive={e.rowLive} onTap={e.tapRow}
      />
      {page === 'about' && <AboutPopup onClose={e.back} />}
    </>
  );
}

export default function Sp16LcdEmber({ lcd }) {
  const {
    ember: e, phone, osdApi, stepFieldRef, project, dispScene, dispPattern, bpm, hasBanks, previewSlot, view, lcdMainRef, patEdit, playing,
      paused, arr, patLength,
  } = lcd;
  const classicBody = e.classic ? buildClassicBody(lcd) : null;
  const glassScreen = phone ? (classicBody ? classicBody.bodyKind : 'ember') : undefined;
  const topPage = e.nav.stack[e.nav.stack.length - 1];
  return (
    <LcdPhoneContext.Provider value={!!phone}>
    <div id="sp16-preview-lcd-glass" data-screen={glassScreen} data-view="ember">
      <style id="sp16-ember-styles">{EMBER_CSS}</style>
      <style id="sp16-ember-scene-styles">{SCENE_CSS}</style>
      <style id="sp16-ember-seq-styles">{EMBER_SEQ_CSS}</style>
      <style id="sp16-ember-icon-styles">{EMBER_ICONS_CSS}</style>
      <style id="sp16-ember-sample-styles">{EMBER_SAMPLE_CSS}</style>
      <style id="sp16-slice-strip-styles">{SLICE_STRIP_CSS}</style>
      <div id="sp16-ember-screen" data-ico={EMBER_ICON_STYLE} data-layout={phone ? 'phone' : 'desktop'}
        data-compact={phone && !classicBody && COMPACT_PHONE_PAGES.includes(e.page) ? '1' : undefined}>
        <div id="sp16-ember-topline">
          <span id="sp16-ember-path">{phone ? pathTail(e.path, 2) : e.path}</span>
          <TopCenter osdApi={osdApi} id="sp16-ember-topcenter" osdId="sp16-ember-osd"><TopStatus lcd={lcd} /></TopCenter>
          <LcdPageCount />
          <div id="sp16-ember-topflags">
            <span id="sp16-ember-key-readout">KEY {dash}</span>
            <span className="sp16-ember-flag" data-phone="hide">IN</span>
            <span className="sp16-ember-flag" data-phone="hide">OUT</span>
            <span id="sp16-ember-flag-rec" className="sp16-ember-flag" data-tone="rec" data-on={patEdit.armed ? '1' : '0'}>REC</span>
            <span id="sp16-ember-flag-play" className="sp16-ember-flag" data-tone="play" data-on={playing ? '1' : '0'}
              data-paused={paused ? '1' : undefined}>PLAY</span>
            {arr && <span id="sp16-ember-flag-arr" className="sp16-ember-flag" data-on="1">ARR</span>}
          </div>
        </div>
        <EmberHeader
          slots={e.slots} phone={phone} project={project} bpmText={Number.isFinite(bpm) ? Number(bpm).toFixed(2) : dash}
          sceneText={project ? sceneLabel(previewSlot ?? dispScene, hasBanks) : dash} patternText={project ? String(dispPattern + 1).padStart(2, '0') : dash}
          stepFieldRef={stepFieldRef} view={view} topPage={topPage} onProject={() => e.go('project')} onBack={e.back} onPage={e.pageButton}
          onPosition={e.openLength}
          onBpm={() => e.openPopup('bpm')}
          onScenePattern={(half) => (e.page === 'scenemanager' && half ? e.openPopup(half) : e.openSceneManager())}
        />
        {lcd.emberSeq.modeText && <div id="sp16-ember-mode-row"><span id="sp16-ember-mode-text">{lcd.emberSeq.modeText}</span></div>}
        <div id="sp16-ember-body" data-page={e.page}>
          {classicBody ? (
            <div id="sp16-preview-lcd-main" ref={lcdMainRef} data-screen={phone ? classicBody.bodyKind : undefined}>
              {classicBody.body}
            </div>
          ) : <EmberBody lcd={lcd} />}
          {!classicBody && e.popup === 'scene' && <ScenePopup sm={e.sm} scenesBySlot={lcd.scenesBySlot} onClose={e.closePopup} />}
          {!classicBody && e.popup === 'pattern' && <PatternPopup sm={e.sm} scene={lcd.scene} onClose={e.closePopup} />}
          {!classicBody && e.popup === 'bpm' && (
            <BpmPopup
              bpm={{ value: lcd.bpm, nudge: lcd.nudgeBpm, inherit: lcd.inheritBpm, touched: lcd.bpmTouched, hasScene: !!lcd.scene, onDim: lcd.decorative }}
              initial="scene" setEdit={lcd.setBpmEdit} onClose={e.closePopup}
            />
          )}
        </div>
        {!classicBody && e.nav.popup === 'length' && (
          <LengthPopup length={patLength} phone={phone}
            onApply={(n) => { lcd.emberSeq.setPatternLength(n); e.dispatch({ type: 'closePopup' }); }} onClose={() => e.dispatch({ type: 'closePopup' })} />
        )}
        {!classicBody && (
          <EmberDock
            tab={e.tab} cells={e.cells} phone={phone} onTurn={e.dockTurn}
            middle={lcd.slice?.on && e.cells[0]?.id === 'slice-number' ? <Sp16SliceStrip v={lcd.slice.view} phone={phone}
              color={lcd.padFace(lcd.selTrack).base} /> : null}
          />
        )}
      </div>
    </div>
    </LcdPhoneContext.Provider>
  );
}
