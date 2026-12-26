'use client';

// SP-16 preview, classic view: the HOME screen (4x4 track tiles and the master meter).
// Called as a plain function by Sp16LcdBody (not rendered as a component): no hooks in this file.
import React from 'react';
import { PAD_ORDER } from './sp16-lcd-consts';
import { METER_TICKS, dbToMeterFrac, middleEllipsis, tileAttrs } from './sp16-preview-ui';

export function Sp16HomeGrid({
  barL,
  barR,
  padFace,
  selTrack,
  setSelTrack,
  tileEls,
  tweakRaw,
}) {
  return (
    <>
      <div id="sp16-preview-track-grid" role="group" aria-label="Tracks">
        {PAD_ORDER.map((t) => {
          const f = padFace(t);
          const pad = f.pad;
          const attrs = tileAttrs(pad);
          return (
            <div
              key={t} id={`sp16-preview-track-tile-${t + 1}`} className="sp16-tile" ref={(el) => { tileEls.current[t] = el; }}
              data-sel={t === selTrack ? '1' : undefined} data-empty={f.hasSample ? undefined : '1'} data-muted={f.muted ? '1' : undefined}
              onPointerDown={() => setSelTrack(t)}
            >
              <div className="sp16-tile-strip" style={f.hasSample ? { background: f.base } : undefined}>
                <span className="sp16-tile-no">{t + 1}</span>
                {f.hasSample && <span className="sp16-tile-tag">{attrs.attr}</span>}
                <span className="sp16-tile-glyph">{f.hasSample && attrs.loop ? 'LOOP' : ''}</span>
                {f.hasSample && <span className="sp16-tile-stretch" data-on={attrs.stretch !== 'OFF' ? '1' : undefined}>{attrs.stretch}</span>}
              </div>
              <div className="sp16-tile-name" id={`sp16-preview-track-tile-${t + 1}-name`} data-warn={f.missing || f.failed ? '1' : undefined}>{f.missing ? 'SAMPLE MISSING' : f.failed ? 'CANNOT LOAD' : f.hasSample ? middleEllipsis(f.label, 17) : ''}</div>
              {f.hasSample && <span className="sp16-tile-trig">{attrs.trigger}</span>}
              {f.hasSample && tweakRaw(t) !== null && <span className="sp16-tile-vol" id={`sp16-preview-track-tile-${t + 1}-vol`}>{`VOL ${tweakRaw(t)}`}</span>}
            </div>
          );
        })}
      </div>
      <div id="sp16-preview-meter">
        <div id="sp16-preview-meter-title">MASTER</div>
        <div id="sp16-preview-meter-body">
          {METER_TICKS.map((db) => <span key={db} className="sp16-meter-tick" style={{ bottom: `${dbToMeterFrac(db) * 100}%` }}>{db}</span>)}
          <div id="sp16-preview-meter-bar-l" className="sp16-meter-bar" style={{ left: 24 }}><i className="sp16-meter-fill" ref={barL} /></div>
          <div id="sp16-preview-meter-bar-r" className="sp16-meter-bar" style={{ left: 36 }}><i className="sp16-meter-fill" ref={barR} /></div>
        </div>
      </div>
    </>
  );
}
