'use client';

// SP-16 preview, EMBER view: a track page (PLAYBACK, AMP ENVELOPE or LFO of the selected track). Six rings mirror the dock knobs (the dock turns them),
// option chips cycle the switch-like settings. Every value is read from the shared model (scene.tracks) and every change is a 'trk' op
// (useEmberSound.setField),
// so CLASSIC, the player and SAVE see it at once.
import React from 'react';
import StepScroll from '../../Sp16StepScroll';
import { Ring } from './FxPage';
import { EMBER_TRACK_CSS } from '../ember-track-css';
import { TRACK_PAGE_TITLES, trackChips, trackNotes } from '../../sp16-ember-track';
import { middleEllipsis } from '../../sp16-preview-ui';
import { EmberIcon, lfoIconName } from '../ember-icons';

const PAGE_ICONS = { playback: 'playback', amp: 'amp-envelope', lfo: 'lfo', tracksetting: 'track-setting' }; // the TRACK MENU tile icons

/** p: { page: 'playback' | 'amp' | 'lfo' | 'tracksetting', track, pad, face (padFace of the track), cells (the dock), midi, onField } */
export default function TrackPage({
  page, track, pad, face, cells, midi, onField,
}) {
  const chips = trackChips({ page, pad, enabled: !midi || page === 'lfo', onField });
  return (
    <StepScroll id={`sp16-ember-track-page-${page}`} className="sp16-ember-fx-page" data-page={page} fill nominal={44}>
      <style id="sp16-ember-track-styles">{EMBER_TRACK_CSS}</style>
      <div id="sp16-ember-track-head-row">
        <EmberIcon name={PAGE_ICONS[page]} className="sp16-ember-track-head-ico" />
        <span id="sp16-ember-track-head-title">{`TRACK ${track + 1} ${TRACK_PAGE_TITLES[page]}`}</span>
        <span id="sp16-ember-track-head-sample">{face?.hasSample ? middleEllipsis(face.label, 28) : '--'}</span>
      </div>
      <div id="sp16-ember-track-rings">{cells.map((c, i) => <Ring key={c.id} cell={c} index={i} idPrefix="sp16-ember-track-ring" />)}</div>
      <div id="sp16-ember-track-options">
        {chips.map((c) => (
          <button key={c.key} id={`sp16-ember-track-option-${c.key}`} type="button" className="sp16-ember-fx-btn" disabled={!c.tap}
            onClick={c.tap || undefined}>
            {c.field === 'lfo.type' && pad?.lfo ? <EmberIcon name={lfoIconName(pad.lfo.type)} className="sp16-ember-track-option-ico" /> : null}
            <span>{`${c.label} ${c.text}`}</span>
          </button>
        ))}
      </div>
      <div id="sp16-ember-track-notes">{midi && page !== 'lfo' ? 'MIDI TRACK: NO SAMPLE SETTINGS HERE' : trackNotes(page, pad)}</div>
    </StepScroll>
  );
}
