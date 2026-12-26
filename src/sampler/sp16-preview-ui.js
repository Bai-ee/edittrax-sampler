// Loop Studio — SP-16 PREVIEW unit: pure presentation helpers (no DOM, no WebAudio; unit-tested in __tests__/sp16-preview-ui.test.js).

// Facade: the helpers live in sp16-ui-{format,layout,machines,load-list,fav}.js; every name is re-exported from here so importers do not change.
export {
  clamp, clamp01, middleEllipsis, barBeatStep, barBeatStepShort, pageCount, pageOfStep, barLedOfStep, pageKeys, trackEventSteps,
  knobDrag, knobWheel, knobAngle, fmtPercent, fmtHz, stretchLabel, panLabel, pitchLabel, triggerLabel,
} from './sp16-ui-format.js';

export {
  fxSettings, lowPassHz, highPassHz, driveCurve, mainOutGain, METER_TICKS, dbToMeterFrac, peakToMeterFrac, blockPeak,
} from './sp16-audio-helpers.js';

export {
  UNIT_W, UNIT_H, LAYOUT, boxStyle, padBox, keyRowBox, stepKeyBox, stepNoBox, barKeyBox, barNoBox, barLedBox, encoderBox,
  PHONE_TRANSPORT_H, PHONE_LCD, phoneHomeBlocks, PHONE_NAV_KEYS, PHONE_MODE_KEYS, PAD_BADGE_COMPACT_W, padBadgeCompact, phoneLayout,
  layoutKeyFor,
} from './sp16-ui-layout.js';
export {
  BAR_COUNT, barSteps, barKeyStates, barLedStates, lengthText, SCENE_FLOW_OFF, sceneFlow, mutePadHit, TRANSPORT_STOPPED, transport,
  nextText, PARAM_LABELS, paramReadout, tileAttrs,
} from './sp16-ui-machines.js';
export {
  newestFirst, LOAD_FILTERS, LOAD_SORTS, DEFAULT_LOAD_PREFS, sceneEntries, entryMatches, filterEntries, sortEntries, nextSortState,
  toggleFilter, sanitizeLoadPrefs, cycleIndex, countLine, songNo, songTitle, groupScenes, visibleRows, entryTags,
} from './sp16-ui-load-list.js';
export {
  FAV_MAX, FAV_RAM_WARN_MB, favCountText, pickFavFolder, favRefFor, findFavItem, findStar, folderBlocksAdd, starFlash,
  starPeekEntry, folderPeekEntry, favFlash, favErrorText, autoFolderName, nextFavFolderId, slotLabel, slotMoveTarget,
  slotIndexFromPoint, previewOrder, BUILD_PROGRESS_START, buildProgressNext, buildProgressText, buildProgressFrac,
  SAVE_PROGRESS_START, saveProgressNext, saveProgressText, saveProgressView, buildReportLines, folderExportName, saveErrorText,
  shortDate,
} from './sp16-ui-fav.js';
