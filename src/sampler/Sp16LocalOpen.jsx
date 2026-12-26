'use client';

// SP-16 preview, OPEN FILE / OPEN FOLDER controls (state in useSp16LocalOpen.js). variant 'panel': the LOAD screen when there is no
// library (the main actions); variant 'chips': extra chips in the PROJECT list controls. OPEN FILE is a label around a plain file input,
// so the system picker opens in every browser; OPEN FOLDER is a button where the folder picker exists, else a label around a folder input.
import React from 'react';
import { LOCAL_FILE_ACCEPT } from './sp16-local-open';
import { LOCAL_MISSING_TEXT, LOCAL_NOTE_TEXT } from './useSp16LocalOpen';
import { LOCAL_OPEN_CSS } from './sp16-local-open-css';
import { SR_ONLY } from './sp16-lcd-consts';

/** The input's picked files (the input is cleared so the same file can be picked again). */
const picked = (e) => { const fs = Array.from(e.target.files || []); e.target.value = ''; return fs; };

export default function Sp16LocalOpen({ local, variant = 'panel' }) {
  const panel = variant === 'panel';
  const base = panel ? 'sp16-preview-local-open' : 'sp16-preview-load-open';
  const cls = panel ? 'sp16-lcd-btn' : 'sp16-chip';
  const fileCtl = (
    <label id={`${base}-file`} className={cls}>
      OPEN FILE
      <input id={`${base}-file-input`} style={SR_ONLY} type="file" accept={LOCAL_FILE_ACCEPT}
        onChange={(e) => local.openFile(picked(e)[0] || null)} />
    </label>
  );
  const folderProps = { id: `${base}-folder`, className: cls, 'data-wanted': local.wantsFolder ? '1' : undefined };
  const folderCtl = local.picker ? (
    <button type="button" {...folderProps} onClick={local.pressFolder}>OPEN FOLDER</button>
  ) : (
    <label {...folderProps}>
      OPEN FOLDER
      <input id={`${base}-folder-input`} style={SR_ONLY} type="file" webkitdirectory="" multiple
        onChange={(e) => local.openFolderFiles(picked(e))} />
    </label>
  );
  const styles = <style id={`${base}-styles`}>{LOCAL_OPEN_CSS}</style>;
  if (!panel) return <>{styles}{fileCtl}{local.wantsFolder && folderCtl}</>;
  return (
    <div id="sp16-preview-local-open-panel" data-section="sp16-local-open">
      {styles}
      <div id="sp16-preview-local-open-actions">{fileCtl}{folderCtl}</div>
      <span id="sp16-preview-local-open-note" data-warn={local.wantsFolder ? '1' : undefined}>
        {local.wantsFolder ? LOCAL_MISSING_TEXT : LOCAL_NOTE_TEXT}
      </span>
    </div>
  );
}
