'use client';

// SP-16 preview, EMBER view: the header row. Five slots: (1) PROJECT button on top-level pages, a back arrow below them; (2) BPM and QUANTIZE;
// (3) SCENE and PATTERN; (4) BAR:BEAT:STEP (written straight to the DOM by the player, see stepFieldRef); (5) the four page buttons
// (on the TRACK MENU: TRACK TYPE and BYPASS). Phone: two rows. BPM, SCENE / PATTERN and the dimmed page buttons are display only.
import React from 'react';
import { Glyph } from './EmberGlyphs';
import { HEADER_BUTTONS } from '../sp16-ember-pages';
import { dash, SR_ONLY } from '../sp16-lcd-consts';

function Box({
  id, label, value, live = false, className = '', onClick, pressed, children,
}) {
  const body = children || (<><span className="sp16-ember-box-lbl">{label}</span><span className="sp16-ember-box-val">{value}</span></>);
  if (onClick) return <button id={id} type="button" className={`sp16-ember-box sp16-ember-btn ${className}`} data-live="1"
    aria-pressed={pressed} onClick={onClick}>{body}</button>;
  return <div id={id} className={`sp16-ember-box ${className}`} data-live={live ? '1' : '0'}>{body}</div>;
}

export default function EmberHeader({
  slots, phone, project, bpmText, sceneText, patternText, stepFieldRef, view, topPage, onProject, onBack, onPage, onPosition, onBpm, onScenePattern,
}) {
  const pageButtons = HEADER_BUTTONS.map((b) => {
    const pressed = (b.id === 'arranger' && view === 'arranger') || (b.id === 'utility' && topPage === 'utility') || (b.id === 'mixer' && topPage === 'mixer') || (b.id === 'track-setting' && topPage === 'tracksetting');
    return (
      <button
        key={b.id} id={`sp16-ember-page-button-${b.id}`} type="button" className="sp16-ember-box sp16-ember-btn sp16-ember-page-btn"
        data-live={b.live ? '1' : '0'} aria-pressed={pressed} aria-disabled={b.live ? undefined : 'true'} onClick={() => onPage(b)}
      >
        <Glyph name={b.id} />
        <span>{b.label}</span>
      </button>
    );
  });
  const pages = slots.slot5 === 'track-menu' ? (
    <>
      <Box id="sp16-ember-header-track-type" label="TRACK TYPE" value="SAMPLE" live={false} className="sp16-ember-page-btn" />
      <Box id="sp16-ember-header-bypass" label="BYPASS" value={dash} live={false} className="sp16-ember-page-btn" />
    </>
  ) : pageButtons;
  const first = slots.slot1 === 'project' ? (
    <button id="sp16-ember-header-project" type="button" className="sp16-ember-box sp16-ember-btn" data-live="1" onClick={onProject}>
      <Glyph name="project" /><span style={SR_ONLY}>Project</span>
    </button>
  ) : (
    <button id="sp16-ember-header-back" type="button" className="sp16-ember-box sp16-ember-btn"
      style={{ width: phone ? 32 : 28, padding: 0, alignItems: 'center' }} data-live="1" onClick={onBack}>
      <Glyph name="back" /><span style={SR_ONLY}>Back</span>
    </button>
  );
  return (
    <div id="sp16-ember-header">
      <div id="sp16-ember-header-row-info">
        {first}
        <Box id="sp16-ember-header-bpm" live={!!project} onClick={project ? onBpm : undefined}>
          <span className="sp16-ember-box-pair">
            <span><span className="sp16-ember-box-lbl">BPM</span><span id="sp16-ember-bpm" className="sp16-ember-box-val">{bpmText}</span></span>
          </span>
        </Box>
        <Box id="sp16-ember-header-scene-pattern" live={!!project}
          onClick={project ? (ev) => onScenePattern(ev.target.closest?.('[data-half]')?.dataset.half || null) : undefined}>
          <span className="sp16-ember-box-pair">
            <span data-half="scene"><span className="sp16-ember-box-lbl">SCENE</span><span id="sp16-ember-scene"
              className="sp16-ember-box-val">{sceneText}</span></span>
            <span data-half="pattern"><span className="sp16-ember-box-lbl">PATTERN</span><span id="sp16-ember-pattern"
              className="sp16-ember-box-val">{patternText}</span></span>
          </span>
        </Box>
        <Box id="sp16-ember-header-position" live onClick={onPosition}>
          <span className="sp16-ember-box-lbl">{phone ? 'STEP' : 'BAR:BEAT:STEP'}</span>
          <span id="sp16-ember-step" className="sp16-ember-box-val" ref={stepFieldRef}>{phone ? '1.1.1' : '001:01:01'}</span>
        </Box>
      </div>
      <div id="sp16-ember-header-row-pages">{pages}</div>
    </div>
  );
}
