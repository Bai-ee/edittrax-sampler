'use client';

// SP-16 preview, EMBER view: the TRACK MENU hub. Tiles sit in the unit's order and place; the ones this preview has not built are drawn dim.
// Row 1: track chip and BROWSE / SAMPLING/EDIT. Row 2: PLAYBACK, AMP ENVELOPE, FX1-FX3, MIXER and LFO over MOD. Row 3: the SEQUENCE strip
// with a marker on every step the track triggers. First tap on a tile focuses it, the second opens it (nothing opens yet: see onTile).
import React from 'react';
import StepScroll from '../../Sp16StepScroll';
import { TRACK_MENU_TILES } from '../../sp16-ember-pages';
import { middleEllipsis } from '../../sp16-preview-ui';
import { EmberIcon } from '../ember-icons';

export default function TrackMenuPage({
  face, track, focus, keys, evSteps, onTile,
}) {
  const at = (id) => TRACK_MENU_TILES.findIndex((t) => t.id === id);
  const tile = (id, className) => {
    const i = at(id);
    const t = TRACK_MENU_TILES[i];
    return (
      <button
        key={id} id={`sp16-ember-tile-${id}`} type="button" className={className} data-focus={focus === i ? '1' : undefined} data-live={t.live ? '1' : '0'}
        aria-disabled={t.live ? undefined : 'true'} onClick={() => onTile(i)}
      >
        <EmberIcon name={id.startsWith('fx') ? 'fx' : id} className="sp16-ember-tile-ico" />
        <span>{t.label}</span>
      </button>
    );
  };
  const seq = TRACK_MENU_TILES[at('sequence')];
  return (
    <StepScroll id="sp16-ember-trackmenu" style={{ '--track': face.hasSample ? face.base : '#8d9099' }} fill nominal={44}>
      <div id="sp16-ember-trackmenu-top">
        <div id="sp16-ember-trackmenu-chip">
          <span id="sp16-ember-trackmenu-chip-no">{track + 1}</span>
          <span id="sp16-ember-trackmenu-chip-name">{face.hasSample ? middleEllipsis(face.label, 26) : '--'}</span>
        </div>
        {tile('browse', 'sp16-ember-tile-btn')}
        {tile('sampling-edit', 'sp16-ember-tile-btn')}
      </div>
      <div id="sp16-ember-trackmenu-chain">
        {['playback', 'amp-envelope', 'fx1', 'fx2', 'fx3', 'mixer'].map((id) => tile(id, 'sp16-ember-tile-btn sp16-ember-chain-tile'))}
        <div id="sp16-ember-trackmenu-lfomod">
          {tile('lfo', 'sp16-ember-tile-btn')}
          {tile('mod', 'sp16-ember-tile-btn')}
        </div>
      </div>
      <button
        id="sp16-ember-trackmenu-sequence" type="button" data-focus={focus === at('sequence') ? '1' : undefined} data-live={seq.live ? '1' : '0'}
        onClick={() => onTile(at('sequence'))}
      >
        <span id="sp16-ember-trackmenu-sequence-lbl"><EmberIcon name="sequence" />SEQUENCE</span>
        <span id="sp16-ember-trackmenu-steps">
          {keys.map((k) => (
            <span key={k.step} className="sp16-ember-step" data-ev={evSteps.has(k.step) ? '1' : undefined} data-out={k.inRange ? undefined : '1'}>
              <span>{k.step + 1}</span>
              <i />
            </span>
          ))}
        </span>
      </button>
    </StepScroll>
  );
}
