'use client';

// SP-16 preview, EMBER view: the sound pages (FX1-FX3, MIXER, MASTER/SEND FX, OUTPUT SETTING). One entry for Sp16LcdEmber; the session (`lcd.ember`)
// says which page
// is up, `lcd.ember.sound` holds the actions (useEmberSound), `lcd.ember.cells` the dock. Nothing here edits project data except through sound.* (FX ops).
import React from 'react';
import FxPage from './FxPage';
import TrackPage from './TrackPage';
import { TRACK_PAGES } from '../../sp16-ember-track';
import MixerPage, { OutputPage } from './MixerPage';
import { EMBER_SOUND_CSS } from '../ember-sound-css';
import { pickerPageOf, kindOfKey } from '../../sp16-ember-fx';
import { slotKeyOf } from '../../sp16-ember-sound-dock';

export default function SoundPages({ lcd }) {
  const {
    ember: e, scene, selTrack, phone,
  } = lcd;
  const { sound, page } = e;
  const fx = scene?.fx || null;
  let body = null;
  if (page === 'mixer') {
    body = (
      <MixerPage
        scene={scene} fx={fx} phone={phone} mixerPage={sound.mixerPage} setMixerPage={sound.setMixerPage} selTrack={selTrack} onSelect={lcd.setSelTrack}
        onTicks={sound.turnSend} onFxSetting={e.fxSetting} onOutputPage={() => e.go('output')}
      />
    );
  } else if (TRACK_PAGES.includes(page)) {
    const pad = scene?.tracks?.[selTrack] || null;
    const midi = /midi|plugin/i.test(String(fx?.tracks?.[selTrack]?.trackMode ?? pad?.trackMode ?? ''));
    body = <TrackPage page={page} track={selTrack} pad={pad} face={lcd.padFace(selTrack)} cells={e.cells} midi={midi} onField={sound.setField} />;
  } else if (page === 'output') {
    body = <OutputPage scene={scene} fx={fx} selTrack={selTrack} onSelect={lcd.setSelTrack} onStep={sound.stepOutput} />;
  } else {
    const key = slotKeyOf(page, sound.busKey);
    const slot = sound.slotAt(key, selTrack);
    const midi = typeof key === 'number' && /midi|plugin/i.test(String(fx?.tracks?.[selTrack]?.trackMode ?? ''));
    body = (
      <FxPage
        page={page} slotKey={key} track={selTrack} slot={slot} cells={e.cells} sound={sound} popup={e.nav.popup} midi={midi}
        onPicker={() => { sound.setPickerPage(pickerPageOf(kindOfKey(key), slot?.type ?? 'Off')); e.dispatch({ type: 'popup', name: 'fx-picker' }); }}
        onClosePopup={() => e.dispatch({ type: 'closePopup' })}
      />
    );
  }
  return (
    <>
      <style id="sp16-ember-sound-styles">{EMBER_SOUND_CSS}</style>
      {body}
    </>
  );
}
