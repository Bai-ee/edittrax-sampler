'use client';

// SP-16 preview: the SCENE MANAGER bundle the EMBER view reads (bank, scene and pattern cells, COPY / PASTE / DELETE) and CLEAR TRIGGERS.
import { useState } from 'react';
import { patternPasteOps, trackClearOps } from './sp16-pattern-copy';
import { firstPattern, stepBank as stepBankOf } from './sp16-ember-scene';
import { two } from './sp16-lcd-consts';
import { newSceneBlocker, sceneLabel, BANK_NAMES } from './sp16-bank-follow-timing-view';

export function useSp16SceneManager({
  pattern, osd, dispScene, dispPattern, scenesBySlot, patEdit, selTrack, bank, setBank, bankInf, selScene, followScope, setFollowScope, followRule,
  stepFollow, newScene, nudgeBpm, inheritBpm, setBpmEdit, arr, bpm, bpmTouched, project, commitScene, scene, pickPattern,
}) {
  const [ptnClip, setPtnClip] = useState(null); // SCENE MANAGER COPY: { scene, pattern } of the copied pattern
  const sceneManagerEdits = { // COPY / PASTE / DELETE on the pattern shown, as ordinary edit ops (sp16-pattern-copy.js)
    ptnClip,
    copyPattern: () => {
      if (!pattern || pattern.legacy) { osd('NO PATTERN HERE'); return; }
      setPtnClip({ scene: dispScene, pattern: dispPattern });
      osd(`PATTERN ${two(dispPattern + 1)} COPIED`);
    },
    pastePattern: () => {
      const src = ptnClip && scenesBySlot.get(ptnClip.scene)?.patterns?.find((p) => p.index === ptnClip.pattern);
      if (!src) { osd('COPY A PATTERN FIRST'); return; }
      if (!pattern || pattern.legacy) { osd('NO PATTERN HERE'); return; }
      if (!patEdit.pushMany(patternPasteOps(src, { scene: dispScene, pattern: dispPattern }, pattern))) { osd('TOO MANY EDITS: SAVE FIRST'); return; }
      osd(`PASTED INTO PATTERN ${two(dispPattern + 1)}`);
    },
    deletePattern: () => {
      if (!pattern || pattern.legacy) { osd('NO PATTERN HERE'); return; }
      patEdit.clearPattern(dispScene, dispPattern);
      osd(`PATTERN ${two(dispPattern + 1)} CLEARED`);
    },
  };
  const clearTrackSteps = () => { // SEQUENCE > CLEAR TRIGGERS: the selected track's triggers in the shown pattern
    if (!pattern || pattern.legacy) { osd('NO PATTERN HERE'); return; }
    const ops = trackClearOps(pattern, dispScene, dispPattern, selTrack);
    if (!ops.length) { osd(`TRACK ${selTrack + 1}: NO TRIGGERS`); return; }
    patEdit.pushMany(ops); osd(`TRACK ${selTrack + 1} TRIGGERS CLEARED`);
  };
  const sm = { // SCENE MANAGER and the BPM / SCENE / PATTERN pop-ups of the EMBER view: the preview's own state and functions, bundled
    bank, setBank, bankInf, selScene, dispScene, dispPattern, followScope, setFollowScope, followRule, stepFollow, newScene, nudgeBpm,
      inheritBpm, setBpmEdit, arr, bpm, bpmTouched,
    blocker: newSceneBlocker(bankInf), sceneCount: project?.scenes?.length || 0, nextText: bankInf.next === null ? '--' : sceneLabel(bankInf.next, true),
    pickScene: (c) => { // a cell of the shown bank: land on the scene's first pattern, like a SCENE select commit
      const target = scenesBySlot.get(c.slot);
      if (!target) return false;
      commitScene(c.slot, firstPattern(target)); setFollowScope('scene'); return true;
    },
    pickPatternCell: (c) => { if (!scene?.patterns?.some((p) => p.index === c.i)) return false; pickPattern(c.i); setFollowScope('pattern'); return true; },
    bankStep: (dir) => { const nb = stepBankOf(bankInf.has, bank, dir); if (nb !== bank) { setBank(nb); osd(`BANK ${BANK_NAMES[nb]}`); } },
    ...sceneManagerEdits,
  };

  return { sm, clearTrackSteps };
}
