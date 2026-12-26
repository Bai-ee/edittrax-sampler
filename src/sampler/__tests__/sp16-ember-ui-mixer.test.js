import test from 'node:test';
import assert from 'node:assert/strict';
import {
  mixerColumns, pageTracks, stepSendAmount, sendOp, outOp, nextOut, outputRows, mixerDock, outputDock,
} from '../sp16-ember-mixer.js';
import { soundDockFor, slotKeyOf } from '../sp16-ember-sound-dock.js';
import { cleanFxOp } from '../sp16-fx-edit.js';

const track = (o = {}) => ({
  trackMode: 'TrackModeSample', slots: [], sendAmount: 20, out: 'AssignToNull', ...o,
});
const scene = {
  fx: {
    assignMode: '4Assign', effectMode: 'EffectModeSend', busBoth: false, send: { type: 'Off' }, master: { type: 'Off' },
    tracks: Array.from({ length: 16 }, (_, i) => track(i === 3 ? { trackMode: 'TrackModeMidi' } : {})),
  },
  tracks: Array.from({ length: 16 }, (_, i) => ({ sample: i < 8 ? 'x.wav' : null, volume: 127, pan: 0 })),
};

test('16 mixer columns; MIDI track has no send or output', () => {
  const cols = mixerColumns(scene);
  assert.equal(cols.length, 16);
  assert.equal(cols[0].send, 20);
  assert.equal(cols[3].send, null);
  assert.equal(cols[3].out, '--');
  assert.equal(cols[0].used, true);
  assert.equal(cols[9].used, false);
});

test('phone shows eight tracks per page, desktop all sixteen', () => {
  assert.deepEqual(pageTracks(true, 1), [8, 9, 10, 11, 12, 13, 14, 15]);
  assert.equal(pageTracks(false, 0).length, 16);
});

test('send steps are bounded 0..127 and the op passes the validator', () => {
  assert.equal(stepSendAmount(125, 3), 127);
  assert.equal(stepSendAmount(2, -3), 0);
  assert.equal(stepSendAmount(10, 1, true), 11);
  assert.equal(sendOp(2, 5, 999).amount, 127);
  assert.doesNotThrow(() => cleanFxOp(sendOp(2, 5, 64)));
});

test('output steps stay inside the scene assign mode list', () => {
  const next = nextOut(scene.fx, 0, 1);
  assert.ok(next && next !== 'AssignToNull');
  assert.doesNotThrow(() => cleanFxOp(outOp(1, 0, next)));
  assert.equal(nextOut({ ...scene.fx, assignMode: 'Unknown' }, 0, 1), null);
});

test('output rows: MIDI row is not editable', () => {
  const rows = outputRows(scene);
  assert.equal(rows[0].editable, true);
  assert.equal(rows[3].editable, false);
});

test('mixer dock: SEND AMOUNT is the only live knob and calls onSend', () => {
  const col = mixerColumns(scene)[0];
  const calls = [];
  const cells = mixerDock({ col, fx: scene.fx, onSend: (d, s) => calls.push([d, s]) });
  assert.deepEqual(cells.map((c) => c.label), ['VOLUME', 'PAN', 'SEND AMOUNT', 'HEADPHONES', 'SEND', 'MASTER']);
  assert.deepEqual(cells.map((c) => !!c.turn), [false, false, true, false, false, false]);
  cells[2].turn(1);
  assert.deepEqual(calls, [[1, false]]);
  const midi = mixerDock({ col: mixerColumns(scene)[3], fx: scene.fx, onSend: () => {} });
  assert.equal(midi[2].turn, null);
});

test('output dock: OUT ASSIGN turns, MIDI track does not', () => {
  const cells = outputDock({ col: mixerColumns(scene)[0], fx: scene.fx, onTrack: () => {}, onOut: () => {} });
  assert.deepEqual(cells.map((c) => !!c.turn), [true, false, true, false, false, false]);
  assert.equal(outputDock({ col: mixerColumns(scene)[3], fx: scene.fx, onTrack: () => {}, onOut: () => {} })[2].turn, null);
});

test('soundDockFor routes pages to docks; knobs reach the sound actions', () => {
  const log = [];
  const sound = {
    busKey: 'master', slotAt: () => ({ type: 'Off' }), turnParam: (...a) => log.push(['p', ...a]), turnSend: (...a) => log.push(['s', ...a]), stepTrack: () => {}, stepOutput: () => {},
  };
  const mixer = soundDockFor({ page: 'mixer', sound, scene, selTrack: 2, shift: false });
  mixer.cells[2].turn(1);
  assert.deepEqual(log[0], ['s', 2, 1]);
  assert.equal(mixer.tab, 'MIXER TRACK 3');
  assert.equal(slotKeyOf('busfx', 'master'), 'master');
  assert.equal(slotKeyOf('fx3', 'send'), 2);
  assert.equal(soundDockFor({ page: 'fx1', sound, scene, selTrack: 0, shift: false }).tab, 'TRACK 1 FX1 OFF');
  assert.equal(soundDockFor({ page: 'home', sound, scene, selTrack: 0 }), null);
});

test('TRACK SETTING: six knobs end in valid trk ops, OUT ASSIGN ends in an fx-out op', async () => {
  const { cleanTrackOp } = await import('../sp16-track-edit.js');
  const { HEADER_BUTTONS } = await import('../sp16-ember-pages.js');
  const { isSoundPage } = await import('../sp16-ember-fx.js');
  assert.equal(HEADER_BUTTONS[0].live, true);
  assert.equal(isSoundPage('tracksetting'), true);
  const sc = { ...scene, tracks: scene.tracks.map((p) => ({ ...p, triggerMode: 'OneShot', chokeGroup: -1, stretchMode: 'Off' })) };
  const fields = []; const outs = [];
  const sound = { setField: (f, v) => fields.push([f, v]), stepOutput: (t, d) => outs.push([t, d]) };
  const { cells, tab } = soundDockFor({ page: 'tracksetting', sound, scene: sc, selTrack: 0, shift: false });
  assert.equal(tab, 'TRACK 1 TRACK SETTING');
  assert.deepEqual(cells.map((c) => c.label), ['VOLUME', 'PAN', 'TRIGGER MODE', 'CHOKE GROUP', 'PLAYBACK MODE', 'OUT ASSIGN']);
  cells.slice(0, 5).forEach((c) => c.turn(1));
  assert.deepEqual(fields, [['volume', 127], ['pan', 1], ['triggerMode', 'Gate'], ['chokeGroup', 0], ['stretchMode', 'Resample']]);
  fields.forEach(([field, value]) => assert.doesNotThrow(() => cleanTrackOp({ op: 'trk', scene: 0, track: 0, field, value })));
  cells[5].turn(1);
  assert.deepEqual(outs, [[0, 1]]);
  const midi = soundDockFor({ page: 'tracksetting', sound, scene: sc, selTrack: 3, shift: false });
  assert.equal(midi.cells[5].turn, null);
});
