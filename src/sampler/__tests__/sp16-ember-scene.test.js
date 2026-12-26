import test from 'node:test';
import assert from 'node:assert/strict';
import {
  sceneCells, patternCells, barsOf, barsTag, patternReadout, firstPattern, stepBank, followLine, sceneManagerDock, bpmText, bpmJogDelta, BPM_POPUP_TABS,
} from '../sp16-ember-scene.js';
import { ACT } from '../sp16-bank-follow-timing-view.js';

const scenes = new Map([[0, { slot: 0, name: 'Alpha', patterns: [{ index: 0, length: 16 }, { index: 2, length: 128, realLength: 128 }] }], [17, { slot: 17, name: 'Beta', patterns: [{ index: 1, length: 16 }] }]]);

test('scene cells map a bank to 16 slots and mark selection', () => {
  const a = sceneCells(0, scenes, { sel: 0, playing: 0, focus: 3 });
  assert.equal(a.length, 16);
  assert.equal(a[0].exists, true);
  assert.equal(a[0].selected, true);
  assert.equal(a[3].focus, true);
  assert.equal(a[1].exists, false);
  const b = sceneCells(1, scenes, { sel: 17 });
  assert.equal(b[1].slot, 17);
  assert.equal(b[1].exists, true);
  assert.equal(b[1].selected, true);
  assert.equal(b[0].label, '01');
});

test('pattern cells show the bar tag of long patterns', () => {
  const cells = patternCells(scenes.get(0), { sel: 2 });
  assert.equal(cells.filter((c) => c.exists).length, 2);
  assert.equal(cells[2].tag, '8B');
  assert.equal(cells[0].tag, '');
  assert.equal(cells[2].selected, true);
  assert.equal(barsTag({ length: 16 }), '');
  assert.equal(barsOf({ length: 12 }), 1);
  assert.equal(barsOf({}), 1);
});

test('pattern readout and first pattern', () => {
  assert.equal(patternReadout({ length: 16 }, 0), 'PATTERN 01 1 BAR');
  assert.equal(patternReadout({ length: 64 }, 4), 'PATTERN 05 4 BARS');
  assert.equal(firstPattern(scenes.get(17)), 1);
  assert.equal(firstPattern(null), 0);
});

test('stepBank walks banks that hold scenes and wraps', () => {
  const has = [true, true, false, true];
  assert.equal(stepBank(has, 0, 1), 1);
  assert.equal(stepBank(has, 1, 1), 3);
  assert.equal(stepBank(has, 3, 1), 0);
  assert.equal(stepBank(has, 0, -1), 3);
  assert.equal(stepBank([true, false, false, false], 0, 1), 0);
});

test('follow line texts', () => {
  assert.equal(followLine('scene', undefined), 'SCENE FOLLOW OFF');
  assert.equal(followLine('pattern', { act: ACT.NEXT, count: 2, chance: 50, target: 0, bars: false }), 'PATTERN FOLLOW NEXT AFTER 2 PLAYS 50%');
  assert.equal(followLine('pattern', undefined, { hasTarget: false }), 'NO PATTERN HERE');
  assert.match(followLine('scene', { act: ACT.NEXT, count: 1, chance: 100, target: 0, bars: true }, { arr: true }), /BARS.*ARR ON/);
});

test('dock has six cells; follow cells turn only when a rule is on', () => {
  const calls = [];
  const ops = { bank: (d) => calls.push(['bank', d]), follow: (f, d) => calls.push([f, d]) };
  const off = sceneManagerDock({ bank: 0, has: [true, true, false, false], scope: 'scene', rule: undefined, ops });
  assert.deepEqual(off.map((c) => c.label), ['SCENE BANK', 'PATTERN BANK', 'SCENE FOLLOW', 'AFTER', 'CHANCE', 'GOTO']);
  assert.equal(off[1].turn, null);
  assert.equal(off[3].turn, null);
  off[0].turn(1); off[2].turn(1);
  assert.deepEqual(calls, [['bank', 1], ['act', 1]]);
  const goto = sceneManagerDock({ bank: 1, has: [true, true], scope: 'pattern', rule: { act: ACT.GOTO, count: 3, chance: 100, target: 4, bars: false }, ops });
  assert.equal(goto[0].text, 'B');
  assert.equal(goto[3].label, 'PLAYS');
  assert.equal(goto[3].text, '3');
  assert.equal(goto[5].text, '05');
  goto[5].turn(1);
  assert.deepEqual(calls[2], ['target', 1]);
});

test('single bank has no bank turn; no sm gives no cells', () => {
  assert.equal(sceneManagerDock({ bank: 0, has: [true, false, false, false], ops: { bank() {} } })[0].turn, null);
  assert.deepEqual(sceneManagerDock(null), []);
});

test('bpm helpers', () => {
  assert.equal(bpmText(120), '120.00');
  assert.equal(bpmText(0), '--');
  assert.equal(bpmJogDelta(2, false), 2);
  assert.equal(bpmJogDelta(2, true), 0.2);
  assert.equal(BPM_POPUP_TABS.filter((t) => t.live).map((t) => t.id).join(), 'bpm');
});
