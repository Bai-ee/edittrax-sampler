'use client';

// SP-16 preview: the 4x4 pad grid (pads count up from pad 1 at the bottom-left, as on the unit).
import { memo } from 'react';
import { PAD_ORDER, SR_ONLY } from './sp16-lcd-consts';
import { padColor } from './sp16-pad-colors';
import { boxStyle, padBox } from './sp16-preview-ui';

function Sp16PadGrid({
  slice, padFace, selFace, selTrack, layoutBoxes, phone, padEls, hitPad,
}) {
  return (
    <div id="sp16-preview-pad-grid" role="group" aria-label={slice.on ? 'Slice pads' : 'Pads'} data-mode={slice.on ? 'slice' : undefined}>
      {PAD_ORDER.map((track, cell) => {
        const own = padFace(track);
        const si = slice.on ? slice.sliceOfPad(track) : null; // SLICE mode: this pad plays slice `si` of the selected track (-1 = none on this page)
        const f = si === null ? own : si >= 0 ? { ...selFace, muted: false, chip: null, missing: false, failed: false } : { ...own,
          hasSample: false, bg: padFace(-1).bg, chip: null, missing: false, failed: false, muted: false };
        return (
          <div key={track} className="sp16-pad-cell" style={boxStyle(padBox(Math.floor(cell / 4), cell % 4, layoutBoxes))}>
            {!phone && <span className="sp16-pad-no" aria-hidden="true">{track + 1}</span>}
            <button
              id={`sp16-preview-pad-${track + 1}`} type="button" className="sp16-pad" ref={(el) => { padEls.current[track] = el; }}
              data-empty={f.hasSample ? undefined : '1'} data-muted={f.muted ? '1' : undefined} data-color={padColor(f.num).base}
                aria-pressed={si === null ? track === selTrack : si >= 0 && si === slice.cur}
              data-slice={si === null || si < 0 ? undefined : si + 1} data-slice-cur={si !== null && si >= 0 && si === slice.cur ? '1' : undefined}
              data-slice-start={si !== null && si >= 0 ? slice.slices[si].start : undefined}
                data-slice-length={si !== null && si >= 0 ? slice.slices[si].length : undefined}
              onPointerDown={(e) => { if (e.button === 0 || e.pointerType === 'touch') hitPad(track); }}
              onKeyDown={(e) => { if ((e.key === 'Enter' || e.key === ' ') && !e.repeat) { e.preventDefault(); hitPad(track); } }}
              style={{ background: f.bg, '--pad-bg': f.bg, '--pad-glow': f.hasSample ? `${f.base}aa` : 'transparent' }}
            >
              <span id={`sp16-preview-pad-${track + 1}-name`} style={SR_ONLY}>
                {si !== null ? `Pad ${track + 1}, ${si >= 0 ? `slice ${si + 1}` : 'no slice'}` : `Pad ${track + 1}${f.label ? ` ${f.label}` : ''}${f.pad?.notEmulated?.length ? `, not emulated: ${f.pad.notEmulated.join(', ')}` : ''}${f.failed ? ', could not decode' : ''}${f.missing ? ', sample missing' : ''}${f.muted ? ', muted' : ''}`}
              </span>
              {phone ? (
                // phone: the number and the warning tags are ONE flex row inside the face (number left, tags right): they can never overlap. Pads
                // show the number only (no mode chips); the not-emulated kinds stay in the screen-reader name
                <span className="sp16-pad-row" aria-hidden="true">
                  <span className="sp16-pad-num" id={si !== null ? `sp16-preview-pad-${track + 1}-slice` : undefined}
                    data-kind={si !== null ? 'slice' : undefined}>{si === null ? track + 1 : si >= 0 ? `S${si + 1}` : '--'}</span>
                  <span className="sp16-pad-tags">
                  </span>
                </span>
              ) : (
                <>
                  {si !== null && si >= 0 && <span className="sp16-pad-slice-no" id={`sp16-preview-pad-${track + 1}-slice`}
                    aria-hidden="true">{`S${si + 1}`}</span>}
                </>
              )}
            </button>
          </div>
        );
      })}
    </div>
  );
}

// memo: Sp16Preview memoises padFace, selFace and the phone layout boxes; slice is memoised; hitPad is a useCallback; padEls is a ref
export default memo(Sp16PadGrid);
