'use client';

// SP-16 preview, EMBER view: HOME. The 4 x 4 track buttons (track 1 bottom left) and the MASTER meter. A tap selects a track; a tap on the selected
// track opens its TRACK MENU. The meter bars are written by the player through barL / barR. Same data as the classic tiles (padFace, tileAttrs).
import React from 'react';
import { PAD_ORDER, dash } from '../../sp16-lcd-consts';
import {
  METER_TICKS, dbToMeterFrac, middleEllipsis, tileAttrs,
} from '../../sp16-preview-ui';

export default function HomePage({
  padFace, tileEls, selTrack, onTrack, barL, barR,
}) {
  return (
    <div id="sp16-ember-home">
      <div id="sp16-ember-track-grid" role="group" aria-label="Tracks">
        {PAD_ORDER.map((t) => {
          const f = padFace(t);
          const attrs = tileAttrs(f.pad);
          return (
            <button
              key={t} id={`sp16-ember-track-tile-${t + 1}`} type="button" className="sp16-ember-tile" ref={(el) => { tileEls.current[t] = el; }}
              data-sel={t === selTrack ? '1' : undefined} data-empty={f.hasSample ? undefined : '1'} data-muted={f.muted ? '1' : undefined}
              onClick={() => onTrack(t)}
            >
              <span className="sp16-ember-tile-strip" style={f.hasSample ? { background: f.base } : undefined}>
                <span className="sp16-ember-tile-no">{t + 1}</span>
                {f.hasSample && <span className="sp16-ember-tile-tag">{attrs.attr}</span>}
                <span className="sp16-ember-tile-loop">{f.hasSample && attrs.loop ? 'LOOP' : ''}</span>
                {f.hasSample && <span className="sp16-ember-tile-stretch">{attrs.stretch}</span>}
              </span>
              <span className="sp16-ember-tile-name" id={`sp16-ember-track-tile-${t + 1}-name`} data-warn={f.missing || f.failed ? '1' : undefined}>{f.missing ? 'SAMPLE MISSING' : f.failed ? 'CANNOT LOAD' : f.hasSample ? middleEllipsis(f.label, 17) : dash}</span>
            </button>
          );
        })}
      </div>
      <div id="sp16-ember-meter">
        <div id="sp16-ember-meter-title">MASTER</div>
        <div id="sp16-ember-meter-body">
          {METER_TICKS.map((db) => <span key={db} className="sp16-meter-tick" style={{ bottom: `${dbToMeterFrac(db) * 100}%` }}>{db}</span>)}
          <div id="sp16-ember-meter-bar-l" className="sp16-meter-bar"><i className="sp16-meter-fill" ref={barL} /></div>
          <div id="sp16-ember-meter-bar-r" className="sp16-meter-bar"><i className="sp16-meter-fill" ref={barR} /></div>
        </div>
      </div>
    </div>
  );
}
