'use client';

// SP-16 preview, EMBER view: the list pages PROJECT, UTILITY, DISPLAY, APPS, TOOLS and the ABOUT pop-up. The rows come from sp16-ember-pages.js;
// what a row does is decided by the session (useEmberSession.activateRow). Nothing here changes project data.
import React from 'react';
import EmberList from '../EmberList';
import EmberPopup from '../EmberPopup';
import { PAGE_TITLES, rowsFor, VIEW_LABELS } from '../../sp16-ember-pages';
import { middleEllipsis } from '../../sp16-preview-ui';

const TITLES = {
  project: 'PROJECT', utility: 'UTILITY', display: 'DISPLAY', apps: 'APPS', tools: 'TOOLS',
};

export function ListPage({
  page, focus, projectName, viewMode, rowLive, onTap,
}) {
  const rows = rowsFor(page);
  const title = page === 'project' ? (projectName ? middleEllipsis(projectName, 32) : 'NO PROJECT') : TITLES[page];
  return (
    <EmberList
      id={`sp16-ember-${page}`} title={title} rows={rows} focus={focus} live={(row) => rowLive(row)}
      valueOf={(row) => (row.kind === 'view' ? VIEW_LABELS[viewMode] : '')} onTap={(i) => onTap(page, i)}
    />
  );
}

export function AboutPopup({ onClose }) {
  return (
    <EmberPopup id="sp16-ember-about" title={PAGE_TITLES.about} onClose={onClose}>
      <span>SP-16 PREVIEW. AN INDEPENDENT PROJECT THAT WORKS WITH EMBER16.</span>
      <span>NOT MADE OR ENDORSED BY THE EMBER16 AUTHORS, PIONEER DJ OR ALPHATHETA. TRADEMARKS BELONG TO THEIR OWNERS.</span>
      <span>SOUND IN THE BROWSER IS APPROXIMATE. FILES ARE WRITTEN FOR EMBER16; FEATURES MARKED UNVERIFIED ARE NOT YET TESTED ON A UNIT.</span>
    </EmberPopup>
  );
}
