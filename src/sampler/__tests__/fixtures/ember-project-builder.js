// Synthetic SP-16 project builder for tests, made with the vendored PAIR codec. No real project data.
import zlib from 'node:zlib';
import { makeNode, V, serialize } from '../../ember/prj/valuetree.mjs';
import { wrapContainer } from '../../ember/prj/container.mjs';
import {
  STEP_BYTES, emptyStepWords, setStep, stepToBytes, packParam, PARAM_ID_VELOCITY, writeProbability,
} from '../../ember/pattern/step-word.mjs';
import { packExtension } from '../../ember/pattern/long-pattern.mjs';
import { packMuteMask } from '../../ember/scene/mutes.mjs';
import { encodeArrangementSections } from '../../sp16-arrangement-codec.js';
import { sceneNodeName, patternNodeName } from '../../ember/scene/banks.mjs';
import { packFollow } from '../../ember/scene/follow.mjs';
import { packTrackTiming } from '../../ember/scene/track-timing.mjs';

export const nodeDeflate = (bytes) => zlib.deflateSync(bytes);
export const nodeInflate = (bytes) => zlib.inflateSync(bytes);

const indexFlags = (on) => Array.from({ length: 16 }, (_, i) => on.includes(i));
const bools16 = (on = []) => V.array(Array.from({ length: 16 }, (_, i) => V.bool(on.includes(i))));

/**
 * One step's 38 words. `step` = { track, step, velocity?, prob?, locks?, flags?, slice? } (prob = word-25 value 0..45; locks = { id: value }
 * for any parameter id; flags = word 2 trigger flags; slice = { startFrame, lengthFrames } written as ids 1/2/3).
 */
export function stepWords(s) {
  const w = setStep(s.track, s.step, s.flags !== undefined ? { flags: s.flags } : {});
  if (s.velocity !== undefined) w[PARAM_ID_VELOCITY + 3] = packParam(PARAM_ID_VELOCITY, s.velocity, 0);
  if (s.prob !== undefined) writeProbability(w, s.prob);
  for (const [id, v] of Object.entries(s.locks || {})) w[Number(id) + 3] = packParam(Number(id), v, 0);
  if (s.slice) { w[4] = packParam(1, s.slice.startFrame, 0); w[5] = packParam(2, s.slice.startFrame, 0); w[6] = packParam(3, s.slice.lengthFrames, 0); }
  return w;
}

/**
 * Raw Steps bytes: 16 tracks x 64 x 152 (track-major), plus the sp16appSteps extension when any step >= 64.
 * Returns { steps, ext } (ext = null for a pattern of 64 or fewer steps).
 */
export function packSteps(list) {
  const steps = new Uint8Array(16 * 64 * STEP_BYTES);
  const blank = emptyStepWords();
  for (let i = 0; i < 16 * 64; i += 1) stepToBytes(blank, steps, i * STEP_BYTES);
  const top = list.reduce((m, s) => Math.max(m, s.step), -1);
  const n = top >= 64 ? Math.ceil((top + 1 - 64) / 64) * 64 : 0;
  const extTracks = n ? Array.from({ length: 16 }, () => new Array(n).fill(null)) : null;
  for (const s of list) {
    const w = stepWords(s);
    if (s.step < 64) stepToBytes(w, steps, (s.track * 64 + s.step) * STEP_BYTES);
    else extTracks[s.track][s.step - 64] = w;
  }
  return { steps, ext: n ? packExtension(extTracks, n) : null };
}

function patternNode(p) {
  const { steps, ext } = packSteps(p.steps || []);
  const props = {
    Steps: V.binary(zlib.deflateSync(steps)),
    Length: V.int(p.length ?? 16),
  };
  if (p.trackMutes) props.TrackMutes = bools16(p.trackMutes);
  if (p.trackSolos) props.TrackSolos = bools16(p.trackSolos);
  if (p.patternLength !== undefined) props.sp16appPatternLength = V.int(p.patternLength);
  if (ext) props.sp16appSteps = V.binary(zlib.deflateSync(ext));
  if (p.appMutes) props.sp16appMutes = V.int(packMuteMask(indexFlags(p.appMutes)));
  if (p.appSolos) props.sp16appSolos = V.int(packMuteMask(indexFlags(p.appSolos)));
  if (p.follow) { const v = packFollow(p.follow); if (v !== null) props.sp16xFollow = V.int(v); }
  if (p.timing) for (const [k, v] of Object.entries(packTrackTiming(p.timing))) props[k] = V.string(v); // { lengths?, starts?, rates? }
  if (p.reset) props.sp16appReset = V.int(p.reset);
  return makeNode(patternNodeName(p.index ?? 0), props);
}

/** A stock-shaped FX node (effectType, bSync, bBypass, bType1, bType2, 6 params pairs; sp16Params when `hi` is given). `f` = { type, bypass, sync, t1, t2, x: doubles[6], hi?: doubles, names? }. */
export function fxNode(name, f = {}) {
  const x = f.x || [0, 0, 0, 0, 0, 0];
  const props = {
    effectType: V.string(f.type ?? 'Off'), bSync: V.bool(!!f.sync), bBypass: V.bool(!!f.bypass), bType1: V.string(f.t1 ?? 'FilterTypeOff'), bType2: V.string(f.t2 ?? 'FilterTypeOff'),
    params: V.array(x.map((v, k) => V.array([V.string(f.names?.[k] ?? 'None'), V.double(v)]))),
  };
  if (f.hi) props.sp16Params = V.array(f.hi.map((v) => V.double(v)));
  return makeNode(name, props, f.child ? [fxNode('Sp16BusFx', f.child)] : []);
}

function trackNode(i, pad = {}) {
  const props = {
    trackMode: V.string(pad.trackMode ?? 'Sample'),
    triggerMode: V.string(pad.triggerMode ?? 'OneShot'),
    chokeGroup: V.int(-1),
    volume: V.int(pad.volume ?? 100),
    pan: V.int(pad.pan ?? 0),
    soloSetting: V.bool(!!pad.solo),
    muteSetting: V.bool(!!pad.mute),
    colourIndex: V.int(i),
  };
  if (pad.instrument) props.instrument = V.string(pad.instrument);
  const playback = makeNode('PlaybackData', {
    startSample: V.int(0),
    loopStartSample: V.int(0),
    lengthSample: V.int(pad.frames ?? 0),
    bLoop: V.bool(!!pad.loop),
    bReverse: V.bool(false),
    pitchCent: V.int(pad.pitch ?? 0),
    stretchMode: V.string(pad.stretch ?? 'Off'),
    audioSourceUrl: V.string(pad.url ?? ''),
  });
  const fxKids = pad.fxSlots ? pad.fxSlots.map((f, k) => fxNode(`InsertFx${k}`, f)) : [makeNode('InsertFx0', { effectType: V.string(pad.fx ?? 'Off') })];
  const kids = [playback, makeNode('SliceData', { ...(pad.grids ? { grids: V.array(pad.grids.map((g) => V.int(g))) } : {}), nGrids: V.int(pad.nGrids ?? 1) }), ...fxKids, makeNode('SendData', { sendAmount: V.int(pad.send ?? 0) })];
  if (pad.env) {
    kids.push(makeNode('AmpEnvelopeData', Object.fromEntries(Object.entries(pad.env).map(([k, v]) => [k, typeof v === 'boolean' ? V.bool(v) : typeof v === 'string' ? V.string(v) : k === 'volumeIndex' ? V.int(v) : V.double(v)]))));
  }
  const leaves = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, typeof v === 'boolean' ? V.bool(v) : typeof v === 'string' ? V.string(v) : Number.isInteger(v) ? V.int(v) : V.double(v)]));
  if (pad.seq) kids.push(makeNode('SequencerData', leaves(pad.seq)));
  if (pad.lfo) kids.push(makeNode('LfoData', { ...leaves(pad.lfo), ...(Number.isFinite(pad.lfo.speed) ? { speed: V.double(pad.lfo.speed) } : {}) })); // speed is a double in real files, the other numbers ints
  return makeNode(`TrackData${i}`, props, kids);
}

function sceneNode(slot, sc) {
  const tracks = Array.from({ length: 16 }, (_, i) => trackNode(i, sc.pads?.[i]));
  const routing = makeNode('RoutingData', { assignMode: V.string(sc.assignMode ?? '4Assign'), ...(sc.effectMode ? { effectMode: V.string(sc.effectMode) } : {}) }, Array.from({ length: 16 }, (_, i) => makeNode(`TrackRoutingData${i}`, { assignableOutCh: V.string(sc.outs?.[i] ?? (i === 0 ? 'AssignTo1' : 'AssignToNull')) })));
  const props = { colourIndex: V.int(-1), name: V.string(sc.name ?? ''), bpm: V.double(sc.bpm ?? 0) };
  if (sc.follow) { const v = packFollow(sc.follow); if (v !== null) props.sp16xFollow = V.int(v); }
  return makeNode(sceneNodeName(slot), props, [
    ...tracks, ...(sc.patterns || []).map(patternNode), ...(sc.noSendFx ? [] : [sc.sendFx ? fxNode('SendFx', sc.sendFx) : makeNode('SendFx', { effectType: V.string('Off') })]), sc.masterFx ? fxNode('MasterFx', sc.masterFx) : makeNode('MasterFx', { effectType: V.string('Off') }), routing,
  ]);
}

/** Builds a vltrgzip project (or the bare tree with `wrap: false`). */
export async function buildProject({ bpm = 125, scenes = [], arrangement, wrap = true, startScene, startPattern, busBoth } = {}) {
  const kids = scenes.map((sc, i) => sceneNode(sc.slot ?? i, sc));
  if (arrangement) {
    kids.push(makeNode('ArrangementData0', { length: V.int(arrangement.length), Sections: V.binary(zlib.deflateSync(encodeArrangementSections(arrangement))) }));
  }
  const props = {
    masterVolume: V.int(100), bPlayArrangement: V.bool(true), swingRate: V.int(25), projectBpm: V.double(bpm), sceneIndex: V.int(startScene === undefined ? 0 : startScene & 15), patternIndex: V.int(startPattern === undefined ? 0 : startPattern & 15),
  };
  if (busBoth) props.sp16BusFx = V.string('BOTH');
  if (startScene >= 16) props.sp16xSceneIndex = V.int(startScene); // stock holds index & 15, the real start scene goes in the extra
  if (startPattern >= 16) props.sp16xPatternIndex = V.int(startPattern);
  const root = makeNode('ProjectData', props, kids);
  const payload = serialize(root);
  return wrap ? wrapContainer(payload, { deflate: nodeDeflate }) : payload;
}

/** A project with bank A complete (16 scenes, 0..15; `bankA(slot)` returns the scene for a slot, default a named empty one) plus the given bank B-D scenes (slot >= 16). */
export const fullProject = (bankScenes = [], { bankA = (slot) => ({ name: `A${slot + 1}`, pads: [{ url: '$Ext0/%Smp/Kit/a.wav' }], patterns: [{ index: 0, length: 16, steps: [{ track: 0, step: slot % 16 }] }] }), ...rest } = {}) => buildProject({
  scenes: [...Array.from({ length: 16 }, (_, slot) => ({ slot, ...bankA(slot) })), ...bankScenes],
  ...rest,
});

const DEFAULT_ENV = { attackNorm: 0, holdNorm: 1, releaseNorm: 0, volumeIndex: 127, bSync: false, bVelocityEffective: true, bRetriggerMode: false, attackCurveType: 'Linear', releaseCurveType: 'Linear' };

/**
 * One scene of the synthetic template project. Every track carries the blocks the writers patch (amp envelope, send, insert FX, slice grid),
 * so a blank scene (`blank: true`: no pattern, no sample reference) can be cloned by the song writers.
 * A populated scene has 8 loaded pads (mute on pad 6, solo on pad 7), per-pad send and insert FX, two patterns (mute/solo flags on the first), send, master and routing.
 */
export function templateScene(slot, { blank = false } = {}) {
  const pads = Array.from({ length: 16 }, (_, i) => {
    const loaded = !blank && i < 8;
    return {
      url: loaded ? `$Ext0/%Smp/Fixture/pad${i + 1}.wav` : '',
      frames: loaded ? 44100 * (i + 1) : 0,
      loop: loaded && i % 2 === 0,
      volume: 100 - i,
      pan: i - 8,
      mute: !blank && i === 5,
      solo: !blank && i === 6,
      send: blank ? 0 : i * 8,
      fxSlots: [{ type: blank ? 'Off' : 'Delay', x: [0.5, 0.25, 0, 0, 0, 0] }, { type: 'Off' }],
      env: DEFAULT_ENV,
    };
  });
  if (blank) return { slot, name: '', pads };
  return {
    slot,
    name: `Fixture ${String.fromCharCode(65 + (slot >> 2))}${(slot & 3) + 1}`,
    bpm: 120 + slot,
    pads,
    outs: Array.from({ length: 16 }, (_, i) => `AssignTo${(i % 4) + 1}`),
    sendFx: { type: 'Reverb', x: [0.3, 0.6, 0, 0, 0, 0] },
    masterFx: { type: 'Compressor', x: [0.2, 0.4, 0, 0, 0, 0] },
    patterns: [
      { index: 0, length: 16, trackMutes: [5], trackSolos: [6], steps: [{ track: 0, step: 0, velocity: 110 }, { track: 1, step: 4, prob: 30 }, { track: 2, step: 8 }] },
      { index: 1, length: 32, steps: [{ track: 3, step: slot % 16 }, { track: 4, step: 31 }] },
    ],
  };
}

/**
 * The synthetic full template project (replaces a factory demo in tests): 16 scenes, the first `populated` of them from `templateScene`
 * and the rest blank, plus `ArrangementData0` (default: three rows). Resolves to a vltrgzip file, or the bare tree with `wrap: false`.
 * `arrangement` = rows { sceneIndex, patternIndex, repeats, bpm }; other options go to `buildProject`.
 */
export const fullTemplateProject = ({
  populated = 4,
  arrangement = [{ sceneIndex: 0, patternIndex: 0, repeats: 1, bpm: 0 }, { sceneIndex: 0, patternIndex: 1, repeats: 2, bpm: 0 }, { sceneIndex: 1, patternIndex: 0, repeats: 1, bpm: 124 }],
  ...rest
} = {}) => buildProject({
  scenes: Array.from({ length: 16 }, (_, slot) => templateScene(slot, { blank: slot >= populated })),
  arrangement,
  ...rest,
});
