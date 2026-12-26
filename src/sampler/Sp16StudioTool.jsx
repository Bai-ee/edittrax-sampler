'use client';
// Standalone SP-16 tool (?tool=sp16): the same virtual SP-16 that opens inside Loop Studio, mounted on its own.
// Sp16Preview is self-contained (library key, server library list, audio, view switch and default-project auto-load all live in it);
// the in-Loop props (onOpenInArrange, incomingPackage, openRequest) only exist for the ARRANGE bridges, so none are passed here.
// The layer clears the Studio tools drawer: top-right key on a phone, the rail-height row on desktop.
// The host passes the chassis look as `theme` ({ chassisBg, chassisEdge }), so this file never imports ARRANGE code.
import React from 'react';
import dynamic from 'next/dynamic';

const Sp16Preview = dynamic(() => import('./Sp16Preview'), { ssr: false });

export default function Sp16StudioTool({ isNarrow, top = isNarrow ? 68 : 76, theme = {} }) {
  return (
    <div
      id="sp16-studio-tool-shell"
      data-section="sp16-studio-tool"
      style={{ position: 'absolute', left: 0, right: 0, bottom: 0, top, background: theme.chassisBg, boxShadow: theme.chassisEdge,
        boxSizing: 'border-box', overflow: 'hidden' }}
    >
      <Sp16Preview isNarrow={isNarrow} />
    </div>
  );
}
