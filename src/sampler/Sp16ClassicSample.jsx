'use client';

// SP-16 preview, CLASSIC view: the TRACK pages on the CLASSIC glass (TRACK key). BROWSE (load a sample), EDIT (region, slices, chop), PLAYBACK
// (pitch, stretch, reverse, loop, trigger, gain, fades, copy / paste). CLASSIC's own look (fields, chips, soft-key buttons); the state and every
// edit come from useSp16ClassicSample (`c`), which drives the same hooks and ops as EMBER. Presentation only.
import React, { useEffect, useRef } from 'react';
import { WaveCanvas } from './ember-ui/pages/SamplingPage';
import { browseTitle, msText } from './sp16-ember-browse';
import { framesText } from './sp16-slice-edit';
import { middleEllipsis } from './sp16-preview-ui';
import { fieldText } from './sp16-ember-track';
import { CLASSIC_SAMPLE_PAGES, CLASSIC_SAMPLE_TITLES } from './useSp16ClassicSample';
import { CLASSIC_SAMPLE_CSS } from './sp16-classic-sample-css';

const STATUS_TEXT = { none: 'NO SAMPLE ON THIS TRACK', idle: 'LOADING SAMPLE', loading: 'LOADING SAMPLE', missing: 'SAMPLE NOT FOUND',
  failed: 'SAMPLE DOES NOT DECODE' };
const SLICE_PAGE = 16;
const PLAY_ROWS = [
  ['pitchCent', 'PITCH', 'pitch'], ['stretchMode', 'TIME STRETCH', 'stretch'], ['bReverse', 'REVERSE', 'reverse'], ['bLoop', 'LOOP', 'loop'],
  ['triggerMode', 'TRIGGER MODE', 'trigger'], ['volume', 'VOLUME', 'volume'], ['amp.attackNorm', 'FADE IN', 'fade-in'],
    ['amp.releaseNorm', 'FADE OUT', 'fade-out'],
];
const BOOL = new Set(['bReverse', 'bLoop']);

function Btn({
  id, children, onClick, disabled, pressed, primary, label,
}) {
  return (
    <button
      id={`sp16-classic-sample-${id}`} type="button" className="sp16-classic-sample-btn" disabled={disabled} aria-pressed={pressed} aria-label={label}
      data-primary={primary ? '1' : undefined} onClick={onClick}
    >
      {children}
    </button>
  );
}

function BrowseBody({ c, track, phone }) {
  const b = c.browse;
  const listRef = useRef(null);
  useEffect(() => { // keep the focused row in view
    const list = listRef.current;
    const row = list?.children[b.focus];
    if (!list || !row) return;
    if (row.offsetTop < list.scrollTop) list.scrollTop = row.offsetTop;
    else if (row.offsetTop + row.offsetHeight > list.scrollTop + list.clientHeight) list.scrollTop = row.offsetTop + row.offsetHeight - list.clientHeight;
  }, [b.focus, b.rows]);
  const playing = c.auditionState.status === 'playing' ? c.auditionState.key : null;
  const file = b.row?.kind === 'file' ? b.row.item : null;
  const waiting = b.index.status === 'idle' || b.index.status === 'loading' ? 'LOADING SAMPLES' : '';
  const status = b.status || (b.busy ? 'LOADING' : b.note) || (playing && file && playing === file.ref ? 'PLAYING' : '');
  return (
    <>
      <div id="sp16-classic-sample-browse-bar">
        <span id="sp16-classic-sample-browse-title">{browseTitle(b.path, b.query, phone)}</span>
        <input
          id="sp16-classic-sample-browse-search" type="search" value={b.query} placeholder="SEARCH" spellCheck={false} autoComplete="off"
            aria-label="Search samples"
          onChange={(e) => b.setQuery(e.target.value)}
          onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Escape') e.currentTarget.blur(); }}
          onKeyUp={(e) => e.stopPropagation()}
        />
      </div>
      <div id="sp16-classic-sample-browse-rows" ref={listRef} role="list">
        {b.rows.map((r, i) => (
          <button
            key={r.key} id={`sp16-classic-sample-browse-row-${i}`} type="button" className="sp16-classic-sample-row" role="listitem" data-kind={r.kind}
            data-focus={b.focus === i ? '1' : undefined} data-playing={r.item && playing === r.item.ref ? '1' : undefined} onClick={() => b.tap(i)}
          >
            <span className="sp16-classic-sample-row-kind">{r.kind === 'up' ? 'UP' : r.kind === 'folder' ? 'DIR' : 'WAV'}</span>
            <span className="sp16-classic-sample-row-name">{r.kind === 'up' ? '..' : middleEllipsis(r.label, phone ? 28 : 48)}</span>
            <span className="sp16-classic-sample-row-val">{r.kind === 'folder' ? r.count : r.kind === 'file' ? msText(r.item.ms) : ''}</span>
          </button>
        ))}
        {!b.rows.length && <span id="sp16-classic-sample-browse-empty">{waiting || b.status || (b.query ? 'NO MATCH' : 'NO SAMPLES')}</span>}
      </div>
      <div id="sp16-classic-sample-browse-actions" className="sp16-classic-sample-tools">
        <Btn id="browse-preview" disabled={!file} onClick={() => b.preview(file)}>{playing && file && playing === file.ref ? 'STOP' : 'PREVIEW'}</Btn>
        <Btn id="browse-auto" pressed={b.auto ? 'true' : 'false'} onClick={() => b.setAuto(!b.auto)}>AUTO</Btn>
        <span id="sp16-classic-sample-browse-status"
          data-tone={b.status || /NOT|COULD|TOO|LOCKED/.test(status) ? 'bad' : status.startsWith('LOADED') ? 'ok' : undefined}>{status}</span>
        <Btn id="browse-load" primary disabled={!file || !!b.busy} onClick={() => b.load(file)}>{phone ? 'LOAD' : `LOAD TO TRACK ${track + 1}`}</Btn>
      </div>
    </>
  );
}

function EditBody({ c, phone, color }) {
  const s = c.sampling;
  const playing = c.auditionState.status === 'playing' ? c.auditionState.key : null;
  const statusText = s.pcm ? '' : STATUS_TEXT[s.sampleStatus] || 'LOADING SAMPLE';
  const page = Math.floor(s.sel / SLICE_PAGE);
  const cells = Array.from({ length: Math.min(SLICE_PAGE, Math.max(0, s.slices - page * SLICE_PAGE)) }, (_, k) => page * SLICE_PAGE + k);
  const off = !s.canEdit;
  return (
    <>
      <div id="sp16-classic-sample-wave-shell">
        <WaveCanvas sampling={s} phone={phone} color={color} id="sp16-classic-sample-wave" />
        {statusText && <div id="sp16-classic-sample-wave-status">{statusText}</div>}
      </div>
      {!phone && (
        <div id="sp16-classic-sample-slices" data-count={s.slices}>
          {s.slices ? cells.map((k) => (
            <button
              key={k} id={`sp16-classic-sample-slice-${k + 1}`} type="button" className="sp16-classic-sample-slice" data-sel={k === s.sel ? '1' : undefined}
              data-playing={playing === `slice-${k}` ? '1' : undefined} onClick={() => s.playSlice(k)}
            >
              {k + 1}
            </button>
          )) : <span id="sp16-classic-sample-noslices">{s.canEdit ? 'NO SLICES: ONE REGION' : ''}</span>}
        </div>
      )}
      <div id="sp16-classic-sample-edit-tools" className="sp16-classic-sample-tools" data-grid="1">
        <Btn id="mode-region" pressed={s.mode === 'region' ? 'true' : 'false'} onClick={() => s.setMode('region')}>REGION</Btn>
        <Btn id="mode-slice" pressed={s.mode === 'slice' ? 'true' : 'false'} onClick={() => s.setMode('slice')}>SLICE</Btn>
        <Btn id="add" disabled={off} onClick={s.addSlice}>ADD</Btn>
        <Btn id="delete" disabled={off || !s.slices} onClick={s.removeSlice} label="Delete the selected slice">DEL</Btn>
        <Btn id="divide" onClick={() => s.cycleDivide(1)} label={`Slice count ${s.divide}, next`}>{`DIV ${s.divide}`}</Btn>
        <Btn id="equal" disabled={off} onClick={s.equal}>EQUAL</Btn>
        <Btn id="transient" disabled={off} onClick={s.transient} label="Slice on transients">TRANS</Btn>
        <Btn id="clear" disabled={off || !s.slices} onClick={s.clearSlices}>CLEAR</Btn>
        <Btn id="zoom-out" disabled={!s.total || s.zoom === 0} onClick={() => s.zoomBy(-1)} label="Zoom out">ZOOM-</Btn>
        <Btn id="zoom-in" disabled={!s.total || s.zoom >= 12} onClick={() => s.zoomBy(1)} label="Zoom in">ZOOM+</Btn>
        <Btn id="chop" disabled={off || s.slices < 2} onClick={c.chop} label="Chop the slices to empty tracks">CHOP</Btn>
        <Btn id="play" disabled={!s.pcm} onClick={() => (playing ? c.stopAudition() : s.playSlice())}>{playing ? 'STOP' : 'PLAY'}</Btn>
      </div>
    </>
  );
}

function PlayBody({ c }) {
  const pad = c.pad;
  const has = !!pad?.sample;
  return (
    <>
      <div id="sp16-classic-sample-play-grid">
        {PLAY_ROWS.map(([field, label, key]) => {
          const text = has ? fieldText(pad, field) : '--';
          const missing = text === '--';
          return (
            <div key={key} id={`sp16-classic-sample-play-${key}`} className="sp16-classic-sample-param">
              <span className="sp16-classic-sample-param-lbl">{label}</span>
              {!BOOL.has(field) && <span className="sp16-classic-sample-param-val" id={`sp16-classic-sample-play-${key}-value`}>{text}</span>}
              {BOOL.has(field) ? (
                <Btn id={`play-${key}-toggle`} disabled={!has || missing} pressed={pad?.[field] ? 'true' : 'false'}
                  onClick={() => c.step(field, 1)} label={`${label} on or off`}>{pad?.[field] ? 'ON' : 'OFF'}</Btn>
              ) : (
                <>
                  <Btn id={`play-${key}-minus`} disabled={!has || missing} onClick={() => c.step(field, -1)} label={`${label} down`}>-</Btn>
                  <Btn id={`play-${key}-plus`} disabled={!has || missing} onClick={() => c.step(field, 1)} label={`${label} up`}>+</Btn>
                </>
              )}
            </div>
          );
        })}
      </div>
      <div id="sp16-classic-sample-play-tools" className="sp16-classic-sample-tools">
        <Btn id="normalize" disabled={!has || !c.sampling.pcm} onClick={c.normalize} label="Set the volume so the region peaks at full scale">NORMALIZE</Btn>
        <Btn id="copy" disabled={!has} onClick={c.copy}>COPY</Btn>
        <Btn id="paste" disabled={!c.clip || !pad} onClick={c.paste}>{c.clip ? `PASTE T${c.clip.from + 1}` : 'PASTE'}</Btn>
      </div>
    </>
  );
}

/** The CLASSIC TRACK page body. `face` = the selected pad's colours (padFace). */
export default function Sp16ClassicSample({
  c, track, face, phone,
}) {
  const color = face?.hasSample ? face.base : '#8d9099';
  const s = c.sampling;
  const rate = s.pcm?.fileRate;
  return (
    <div id="sp16-classic-sample-panel" data-page={c.page} style={{ '--track': color }}>
      <style id="sp16-classic-sample-styles">{CLASSIC_SAMPLE_CSS}</style>
      <div id="sp16-classic-sample-head">
        <span id="sp16-classic-sample-track-tab">{phone ? `T${track + 1}` : `TRACK ${track + 1}`}</span>
        <span id="sp16-classic-sample-page-tabs" role="group" aria-label="Track page">
          {CLASSIC_SAMPLE_PAGES.map((p) => (
            <Btn key={p} id={`page-${p}`} pressed={c.page === p ? 'true' : 'false'} onClick={() => c.setPage(p)}>{CLASSIC_SAMPLE_TITLES[p]}</Btn>
          ))}
        </span>
        {!phone && <span id="sp16-classic-sample-name">{s.name ? middleEllipsis(s.name, 30) : '--'}</span>}
        {!phone && <span id="sp16-classic-sample-len">{s.region && rate ? framesText(s.region.length, rate) : ''}</span>}
        <Btn id="done" onClick={c.close}>DONE</Btn>
      </div>
      {c.page === 'browse' && <BrowseBody c={c} track={track} phone={phone} />}
      {c.page === 'edit' && <EditBody c={c} phone={phone} color={color} />}
      {c.page === 'play' && <PlayBody c={c} />}
    </div>
  );
}
