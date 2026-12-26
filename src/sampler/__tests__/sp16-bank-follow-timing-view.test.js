// SP-16 bank, follow and timing view helpers: bank labels / info, follow rule stepping and texts, per-track timing stepping and texts.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  sceneLabel, bankInfo, nextBankWithScenes, newSceneBlocker, stepRule, actText, targetText, ruleSummary, stepTiming, trackTimingOf, rateText, lengthText, startText, emberInUse, RESET_TEXT, ruleOf,
} from '../sp16-bank-follow-timing-view.js';
import { savedEditText } from '../sp16-virtual-client.js';

const scenes = (n, extra = []) => [...Array.from({ length: n }, (_, slot) => ({ slot })), ...extra.map((slot) => ({ slot }))];

test('sceneLabel: bank letter + two digit slot once banks matter, plain two digits otherwise', () => {
  assert.equal(sceneLabel(0, false), '01'); assert.equal(sceneLabel(15, true), 'A16'); assert.equal(sceneLabel(16, true), 'B01'); assert.equal(sceneLabel(63, true), 'D16');
});

test('bankInfo: which banks hold scenes, the next free index, bank A complete', () => {
  const full = bankInfo(scenes(16, [16, 17]));
  assert.deepEqual(full.has, [true, true, false, false]); assert.equal(full.next, 18); assert.equal(full.bankAFull, true);
  const short = bankInfo(scenes(3));
  assert.equal(short.bankAFull, false); assert.equal(short.next, 3);
  assert.equal(bankInfo(scenes(64)).next, null);
  assert.equal(newSceneBlocker(short), 'BANK A NEEDS ALL 16 SCENES FIRST');
  assert.equal(newSceneBlocker(bankInfo(scenes(64))), 'ALL 64 SCENES IN USE');
  assert.equal(newSceneBlocker(full), '');
});

test('nextBankWithScenes: wraps over banks that hold scenes, stays when it is the only one', () => {
  assert.equal(nextBankWithScenes([true, true, false, true], 1), 3);
  assert.equal(nextBankWithScenes([true, true, false, true], 3), 0);
  assert.equal(nextBankWithScenes([true, false, false, false], 0), 0);
});

test('stepRule: act wraps over 9 actions, count 1..64, chance in 5s inside 1..100, target 0..63, bars toggles', () => {
  const off = ruleOf(undefined);
  assert.equal(off.act, 0); assert.equal(off.count, 1); assert.equal(off.chance, 100);
  assert.equal(stepRule(off, 'act', -1).act, 8); assert.equal(stepRule({ ...off, act: 8 }, 'act', 1).act, 0);
  assert.equal(stepRule({ ...off, act: 1, count: 64 }, 'count', 1).count, 64); assert.equal(stepRule({ ...off, act: 1 }, 'count', -1).count, 1);
  assert.equal(stepRule({ ...off, count: 60 }, 'count', 1, { shift: true }).count, 64);
  assert.equal(stepRule(off, 'chance', -1).chance, 95);
  assert.equal(stepRule({ ...off, chance: 5 }, 'chance', -1).chance, 1); assert.equal(stepRule({ ...off, chance: 1 }, 'chance', 1).chance, 5); assert.equal(stepRule(off, 'chance', 1).chance, 100);
  assert.equal(stepRule({ ...off, target: 63 }, 'target', 1).target, 63); assert.equal(stepRule(off, 'target', -1).target, 0);
  assert.equal(stepRule(off, 'bars', 1).bars, true);
});

test('follow texts: act names, GOTO target as a scene label or a pattern number, one-line summary', () => {
  assert.equal(actText({ act: 5 }), 'RANDOM'); assert.equal(actText(undefined), 'OFF');
  assert.equal(targetText({ act: 7, target: 17 }, 'scene'), 'B02'); assert.equal(targetText({ act: 7, target: 4 }, 'pattern'), '05');
  assert.equal(ruleSummary({ act: 1, count: 2, chance: 50 }), 'NEXT EVERY 2 PLAYS 50%');
  assert.equal(ruleSummary({ act: 7, count: 4, bars: true, chance: 100, target: 20 }, 'scene'), 'GOTO B05 EVERY 4 BARS');
  assert.equal(ruleSummary({ act: 8, count: 1, chance: 100 }), 'STOP'); assert.equal(ruleSummary(undefined), 'FOLLOW OFF');
});

test('timing: defaults, stepping with clamps and shift, texts', () => {
  assert.deepEqual(trackTimingOf(null, 3), { length: 0, start: 0, rate: 2 });
  assert.deepEqual(trackTimingOf({ lengths: [0, 0, 0, 12], starts: [0, 0, 0, 4], rates: [2, 2, 2, 0] }, 3), { length: 12, start: 4, rate: 0 });
  assert.equal(stepTiming('length', 0, -1), 0); assert.equal(stepTiming('length', 250, 1, { shift: true }), 256); assert.equal(stepTiming('start', 255, 1), 255); assert.equal(stepTiming('start', 3, 1, { shift: true }), 19);
  assert.equal(stepTiming('rate', 5, 1), 5); assert.equal(stepTiming('rate', 0, -1), 0); assert.equal(stepTiming('reset', 6, 1), 0); assert.equal(stepTiming('reset', 0, -1), 6);
  assert.equal(rateText(2), '1/16'); assert.equal(rateText(0), '1/32'); assert.equal(rateText(5), '1/4');
  assert.equal(lengthText(0), 'PTN'); assert.equal(lengthText(12), '12'); assert.equal(startText(0), '1'); assert.deepEqual(RESET_TEXT.length, 7);
});

test('emberInUse: bank scene, scene / pattern follow or pattern timing', () => {
  assert.equal(emberInUse({ scene: { slot: 3 }, pattern: {} }), false);
  assert.equal(emberInUse({ scene: { slot: 16 }, pattern: {} }), true);
  assert.equal(emberInUse({ scene: { slot: 1, follow: { act: 1 } }, pattern: {} }), true);
  assert.equal(emberInUse({ scene: { slot: 1 }, pattern: { follow: { act: 1 } } }), true);
  assert.equal(emberInUse({ scene: { slot: 1 }, pattern: { timing: { reset: 2 } } }), true);
  assert.equal(emberInUse({ scene: null, pattern: null }), false);
});

test('the saved line names the bank, follow and timing flags: UNVERIFIED: BANKS, FOLLOW, TRACK TIMING', () => {
  const line = savedEditText('X EDIT.tpkg', { unverified: ['banks', 'follow', 'track-timing'] });
  assert.match(line, /UNVERIFIED: BANKS, FOLLOW, TRACK TIMING$/);
});
