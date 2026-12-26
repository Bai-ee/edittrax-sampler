// useSp16PatternEdit: only an arrangement op hands rows to the player (and so stops the transport); step edits after it do not.
import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToString } from 'react-dom/server';
import useSp16PatternEdit from '../useSp16PatternEdit.js';

test('arrangement ops call onArrangement once; later step / vel / prob / length edits do not', () => {
  const base = {
    arrangement: { length: 1, rows: [{ row: 0, scene: 0, pattern: 0, repeats: 1, bpm: 0 }] }, playArrangement: false,
    scenes: [{ slot: 0, tracks: [], patterns: [{ index: 0, length: 16, realLength: 16, events: [{ trackIndex: 0, stepIndex: 0 }], extEvents: [] }] }],
  };
  const projectRef = { current: base };
  const projectNowRef = { current: base };
  const calls = [];
  const player = { setScenes: () => {} };
  let api;
  function Probe() {
    api = useSp16PatternEdit({
      projectRef, projectNowRef, setProject: (p) => { projectNowRef.current = p; }, playerRef: { current: player }, onArrangement: (a) => calls.push(a),
    });
    return null;
  }
  renderToString(React.createElement(Probe));
  const at = { scene: 0, pattern: 0, track: 0, step: 0 };
  api.arrangementEdit({ op: 'arr-set', row: 0, repeats: 3 });
  assert.equal(calls.length, 1);
  api.arrangementEdit({ op: 'arr-on', on: true });
  assert.equal(calls.length, 2);
  api.toggleStep({ ...at, step: 3 }, false);
  api.setLength(0, 0, 32);
  api.setFocus(at);
  api.defaultVelocity(); api.defaultProb();
  assert.equal(calls.length, 2); // still two: step / length edits never stop the transport
  assert.equal(projectNowRef.current.arrangement.rows[0].repeats, 3);
});
