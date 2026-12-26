import test from 'node:test';
import assert from 'node:assert/strict';
import { dockFor, dockTab, homeDock, arrangerDock } from '../sp16-ember-dock.js';

const pad = {
  sample: 'a.wav', volume: 100, pan: 0, pitchCent: 0, stretchMode: 'Off', bLoop: true, triggerMode: 'Gate',
};

test('HOME dock has six cells in EMBER order with the volume bar', () => {
  const cells = dockFor({ page: 'home', pad });
  assert.equal(cells.length, 6);
  assert.deepEqual(cells.map((c) => c.label), ['VOLUME', 'PAN', 'PITCH', 'TIME STRETCH', 'LOOP', 'TRIGGER MODE']);
  assert.equal(cells[0].text, '100');
  assert.ok(cells[0].ratio > 0.78 && cells[0].ratio < 0.8);
  assert.equal(cells[4].text, 'ON');
  assert.deepEqual(cells.filter((c) => c.lockable).map((c) => c.id), ['volume', 'pan']);
});

test('HOME dock is read-only until the sequencer phase: no cell turns', () => {
  assert.ok(homeDock(pad).every((c) => c.turn === null));
});

test('an empty pad shows dashes and no volume bar', () => {
  const cells = homeDock({ sample: null, volume: undefined, pan: 0 });
  assert.equal(cells[0].text, '--');
  assert.equal(cells[0].ratio, null);
  assert.equal(cells[2].text, '--');
});

test('a tweaked volume replaces the file volume', () => {
  assert.equal(homeDock(pad, 80)[0].text, '80');
});

test('TRACK MENU shows the same dock as HOME', () => {
  assert.deepEqual(dockFor({ page: 'trackmenu', pad }).map((c) => c.text), homeDock(pad).map((c) => c.text));
});

test('pages without a dock return no cells', () => {
  for (const page of ['project', 'utility', 'display', 'apps', 'tools', 'about']) assert.deepEqual(dockFor({ page }), []);
});

test('ARRANGER dock: SCENE, PATTERN, REPEAT, BPM turn through arrStep, MOVE ROW (knob 6) through arrMove, HEADPHONES is read-only', () => {
  const calls = [];
  const cells = dockFor({ page: 'arranger', row: { scene: 2, pattern: 4, repeats: 2, bpm: 120 }, rowIndex: 6, ops: { arrStep: (f, d) => calls.push([f, d]), arrMove: (d) => calls.push(['move', d]) } });
  assert.deepEqual(cells.map((c) => c.label), ['SCENE', 'PATTERN', 'REPEAT', 'BPM', 'HEADPHONES', 'MOVE ROW']);
  assert.deepEqual([...cells.slice(0, 4), cells[5]].map((c) => c.text), ['03', '05', '2', '120.0', 'ROW 7']);
  cells[0].turn(1); cells[1].turn(-1); cells[2].turn(1); cells[3].turn(-1); cells[5].turn(1);
  assert.deepEqual(calls, [['scene', 1], ['pattern', -1], ['repeats', 1], ['bpm', -1], ['move', -1]]);
  assert.equal(cells[4].turn, null);
});

test('ARRANGER dock without a focused row has no turning cells', () => {
  const cells = arrangerDock(null, { arrStep: () => assert.fail('must not be called') });
  assert.ok(cells.every((c) => c.turn === null));
  assert.equal(cells[0].text, '--');
});

test('dock tab names what the knobs belong to', () => {
  assert.equal(dockTab({ page: 'home', track: 12 }), 'TRACK 13');
  assert.equal(dockTab({ page: 'arranger' }), 'ARRANGER');
  assert.equal(dockTab({ page: 'utility' }), '');
});

test('row BPM knob: "--" starts at the tempo the row plays at, 1 BPM a click (fine 0.1), below the minimum goes back to "--"', async () => {
  const { rowBpmStep, rowTempo, ROW_BPM_MIN } = await import('../sp16-ember-arranger.js');
  const rows = [{ bpm: 0 }, { bpm: 128 }, { bpm: 0 }];
  assert.equal(rowTempo(rows, 2, 90), 128);
  assert.equal(rowTempo(rows, 0, 90), 90);
  assert.equal(rowBpmStep(rows, 2, 1, { fallback: 90 }), 128);
  assert.equal(rowBpmStep(rows, 0, 1, { fallback: 90 }), 90);
  assert.equal(rowBpmStep(rows, 2, -1, { fallback: 90 }), 0);
  assert.equal(rowBpmStep(rows, 1, 1), 129);
  assert.equal(rowBpmStep(rows, 1, -1, { fine: true }), 127.9);
  assert.equal(rowBpmStep([{ bpm: ROW_BPM_MIN }], 0, -1), 0);
});
