'use client';

// SP-16 preview, EMBER view: the shared pop-up frame (title bar with a close X; a tap outside closes it).
import React from 'react';
import { Glyph } from './EmberGlyphs';
import { SR_ONLY } from '../sp16-lcd-consts';

export default function EmberPopup({
  id, title, onClose, children,
}) {
  return (
    <div id={`${id}-shell`} className="sp16-ember-popup-shell" role="presentation" onClick={onClose}>
      <div id={id} className="sp16-ember-popup" role="dialog" onClick={(e) => e.stopPropagation()}>
        <div id={`${id}-bar`} className="sp16-ember-popup-bar">
          <span id={`${id}-title`}>{title}</span>
          <button id={`${id}-close`} type="button" className="sp16-ember-popup-x"
            onClick={onClose}><Glyph name="close" /><span style={SR_ONLY}>Close</span></button>
        </div>
        <div id={`${id}-content`} className="sp16-ember-popup-body">{children}</div>
      </div>
    </div>
  );
}
