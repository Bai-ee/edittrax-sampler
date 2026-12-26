'use client';

// SP-16 preview, EMBER view: the small chrome glyphs (project, back, page buttons, chevron, close) come from the one icon set in ember-icons.jsx.
import React from 'react';
import { EmberIcon } from './ember-icons';

export function Glyph({ name }) {
  return <EmberIcon name={name} />;
}
