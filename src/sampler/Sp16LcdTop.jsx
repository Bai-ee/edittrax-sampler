'use client';

// SP-16 preview, LCD top bar pieces shared by the classic and the EMBER view.
import React, { useEffect, useRef, useState } from 'react';
import { lengthText, middleEllipsis } from './sp16-preview-ui';
import { savedEditText } from './sp16-virtual-client';
import { OSD_DEFAULT_MS } from './sp16-lcd-consts';

// Top-bar centre text: a transient OSD line (knob values, NOT IN PREVIEW) shown briefly over the steady status text.
export function TopCenter({
  osdApi, children, id = 'sp16-preview-lcd-topcenter', osdId = 'sp16-preview-lcd-osd',
}) {
  const [osd, setOsd] = useState('');
  const timer = useRef(null);
  useEffect(() => {
    osdApi.current = (text, ms = OSD_DEFAULT_MS) => {
      setOsd(text);
      clearTimeout(timer.current);
      timer.current = setTimeout(() => setOsd(''), ms);
    };
    return () => { clearTimeout(timer.current); osdApi.current = null; };
  }, [osdApi]);
  return (
    <div id={id}>
      {osd ? <span id={osdId} data-hot="1">{osd}</span> : children}
    </div>
  );
}

// The steady status line of the top bar (first match wins). Same ids in both views: the e2e scripts read them.
export function TopStatus({ lcd }) {
  const {
    loadMsg, peekText, voxText, sampleProgress, lengthMode, patLength, nextTxt, noteText, tempoSaved, editedAny,
  } = lcd;
  if (loadMsg) return <span id="sp16-preview-lcd-load-message">{middleEllipsis(loadMsg, 40)}</span>;
  if (peekText) return <span id="sp16-preview-lcd-peek">{peekText}</span>;
  if (voxText) return <span id="sp16-preview-lcd-vox">{voxText}</span>;
  if (sampleProgress) return <span id="sp16-preview-lcd-sample-progress">{sampleProgress}</span>;
  if (lengthMode) return <span id="sp16-preview-lcd-length">{lengthText(patLength)}</span>;
  if (nextTxt) return <span id="sp16-preview-lcd-next">{nextTxt}</span>;
  if (noteText) return <span id="sp16-preview-lcd-note">{noteText}</span>;
  if (tempoSaved) {
    return <span id="sp16-preview-lcd-saved-virtual">{middleEllipsis(savedEditText(tempoSaved.file, { inLibrary: tempoSaved.inLibrary, missing: tempoSaved.missing || [], unverified: tempoSaved.unverified || [], virtualOnly: !!tempoSaved.virtualOnly }), 64)}</span>;
  }
  if (editedAny) return <span id="sp16-preview-lcd-edited">EDITED</span>;
  return null;
}
