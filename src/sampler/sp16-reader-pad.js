// Loop Studio: one pad (track) of a scene tree -> the reader's plain pad record.

import { leafValue, kid, asBool, gridPoints } from './sp16-reader-tree.js';
import { parseSampleRef } from './sp16-sample-ref.js';

export function readPad(track, routingTrack, warnings, label) {
  const playback = kid(track, 'PlaybackData');
  const slice = kid(track, 'SliceData');
  const send = kid(track, 'SendData');
  const sample = parseSampleRef(leafValue(playback, 'audioSourceUrl'));
  const pad = {
    trackMode: leafValue(track, 'trackMode'),
    volume: leafValue(track, 'volume'),
    pan: leafValue(track, 'pan'),
    pitchCent: leafValue(playback, 'pitchCent'),
    startSample: leafValue(playback, 'startSample'),
    lengthSample: leafValue(playback, 'lengthSample'),
    loopStartSample: leafValue(playback, 'loopStartSample'),
    bLoop: asBool(leafValue(playback, 'bLoop')),
    triggerMode: leafValue(track, 'triggerMode'),
    bReverse: asBool(leafValue(playback, 'bReverse')),
    stretchMode: leafValue(playback, 'stretchMode'),
    chokeGroup: leafValue(track, 'chokeGroup'),
    muteSetting: asBool(leafValue(track, 'muteSetting')),
    soloSetting: asBool(leafValue(track, 'soloSetting')),
    nGrids: leafValue(slice, 'nGrids'),
    assign: leafValue(routingTrack, 'assignableOutCh'),
    colourIndex: leafValue(track, 'colourIndex'),
    instrument: leafValue(track, 'instrument'),
    sample,
    notEmulated: [],
  };
  const grids = gridPoints(slice); // slice boundaries in file frames ([] = the stock uniform grid); only when the file has the leaf
  if (grids) pad.grids = grids;
  const fx = [kid(track, 'InsertFx0'),
    kid(track, 'InsertFx1')].some((n) => n && leafValue(n, 'effectType') !== undefined && leafValue(n, 'effectType') !== 'Off');
  const sendAmount = leafValue(send, 'sendAmount');
  const notes = pad.notEmulated;
  const env = kid(track, 'AmpEnvelopeData');
  if (env) {
    pad.ampEnv = {
      attackNorm: leafValue(env, 'attackNorm'), holdNorm: leafValue(env, 'holdNorm'), releaseNorm: leafValue(env, 'releaseNorm'),
      bVelocityEffective: asBool(leafValue(env, 'bVelocityEffective')), bBypass: asBool(leafValue(env, 'bBypass')),
    };
    // Later leaves only when the file holds them (older projects and synthetic ones may not).
    const more = {
      volumeIndex: leafValue(env, 'volumeIndex'), bSync: asBool(leafValue(env, 'bSync')), bRetriggerMode: asBool(leafValue(env, 'bRetriggerMode')),
      attackCurveType: leafValue(env, 'attackCurveType'), releaseCurveType: leafValue(env, 'releaseCurveType'),
    };
    for (const [k, v] of Object.entries(more)) if (v !== undefined) pad.ampEnv[k] = v;
  }
  const seq = kid(track, 'SequencerData');
  if (seq) {
    pad.seq = {
      offset: leafValue(seq, 'offset'), retriggerCount: leafValue(seq, 'retriggerCount'), retriggerSpeed: leafValue(seq, 'retriggerSpeed'),
      stepShiftArea: leafValue(seq, 'stepShiftArea'), transpose: leafValue(seq, 'transpose'),
    };
  }
  const lfo = kid(track, 'LfoData');
  if (lfo) {
    pad.lfo = {};
    for (const k of ['destination', 'depth', 'speed', 'phaseOffset', 'type', 'triggerMode', 'triggerOn', 'sync', 'randStartNum',
      'bypass']) pad.lfo[k] = leafValue(lfo, k);
  }
  if (sample) {
    if (pad.stretchMode === 'MT') notes.push('stretch:MT');
    else if (pad.stretchMode && pad.stretchMode !== 'Off') notes.push(`stretch:${pad.stretchMode}`);
    if (pad.triggerMode === 'Gate') notes.push('gate');
    if (Number.isInteger(pad.nGrids) && pad.nGrids > 1) notes.push('slices');
    if (fx || (Number.isFinite(sendAmount) && sendAmount > 0)) notes.push('fx');
  }
  if (pad.trackMode && pad.trackMode !== 'Sample') notes.push(`mode:${pad.trackMode}`);
  else if (['Midi', 'Thru'].includes(leafValue(track, 'instrument'))) notes.push(`mode:${leafValue(track, 'instrument')}`);
  // `$Int0/%Lrc/...` (loop-recorder takes) and other `$` namespaces are real device refs we only report as 'other'; a ref with no `$` at all is odd.
  if (sample && sample.namespace === 'other' && !sample.raw.startsWith('$')) warnings.push(`${label}: sample reference "${sample.raw}" has no namespace`);
  return pad;
}
