// SP-16 track edit ops (EMBER track pages): reader fields, op clean / push, the view layer the CLASSIC and EMBER glass share, the tree layer SAVE writes,
// and the EMBER dock cells that read and write them. Synthetic projects only (fake names).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readSp16File } from '../sp16-project-reader.js';
import { buildProject, nodeDeflate, nodeInflate } from './fixtures/ember-project-builder.js';
import { pushPatternOp, scenesWithPatternOps, editProjectPayload, cleanPatternOps } from '../sp16-pattern-edit.js';
import {
  cleanTrackOp, tracksWithOps, trackValue, lfoDestText, knobToNorm, normToKnob, TRACK_FIELDS,
} from '../sp16-track-edit.js';
import { parse, getNode } from '../ember/prj/valuetree.mjs';
import { unwrapContainer } from '../ember/prj/container.mjs';

const io = { inflate: nodeInflate, deflate: nodeDeflate };
const T0 = 'ProjectData/SceneData0/TrackData0';
const treeOf = async (bytes) => parse((await unwrapContainer(bytes, { inflate: nodeInflate })).payload);
const leaf = (root, p, name) => getNode(root, p).props.find((x) => x.name === name)?.var;
const LFO = { speed: 21 / 127, depth: 63, phaseOffset: 0, destination: 0, type: 'Sine', triggerMode: 'Trigger', triggerOn: 'Full', sync: false, randStartNum: 0, bypass: false };
const ENV = { attackNorm: 0, holdNorm: 1, releaseNorm: 0, volumeIndex: 127, bSync: false, bVelocityEffective: true, bBypass: false };
const project = () => buildProject({
  scenes: [{ slot: 0, name: 'Fake A', pads: [{ url: '$Ext0/%Smp/fake-a.wav', volume: 90, pan: -4, pitch: 200, env: ENV, lfo: LFO }, { url: '$Ext0/%Smp/fake-b.wav' }] }],
});
const trk = (field, value, o = {}) => ({ op: 'trk', scene: 0, track: 0, field, value, ...o });

test('reader: the pad carries the LFO block and the amp VELOCITY / SYNC fields as stored', async () => {
  const r = await readSp16File(await project(), 'T.prj');
  const pad = r.scenes[0].tracks[0];
  assert.equal(pad.volume, 90); assert.equal(pad.pan, -4); assert.equal(pad.pitchCent, 200);
  assert.equal(pad.ampEnv.volumeIndex, 127); assert.equal(pad.ampEnv.bSync, false);
  assert.deepEqual({ ...pad.lfo }, {
    speed: LFO.speed, depth: 63, phaseOffset: 0, destination: 0, type: 'Sine', triggerMode: 'Trigger', triggerOn: 'Full', sync: false, randStartNum: 0, bypass: false,
  });
  assert.equal(r.scenes[0].tracks[1].lfo, undefined); // a track without LfoData has none (never invented)
});

test('op: fields validated, numbers clamped, norms snapped to k / 127, enums only from the seen set', () => {
  assert.equal(cleanTrackOp(trk('volume', 999)).value, 127);
  assert.equal(cleanTrackOp(trk('pan', -200)).value, -64);
  assert.equal(cleanTrackOp(trk('lfo.depth', 70)).value, 63);
  assert.equal(cleanTrackOp(trk('amp.attackNorm', 0.5)).value, knobToNorm(64));
  assert.equal(normToKnob(cleanTrackOp(trk('lfo.speed', 2)).value), 127);
  assert.throws(() => cleanTrackOp(trk('lfo.type', 'Square')), /no value/); // an unseen string is never written
  assert.throws(() => cleanTrackOp(trk('lfo.destination', 12)), /no value/); // destination codes: the known list only
  assert.throws(() => cleanTrackOp(trk('nope', 1)), /unknown track field/);
  assert.throws(() => cleanTrackOp(trk('bLoop', 1)), /true or false/);
  assert.throws(() => cleanTrackOp(trk('volume', 1, { track: 16 })), /track/);
  assert.deepEqual(cleanPatternOps([trk('volume', 50)]), [trk('volume', 50)]); // joins the shared edit list
});

test('push: one op per field of a track (the last wins), other fields and tracks stay', () => {
  let ops = [];
  ops = pushPatternOp(ops, trk('volume', 10));
  ops = pushPatternOp(ops, trk('pan', 5));
  ops = pushPatternOp(ops, trk('volume', 20));
  ops = pushPatternOp(ops, trk('volume', 30, { track: 1 }));
  assert.deepEqual(ops.map((o) => `${o.track}:${o.field}=${o.value}`), ['0:pan=5', '0:volume=20', '1:volume=30']);
});

test('view: one model for CLASSIC, EMBER and the player; untouched pads and scenes keep their objects', async () => {
  const r = await readSp16File(await project(), 'T.prj');
  const ops = [trk('volume', 64), trk('lfo.depth', -20), trk('amp.releaseNorm', knobToNorm(40) ), trk('stretchMode', 'MT')].map(cleanTrackOp);
  const scenes = scenesWithPatternOps(r.scenes, r.scenes, ops);
  const pad = scenes[0].tracks[0];
  assert.equal(pad.volume, 64); assert.equal(pad.lfo.depth, -20); assert.equal(normToKnob(pad.ampEnv.releaseNorm), 40); assert.equal(pad.stretchMode, 'MT');
  assert.equal(pad.lfo.type, 'Sine'); // the rest of the block is kept
  assert.equal(scenes[0].tracks[1], r.scenes[0].tracks[1]);
  assert.equal(r.scenes[0].tracks[0].volume, 90); // the file model is never mutated
  assert.equal(scenesWithPatternOps(r.scenes, r.scenes, [])[0], r.scenes[0]);
  assert.equal(trackValue(pad, 'lfo.depth'), -20);
  const skipped = tracksWithOps(r.scenes[0].tracks, [cleanTrackOp(trk('lfo.depth', 5, { track: 1 }))], 0); // track 2 has no LfoData: nothing to show
  assert.equal(skipped, r.scenes[0].tracks);
});

test('tree: SAVE writes only the edited leaves with their stored types; no-change ops keep the original bytes', async () => {
  const src = await project();
  const noop = await editProjectPayload(src, [trk('volume', 90), trk('lfo.type', 'Sine'), trk('lfo.speed', LFO.speed)], io);
  assert.equal(noop.changed, false);
  assert.deepEqual(Buffer.from(noop.bytes), Buffer.from(src));
  const out = await editProjectPayload(src, [trk('volume', 70), trk('pitchCent', -300), trk('bLoop', true), trk('lfo.depth', -32), trk('lfo.destination', 30), trk('lfo.type', 'Saw'), trk('amp.attackNorm', knobToNorm(10))], io);
  assert.equal(out.changed, true);
  const a = await treeOf(src); const b = await treeOf(out.bytes);
  assert.equal(leaf(b, T0, 'volume').value, 70); assert.equal(leaf(b, T0, 'volume').type, 'int');
  assert.equal(leaf(b, `${T0}/PlaybackData`, 'pitchCent').value, -300);
  assert.equal(leaf(b, `${T0}/PlaybackData`, 'bLoop').value, true);
  assert.equal(leaf(b, `${T0}/LfoData`, 'depth').value, -32);
  assert.equal(leaf(b, `${T0}/LfoData`, 'destination').value, 30);
  assert.equal(leaf(b, `${T0}/LfoData`, 'type').value, 'Saw');
  assert.equal(leaf(b, `${T0}/AmpEnvelopeData`, 'attackNorm').type, 'double');
  assert.equal(normToKnob(leaf(b, `${T0}/AmpEnvelopeData`, 'attackNorm').value), 10);
  for (const k of ['pan', 'triggerMode']) assert.deepEqual(leaf(b, T0, k), leaf(a, T0, k));
  assert.deepEqual(leaf(b, `${T0}/LfoData`, 'speed'), leaf(a, `${T0}/LfoData`, 'speed'));
  const back = await readSp16File(out.bytes, 'T.prj'); // and the reader sees exactly what the view showed
  assert.equal(back.scenes[0].tracks[0].lfo.depth, -32); assert.equal(back.scenes[0].tracks[0].volume, 70);
});

test('tree: a field the file does not hold is refused with the op index (never added)', async () => {
  const src = await project();
  await assert.rejects(editProjectPayload(src, [trk('volume', 5), trk('lfo.depth', 5, { track: 1 })], io), (e) => e.code === 'TRACK_REFUSED' && e.opIndex === 1);
});

test('texts: destination codes, FX codes shown raw and never offered', () => {
  assert.equal(lfoDestText(0), 'OFF'); assert.equal(lfoDestText(30), 'PAN'); assert.equal(lfoDestText(31), 'CODE 31');
  assert.equal(lfoDestText(123), 'FX1 23'); assert.equal(lfoDestText(217), 'FX2 17'); assert.equal(lfoDestText(1020), 'CODE 1020');
  assert.ok(!TRACK_FIELDS['lfo.destination'].values.includes(123));
});

// ── EMBER dock cells (sp16-ember-track.js) ──────────────────────────────────
import { trackDock, trackChips, stepTrackField, fieldText } from '../sp16-ember-track.js';
import { mixerDock, mixerColumns } from '../sp16-ember-mixer.js';

const PAD = {
  volume: 90, pan: -4, pitchCent: 250, bLoop: false, triggerMode: 'OneShot', stretchMode: 'Off', bReverse: false, chokeGroup: -1, sample: { relPath: 'fake.wav' },
  startSample: 0, loopStartSample: 0, lengthSample: 1000, ampEnv: { ...ENV }, lfo: { ...LFO, destination: 123 },
};

test('dock: each page reads the real values with the unit labels; a turn writes the stepped value through onField', () => {
  const calls = [];
  const onField = (f, v) => calls.push([f, v]);
  const pb = trackDock({ page: 'playback', pad: PAD, onField });
  assert.deepEqual(pb.map((c) => c.label), ['PITCH', 'START', 'LOOP START', 'LENGTH', 'LOOP', 'TRIGGER MODE']);
  assert.equal(pb[0].text, '+2.50'); assert.equal(pb[3].text, '1000'); assert.equal(pb[3].turn, null); // sample positions: shown, not edited here
  pb[0].turn(1); assert.deepEqual(calls.pop(), ['pitchCent', 300]); // a semitone step snaps to the semitone grid
  trackDock({ page: 'playback', pad: PAD, onField, shift: true })[0].turn(-1); assert.deepEqual(calls.pop(), ['pitchCent', 249]);
  pb[4].turn(1); assert.deepEqual(calls.pop(), ['bLoop', true]);
  const amp = trackDock({ page: 'amp', pad: PAD, onField });
  assert.deepEqual(amp.map((c) => c.text), ['127', '0', 'INF', '0', 'OneShot', '--']);
  amp[3].turn(1); assert.equal(normToKnob(calls.pop()[1]), 1);
  const lfo = trackDock({ page: 'lfo', pad: PAD, onField });
  assert.deepEqual(lfo.map((c) => c.label), ['SPEED', 'DEPTH', 'PHASE OFFSET', 'DEST 2', 'DEPTH 2', 'DESTINATION']);
  assert.equal(lfo[1].text, '+63'); assert.equal(lfo[5].text, 'FX1 23');
  lfo[5].turn(1); assert.deepEqual(calls.pop(), ['lfo.destination', 10]); // an FX code steps into the known list, never to an unknown code
  lfo[1].turn(-1); assert.deepEqual(calls.pop(), ['lfo.depth', 62]);
  const home = trackDock({ page: 'home', pad: PAD, onField });
  assert.deepEqual(home.map((c) => c.text), ['90', 'L 4', '+2.50', 'OFF', 'OFF', 'OneShot']);
  home[1].turn(1); assert.deepEqual(calls.pop(), ['pan', -3]);
  assert.equal(trackDock({ page: 'home', pad: PAD, onField, volumeRaw: 70 })[0].turn, null); // AUTO TWEAK owns the level
  assert.ok(trackDock({ page: 'lfo', pad: { ...PAD, lfo: undefined }, onField }).every((c) => !c.turn)); // no LfoData: nothing to edit
  assert.ok(trackDock({ page: 'amp', pad: PAD, onField, enabled: false }).every((c) => !c.turn));
});

test('chips and mixer: switch-like settings cycle; MIXER VOLUME and PAN are live knobs on the same op', () => {
  const calls = [];
  const onField = (f, v) => calls.push([f, v]);
  const chips = trackChips({ page: 'lfo', pad: PAD, onField });
  assert.deepEqual(chips.map((c) => `${c.label} ${c.text}`), ['SHAPE SINE', 'MODE TRIGGER', 'TRIGGER ON FULL', 'SYNC OFF', 'BYPASS OFF']);
  chips[0].tap(); assert.deepEqual(calls.pop(), ['lfo.type', 'Triangle']);
  assert.equal(stepTrackField(PAD, 'stretchMode', 1), 'Resample');
  assert.equal(stepTrackField(PAD, 'chokeGroup', -1), -1);
  assert.equal(fieldText({ ...PAD, chokeGroup: 0 }, 'chokeGroup'), '1');
  const scene = { tracks: [PAD], fx: { tracks: [{ trackMode: 'Sample', sendAmount: 0, slots: [] }] } };
  const dock = mixerDock({ col: mixerColumns(scene)[0], fx: scene.fx, pad: PAD, onField, onSend: () => {} });
  dock[0].turn(1); assert.deepEqual(calls.pop(), ['volume', 91]);
  dock[1].turn(-1); assert.deepEqual(calls.pop(), ['pan', -5]);
  assert.equal(mixerDock({ col: mixerColumns(scene)[0], fx: scene.fx })[0].turn, null); // no pad handed in: read-only as before
});
