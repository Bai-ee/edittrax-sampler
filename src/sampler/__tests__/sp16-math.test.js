import { test } from 'node:test';
import assert from 'node:assert/strict';
import { clamp, clamp01, clampInt, finiteOr, finiteOrUndef, dbToGain, centsToRatio } from '../sp16-math.js';

test('clamp limits to lo..hi and passes NaN through', () => {
  assert.equal(clamp(5, 0, 3), 3);
  assert.equal(clamp(-5, 0, 3), 0);
  assert.equal(clamp(2, 0, 3), 2);
  assert.ok(Number.isNaN(clamp(NaN, 0, 3)));
});

test('clamp01 reads a non-finite value as 0', () => {
  assert.equal(clamp01(2), 1);
  assert.equal(clamp01(-1), 0);
  assert.equal(clamp01(0.25), 0.25);
  assert.equal(clamp01(NaN), 0);
  assert.equal(clamp01(Infinity), 0);
  assert.equal(clamp01(undefined), 0);
});

test('clampInt rounds then limits', () => {
  assert.equal(clampInt(2.6, 0, 10), 3);
  assert.equal(clampInt(2.4, 0, 10), 2);
  assert.equal(clampInt(99, 0, 10), 10);
  assert.equal(clampInt(-4, 0, 10), 0);
});

test('finiteOr and finiteOrUndef', () => {
  assert.equal(finiteOr(3, 9), 3);
  assert.equal(finiteOr(NaN, 9), 9);
  assert.equal(finiteOr('3', 9), 9);
  assert.equal(finiteOr(undefined, 9), 9);
  assert.equal(finiteOrUndef(0), 0);
  assert.equal(finiteOrUndef(Infinity), undefined);
});

test('dbToGain and centsToRatio', () => {
  assert.equal(dbToGain(0), 1);
  assert.ok(Math.abs(dbToGain(-6.0206) - 0.5) < 1e-4);
  assert.equal(dbToGain(20), 10);
  assert.equal(centsToRatio(0), 1);
  assert.equal(centsToRatio(1200), 2);
  assert.equal(centsToRatio(-1200), 0.5);
});
