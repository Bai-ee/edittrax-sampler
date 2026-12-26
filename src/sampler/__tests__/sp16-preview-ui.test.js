import test from 'node:test';
import assert from 'node:assert/strict';
import {
  middleEllipsis, barBeatStep, pageCount, pageOfStep, pageKeys, trackEventSteps, knobDrag, knobWheel, knobAngle, fxSettings, driveCurve,
  slotIndexFromPoint, previewOrder, mainOutGain, dbToMeterFrac, peakToMeterFrac, blockPeak, stretchLabel, panLabel, pitchLabel, triggerLabel, fmtHz,
} from '../sp16-preview-ui.js';
import {
  LAYOUT, boxStyle, padBox, keyRowBox, stepKeyBox, barKeyBox, barLedBox, encoderBox, barSteps, barKeyStates, barLedStates, lengthText,
  sceneFlow, SCENE_FLOW_OFF, mutePadHit, transport, TRANSPORT_STOPPED, nextText, paramReadout, tileAttrs, newestFirst, PARAM_LABELS,
} from '../sp16-preview-ui.js';
import { audibleTracks, createSequencer } from '../sp16-preview-player.js';

test('middle ellipsis keeps head and tail, exact length, no middle dot', () => {
  const out = middleEllipsis('WHU_122_Something_Long_h_Lp_16', 17);
  assert.equal(out.length, 17);
  assert.equal(out, 'WHU_122...h_Lp_16');
  assert.ok(out.includes('...') && !out.includes('·'));
  assert.equal(middleEllipsis('short', 17), 'short');
  assert.equal(middleEllipsis(null), '');
  assert.equal(middleEllipsis('abcdefghij', 4), 'abcdefghij', 'a budget too small to ellipsize leaves the text');
});

test('bar.beat.step', () => {
  assert.equal(barBeatStep(0), '001:01:01');
  assert.equal(barBeatStep(18), '002:01:03');
  assert.equal(barBeatStep(63), '004:04:04');
  assert.equal(barBeatStep(-5), '001:01:01');
});

test('page math', () => {
  assert.equal(pageCount(16), 1);
  assert.equal(pageCount(17), 2);
  assert.equal(pageCount(64), 4);
  assert.equal(pageCount(200), 4);
  assert.equal(pageCount(undefined), 1);
  assert.equal(pageOfStep(15), 0);
  assert.equal(pageOfStep(16), 1);
  assert.equal(pageOfStep(63), 3);
  const keys = pageKeys(1, 24);
  assert.equal(keys[0].step, 16);
  assert.equal(keys[7].inRange, true);
  assert.equal(keys[8].inRange, false);
});

test('track event steps', () => {
  const pattern = { events: [{ trackIndex: 3, stepIndex: 0 }, { trackIndex: 3, stepIndex: 20 }, { trackIndex: 4, stepIndex: 1 }] };
  assert.deepEqual([...trackEventSteps(pattern, 3)].sort((a, b) => a - b), [0, 20]);
  assert.equal(trackEventSteps({ legacy: true, events: pattern.events }, 3).size, 0);
  assert.equal(trackEventSteps(null, 3).size, 0);
});

test('knob value mapping', () => {
  assert.equal(knobDrag(0.5, 90), 1);
  assert.equal(knobDrag(0.5, -90), 0);
  assert.equal(knobDrag(0.5, 0), 0.5);
  assert.equal(knobDrag(0.9, 100), 1, 'clamped');
  assert.ok(Math.abs(knobWheel(0.5, 100) - 0.45) < 1e-9);
  assert.ok(Math.abs(knobWheel(0.5, -100) - 0.55) < 1e-9);
  assert.equal(knobWheel(0, 100), 0);
  assert.equal(knobAngle(0), -135);
  assert.equal(knobAngle(1), 135);
  assert.equal(knobAngle(NaN), -135);
});

test('filter mapping: inactive is transparent, active maps exponentially', () => {
  assert.deepEqual(fxSettings({ active: false, lpCut: 0.1, drive: 1 }), { hpHz: 10, lpHz: 20000, lpQdb: 0, driveK: 0 });
  const open = fxSettings({ active: true, lpCut: 1, hpCut: 0, lpRes: 0, drive: 0 });
  assert.ok(Math.abs(open.lpHz - 20000) < 1e-6);
  assert.ok(Math.abs(open.hpHz - 20) < 1e-9);
  const closed = fxSettings({ active: true, lpCut: 0, lpRes: 1, drive: 0.5, hpCut: 1 });
  assert.ok(Math.abs(closed.lpHz - 40) < 1e-9);
  assert.ok(Math.abs(closed.hpHz - 8000) < 1e-6);
  assert.equal(closed.lpQdb, 18);
  assert.equal(closed.driveK, 5);
  assert.equal(fmtHz(440), '440 Hz');
  assert.equal(fmtHz(2500), '2.50 kHz');
  assert.equal(mainOutGain(0.8), 1);
  assert.equal(mainOutGain(2), 1.25);
});

test('drive curve is odd, monotonic, full scale', () => {
  const c = driveCurve(4, 257);
  assert.ok(Math.abs(c[0] + 1) < 1e-6 && Math.abs(c[256] - 1) < 1e-6);
  assert.ok(Math.abs(c[128]) < 1e-6);
  for (let i = 1; i < c.length; i += 1) assert.ok(c[i] >= c[i - 1]);
  assert.ok(c[192] > 0.5, 'drive lifts the mid-level');
});

test('meter scale 0 -6 -12 -18 -30 -50 evenly spaced', () => {
  assert.equal(dbToMeterFrac(0), 1);
  assert.equal(dbToMeterFrac(6), 1);
  assert.ok(Math.abs(dbToMeterFrac(-6) - 0.8) < 1e-9);
  assert.ok(Math.abs(dbToMeterFrac(-12) - 0.6) < 1e-9);
  assert.ok(Math.abs(dbToMeterFrac(-18) - 0.4) < 1e-9);
  assert.ok(Math.abs(dbToMeterFrac(-30) - 0.2) < 1e-9);
  assert.equal(dbToMeterFrac(-50), 0);
  assert.equal(dbToMeterFrac(-90), 0);
  assert.ok(Math.abs(dbToMeterFrac(-24) - 0.3) < 1e-9);
  assert.equal(peakToMeterFrac(0), 0);
  assert.equal(peakToMeterFrac(1), 1);
  assert.ok(Math.abs(peakToMeterFrac(0.5) - dbToMeterFrac(-6.0206)) < 1e-4);
  assert.equal(blockPeak(Float32Array.from([0.1, -0.7, 0.3])), Math.fround(0.7));
});

test('screen parameter labels', () => {
  assert.equal(stretchLabel('MT'), 'M.TMP');
  assert.equal(stretchLabel('Off'), 'OFF');
  assert.equal(stretchLabel(undefined), 'OFF');
  assert.equal(stretchLabel('Resample'), 'RSMPL');
  assert.equal(panLabel(0), 'C');
  assert.equal(panLabel(-12), 'L 12');
  assert.equal(panLabel(7), 'R 7');
  assert.equal(pitchLabel(0), '0.00');
  assert.equal(pitchLabel(250), '+2.50');
  assert.equal(pitchLabel(-100), '-1.00');
  assert.equal(triggerLabel('Gate'), 'Gate');
  assert.equal(triggerLabel('OneShot'), 'OneShot');
  assert.equal(triggerLabel(undefined), 'OneShot');
});

test('preview mute override replaces the file mute, and still obeys solo', () => {
  const pads = Array.from({ length: 16 }, (_, i) => ({ muteSetting: i === 2 }));
  assert.equal(audibleTracks(null, pads)[2], false);
  assert.equal(audibleTracks(null, pads, new Map([[2, false]]))[2], true, 'override un-mutes a file-muted pad');
  assert.equal(audibleTracks(null, pads, new Map([[5, true]]))[5], false);
  const solo = Array.from({ length: 16 }, (_, i) => ({ soloSetting: i === 1 || i === 2 }));
  const a = audibleTracks(null, solo, new Map([[2, true]]));
  assert.equal(a[1], true);
  assert.equal(a[2], false);
  assert.equal(a[3], false);
});

test('sequencer follows a live mute override map', () => {
  const tracks = Array.from({ length: 16 }, () => ({ notEmulated: [], sample: null }));
  const scene = { slot: 0, tracks, effectiveBpm: 120, patterns: [{ index: 0, length: 16, events: [{ trackIndex: 0, stepIndex: 0 }, { trackIndex: 1, stepIndex: 0 }], trackMutes: Array(16).fill(false), trackSolos: Array(16).fill(false) }] };
  const ov = new Map();
  const seq = createSequencer({ scenes: [scene], muteOverride: ov });
  seq.start({ sceneSlot: 0 });
  assert.equal(seq.next().events.length, 2);
  for (let i = 0; i < 15; i += 1) seq.next();
  ov.set(1, true);
  assert.deepEqual(seq.next().events.map((e) => e.trackIndex), [0]);
});

// ── layout table ──
test('layout: key row is grouped 4 | 4 | 2 (measured per key), wide gaps between groups, all inside the unit', () => {
  const k = Array.from({ length: 10 }, (_, i) => keyRowBox(i));
  const gap = (i) => k[i + 1].x - (k[i].x + k[i].w);
  const inGroup = gap(0);
  assert.ok(Math.abs(gap(1) - inGroup) < 0.2 && Math.abs(gap(2) - inGroup) < 0.2, 'TRACK MUTE SLICE SCALE evenly spaced');
  assert.ok(Math.abs(gap(5) - gap(6)) < 0.2, 'REC STOP PLAY evenly spaced');
  assert.ok(gap(3) > inGroup * 2, 'gap after TRACK MUTE SLICE SCALE');
  assert.ok(gap(7) > gap(5) * 2, 'gap after SHIFT REC STOP PLAY');
  assert.ok(k.every((b, i) => i === 0 || b.x > k[i - 1].x), 'left to right');
  assert.ok(k[9].x + k[9].w < 100);
});

test('layout: every box is percent, inside the unit, and boxStyle writes percent strings', () => {
  const boxes = [...Object.values(LAYOUT).filter((v) => 'w' in v && 'h' in v && !('dx' in v)), padBox(0, 0), padBox(3, 3), stepKeyBox(0), stepKeyBox(15), barKeyBox(3), encoderBox(0), encoderBox(5)];
  for (const b of boxes) {
    assert.ok(b.x >= 0 && b.y >= 0 && b.x + b.w <= 100 && b.y + b.h <= 100, JSON.stringify(b));
  }
  assert.equal(boxStyle({ x: 1.5, y: 2, w: 3, h: 4 }).left, '1.5%');
  assert.equal(boxStyle({ x: 1, y: 2 }).width, undefined);
  assert.ok(barLedBox(0).y < barKeyBox(0).y);
  assert.ok(Math.abs((stepKeyBox(4).x - stepKeyBox(3).x) - (stepKeyBox(1).x - stepKeyBox(0).x)) < 1e-6, 'step keys are one even row');
  assert.ok(stepKeyBox(0).x < padBox(0, 0).x, 'step row starts at the left body edge, left of the pads');
});

// ── bar keys ──
test('bar keys: selected bar maps to its 16 steps; LEDs show the playing bar, not the selection', () => {
  assert.deepEqual(barSteps(0), [0, 15]);
  assert.deepEqual(barSteps(2), [32, 47]);
  assert.deepEqual(barSteps(9), [48, 63]);
  const keys = barKeyStates({ selBar: 1, length: 32 });
  assert.deepEqual(keys.map((k) => k.pressed), [false, true, false, false]);
  assert.deepEqual(keys.map((k) => k.inRange), [true, true, false, false]);
  const leds = barLedStates({ playBar: 0, length: 32 });
  assert.deepEqual(leds.map((l) => l.on), [true, false, false, false], 'playing bar 1 while bar 2 is selected');
  assert.ok(leds.every((l) => l.tone === 'green'));
  assert.deepEqual(barLedStates({ playBar: -1 }).map((l) => l.on), [false, false, false, false]);
});

test('bar keys: length mode turns the keys and LEDs blue for 1..N bars', () => {
  const keys = barKeyStates({ selBar: 3, length: 48, lengthMode: true });
  assert.deepEqual(keys.map((k) => [k.pressed, k.blue]), [[true, true], [true, true], [true, true], [false, false]]);
  const leds = barLedStates({ lengthMode: true, length: 48, playBar: 0 });
  assert.deepEqual(leds.map((l) => [l.on, l.tone]), [[true, 'blue'], [true, 'blue'], [true, 'blue'], [false, 'blue']]);
  assert.equal(lengthText(64), 'LENGTH 64');
  assert.equal(lengthText(24), 'LENGTH 24');
  assert.equal(lengthText(3), 'LENGTH 8');
  assert.equal(lengthText(undefined), 'LENGTH 16');
});

// ── scene select ──
test('scene select: a pattern key commits the previewed scene', () => {
  let r = sceneFlow(SCENE_FLOW_OFF, { type: 'enter', cur: { scene: 0, pattern: 2 } });
  assert.equal(r.state.phase, 'scene');
  r = sceneFlow(r.state, { type: 'pickScene', slot: 4 });
  assert.deepEqual([r.state.phase, r.state.preview, r.commit], ['pattern', 4, null]);
  r = sceneFlow(r.state, { type: 'pickScene', slot: 5 }); // changing mind while previewing
  assert.equal(r.state.preview, 5);
  r = sceneFlow(r.state, { type: 'pickPattern', index: 6 });
  assert.deepEqual(r.commit, { scene: 5, pattern: 6 });
  assert.equal(r.state.phase, 'off');
});

test('scene select: SCENE again confirms the preview; a different scene starts at pattern 1, the same scene keeps its pattern', () => {
  let r = sceneFlow(sceneFlow(SCENE_FLOW_OFF, { type: 'enter', cur: { scene: 1, pattern: 3 } }).state, { type: 'pickScene', slot: 2 });
  assert.deepEqual(sceneFlow(r.state, { type: 'confirm' }).commit, { scene: 2, pattern: 0 });
  r = sceneFlow(sceneFlow(SCENE_FLOW_OFF, { type: 'enter', cur: { scene: 1, pattern: 3 } }).state, { type: 'pickScene', slot: 1 });
  assert.deepEqual(sceneFlow(r.state, { type: 'confirm' }).commit, { scene: 1, pattern: 3 });
  const noPick = sceneFlow(sceneFlow(SCENE_FLOW_OFF, { type: 'enter', cur: { scene: 1, pattern: 3 } }).state, { type: 'confirm' });
  assert.deepEqual([noPick.commit, noPick.restore, noPick.state.phase], [null, null, 'off']);
});

test('scene select: leaving any other way restores the old scene and commits nothing', () => {
  let r = sceneFlow(SCENE_FLOW_OFF, { type: 'enter', cur: { scene: 1, pattern: 3 } });
  r = sceneFlow(r.state, { type: 'pickScene', slot: 7 });
  const out = sceneFlow(r.state, { type: 'cancel' });
  assert.equal(out.commit, null);
  assert.deepEqual(out.restore, { scene: 1, pattern: 3 });
  assert.equal(out.state.phase, 'off');
  assert.equal(sceneFlow(SCENE_FLOW_OFF, { type: 'pickScene', slot: 2 }).state.phase, 'off', 'ignored when not in scene mode');
  assert.equal(sceneFlow(SCENE_FLOW_OFF, { type: 'pickPattern', index: 2 }).commit, null);
  assert.equal(sceneFlow(sceneFlow(SCENE_FLOW_OFF, { type: 'enter', cur: { scene: 0, pattern: 0 } }).state, { type: 'pickPattern', index: 1 }).commit, null, 'a pattern key needs a previewed scene');
});

// ── mute / solo emulation ──
test('mute: a pad hit toggles that track only', () => {
  let r = mutePadHit({ muted: Array(16).fill(false) }, 3);
  assert.equal(r.muted[3], true);
  assert.equal(r.muted.filter(Boolean).length, 1);
  r = mutePadHit(r, 3);
  assert.equal(r.muted[3], false);
});

test('mute: SHIFT + pad mutes every other track, repeating it restores the earlier state', () => {
  const start = Array(16).fill(false); start[5] = true; // track 6 was already muted
  const a = mutePadHit({ muted: start }, 2, true);
  assert.equal(a.muted.filter(Boolean).length, 15);
  assert.equal(a.muted[2], false);
  assert.equal(a.solo.track, 2);
  const b = mutePadHit(a, 2, true);
  assert.deepEqual(b.muted, start);
  assert.equal(b.solo, null);
  // another pad while soloed re-solos from the ORIGINAL state; a plain hit ends the solo bookkeeping
  const c = mutePadHit(a, 9, true);
  assert.equal(c.muted[9], false);
  assert.deepEqual(mutePadHit(c, 9, true).muted, start);
  assert.equal(mutePadHit(a, 4).solo, null);
});

// ── transport ──
test('transport: PLAY pauses, PLAY resumes', () => {
  let r = transport(TRANSPORT_STOPPED, 'play');
  assert.deepEqual([r.effect, r.state.phase], ['start', 'playing']);
  r = transport(r.state, 'play');
  assert.deepEqual([r.effect, r.state.phase], ['pause', 'paused']);
  r = transport(r.state, 'play');
  assert.deepEqual([r.effect, r.state.phase], ['resume', 'playing']);
});

test('transport: first STOP lets tails ring, the second silences everything', () => {
  let r = transport({ phase: 'playing', tails: false }, 'stop');
  assert.deepEqual([r.effect, r.state.phase, r.state.tails], ['stopSoft', 'stopped', true]);
  r = transport(r.state, 'stop');
  assert.deepEqual([r.effect, r.state.tails], ['stopHard', false]);
  assert.equal(transport({ phase: 'paused', tails: false }, 'stop').effect, 'stopSoft', 'STOP while paused also stops (soft)');
  assert.equal(transport(transport({ phase: 'playing', tails: false }, 'stop').state, 'play').effect, 'start', 'PLAY after STOP starts again');
});

// ── queued pattern, readouts ──
test('NEXT text only while a different pattern is queued during playback', () => {
  assert.equal(nextText(true, 0, 5), 'NEXT 06');
  assert.equal(nextText(true, 5, 5), '');
  assert.equal(nextText(false, 0, 5), '');
  assert.equal(nextText(true, 0, null), '');
});

test('HOME encoder readouts: VOLUME PAN PITCH TIME STRETCH LOOP TRIGGER MODE', () => {
  assert.deepEqual(PARAM_LABELS, ['VOLUME', 'PAN', 'PITCH', 'TIME STRETCH', 'LOOP', 'TRIGGER MODE']);
  const pad = { sample: { relPath: 'a.wav' }, volume: 90, pan: -10, pitchCent: 250, stretchMode: 'MT', bLoop: true, triggerMode: 'Gate' };
  assert.deepEqual([0, 1, 2, 3, 4, 5].map((i) => paramReadout(pad, i)[1]), ['90', 'L 10', '+2.50', 'M.TMP', 'ON', 'Gate']);
  assert.equal(paramReadout(null, 2)[1], '--');
  assert.deepEqual(tileAttrs(pad), { attr: 'SMPL', loop: true, stretch: 'M.TMP', trigger: 'GATE' });
  assert.deepEqual(tileAttrs({ instrument: 'Thru', stretchMode: 'Off' }), { attr: 'THRU', loop: false, stretch: 'OFF', trigger: 'ONE SHOT' });
});

test('project list is newest first', () => {
  const out = newestFirst([{ name: 'b', mtime: 1 }, { name: 'a', mtime: 3 }, { name: 'c', mtime: 3 }, { name: 'd', mtime: 2 }]);
  assert.deepEqual(out.map((i) => i.name), ['a', 'c', 'd', 'b']);
});

// ── load screen filters / sort ──
import {
  sceneEntries, filterEntries, sortEntries, groupScenes, visibleRows, songTitle, songNo, nextSortState, toggleFilter, sanitizeLoadPrefs, cycleIndex, countLine, entryMatches,
} from '../sp16-preview-ui.js';

const sc = (slot, extra = {}) => ({
  slot, name: `S${slot}`, bpm: 120, score: 50, filledPads: 4, resolved: 4, patterns: 1, longestSteps: 16, arrRows: 0, roles: {}, tags: [], dupOf: null, ...extra,
});
const LIB = [{ rootId: 'a', path: 'x.prj', name: 'x.prj', mtime: 10 }, { rootId: 'a', path: 'y.tpkg', name: 'y.tpkg', mtime: 20 }, { rootId: 'a', path: 'z.scn', name: 'z.scn', mtime: 5 }];
const INDEX = { roots: [{ id: 'a', items: {
  'x.prj': { scenes: [sc(0, { score: 90, roles: { kick: 1, bass: 1 }, tags: ['COMPLETE'], arrRows: 3 }), sc(1, { filledPads: 0, patterns: 0, longestSteps: 0 }), sc(2, { score: 40, roles: { kick: 2, hat: 1 }, bpm: 90 })] },
  'y.tpkg': { scenes: [sc(0, { score: 85, roles: { vox: 1 }, tags: ['VOX'], dupOf: 'x.prj#0', resolved: 3 })] },
} }] };

test('load entries: one row per non-empty scene, unindexed file stays one plain row', () => {
  const e = sceneEntries(LIB, INDEX);
  assert.deepEqual(e.map((x) => [x.name, x.slot]), [['x.prj', 0], ['x.prj', 2], ['y.tpkg', 0], ['z.scn', null]]);
  assert.equal(e[3].indexed, false);
  assert.equal(sceneEntries(LIB, null).length, 3, '404 index: plain list');
});

test('load filters: chips AND, COMPLETE needs score 80 and all pads resolved, DUPES hidden by default', () => {
  const e = sceneEntries(LIB, INDEX);
  const names = (list) => list.map((x) => `${x.name}#${x.slot}`);
  assert.deepEqual(names(filterEntries(e, {})), ['x.prj#0', 'x.prj#2', 'z.scn#null'], 'dupOf hidden');
  assert.deepEqual(names(filterEntries(e, { dupes: true })).includes('y.tpkg#0'), true);
  assert.deepEqual(names(filterEntries(e, { filters: ['COMPLETE'] })), ['x.prj#0']);
  assert.equal(entryMatches(e[2], 'COMPLETE'), false, 'unresolved pad');
  assert.deepEqual(names(filterEntries(e, { filters: ['ARR', 'FULL'] })), ['x.prj#0']);
  assert.deepEqual(names(filterEntries(e, { filters: ['DRUMS'] })), ['x.prj#2']);
  assert.deepEqual(names(filterEntries(e, { filters: ['VOX'], dupes: true })), ['y.tpkg#0']);
  assert.deepEqual(names(filterEntries(e, { filters: ['ARR', 'DRUMS'] })), [], 'AND');
  assert.equal(filterEntries(e, { filters: ['ALL'] }).length, 3);
});

test('load sort: score desc by default, tapping the active key flips, new keys use their own direction', () => {
  const e = filterEntries(sceneEntries(LIB, INDEX), {});
  assert.deepEqual(sortEntries(e, 'SCORE', 'desc').map((x) => x.score), [90, 40, 0]);
  assert.deepEqual(sortEntries(e, 'DATE', 'desc').map((x) => x.mtime), [10, 10, 5]);
  assert.deepEqual(sortEntries(e, 'BPM', 'asc').map((x) => x.bpm), [0, 90, 120]);
  assert.deepEqual(sortEntries(e, 'NAME', 'asc').map((x) => x.name), ['x.prj', 'x.prj', 'z.scn']);
  let p = { sort: 'SCORE', dir: 'desc' };
  p = nextSortState(p, 'SCORE'); assert.equal(p.dir, 'asc');
  p = nextSortState(p, 'NAME'); assert.deepEqual([p.sort, p.dir], ['NAME', 'asc']);
  p = nextSortState(p, 'DATE'); assert.equal(p.dir, 'desc');
});

test('load prefs: chip toggling, sanitising, cycling and count line', () => {
  assert.deepEqual(toggleFilter(['ARR'], 'VOX'), ['ARR', 'VOX']);
  assert.deepEqual(toggleFilter(['ARR', 'VOX'], 'ARR'), ['VOX']);
  assert.deepEqual(toggleFilter(['ARR'], 'ALL'), []);
  assert.deepEqual(sanitizeLoadPrefs({ filters: ['ARR', 'bogus', 'ALL'], sort: 'x', dupes: 1 }), { filters: ['ARR'], sort: 'SCORE', dir: 'desc', dupes: false });
  assert.deepEqual(sanitizeLoadPrefs(null), { filters: [], sort: 'SCORE', dir: 'desc', dupes: false });
  assert.equal(cycleIndex(2, 1, 3), 0);
  assert.equal(cycleIndex(0, -1, 3), 2);
  assert.equal(cycleIndex(0, 1, 0), 0);
  assert.equal(countLine(84, 1094), '84 SCENES / 1094 SONGS');
});

// ── FAV folders ──
import {
  pickFavFolder, favRefFor, findFavItem, findStar, folderBlocksAdd, starFlash, starPeekEntry, folderPeekEntry, favFlash, favErrorText, autoFolderName, nextFavFolderId, slotLabel, slotMoveTarget,
  buildProgressNext, buildProgressText, BUILD_PROGRESS_START, buildReportLines, folderExportName, favCountText,
} from '../sp16-preview-ui.js';

const favDoc = () => ({
  rev: 3,
  folders: [
    { id: 'a', name: 'MASTER', items: [{ id: 'i1', rootId: 'r', path: 'P/x.tpkg', slot: 2, songName: 'Night Drive', bpm: 123.6 }] },
    { id: 'b', name: 'FOLDER 2', items: [] },
  ],
});

test('FAV: pickFavFolder falls back to the first folder; cycling wraps both ways', () => {
  const d = favDoc();
  assert.equal(pickFavFolder(d, 'b').id, 'b');
  assert.equal(pickFavFolder(d, 'gone').id, 'a');
  assert.equal(pickFavFolder({ folders: [] }, 'a'), null);
  assert.equal(nextFavFolderId(d, 'a', 1), 'b');
  assert.equal(nextFavFolderId(d, 'b', 1), 'a');
  assert.equal(nextFavFolderId(d, 'a', -1), 'b');
  assert.equal(nextFavFolderId(d, 'gone', 1), 'b');
  assert.equal(nextFavFolderId({ folders: [] }, 'a', 1), null);
});

test('FAV: favRefFor needs a library file; in-memory previews and built folders give null', () => {
  const fileRef = { rootId: 'r', path: 'P/x.tpkg', name: 'x.tpkg' };
  assert.deepEqual(favRefFor({ fileRef, slot: 2, pattern: 1, songName: 'Night Drive', bpm: 120 }), { rootId: 'r', path: 'P/x.tpkg', slot: 2, songName: 'Night Drive', bpm: 120, pattern: 1 });
  assert.equal(favRefFor({ fileRef, slot: 2, songName: 's', bpm: undefined }).bpm, null);
  assert.equal('pattern' in favRefFor({ fileRef, slot: 2, pattern: undefined }), false);
  assert.equal(favRefFor({ fileRef: { rootId: 'r', path: null, preview: true }, slot: 0 }), null);
  assert.equal(favRefFor({ fileRef: { ...fileRef, preview: true }, slot: 0 }), null);
  assert.equal(favRefFor({ fileRef: null, slot: 0 }), null);
  assert.equal(favRefFor({ fileRef, slot: 16 }), null);
});

test('FAV: findFavItem matches the same file and scene slot only', () => {
  const f = favDoc().folders[0];
  assert.equal(findFavItem(f, { rootId: 'r', path: 'P/x.tpkg', slot: 2 }).id, 'i1');
  assert.equal(findFavItem(f, { rootId: 'r', path: 'P/x.tpkg', slot: 3 }), null);
  assert.equal(findFavItem(f, { rootId: 'q', path: 'P/x.tpkg', slot: 2 }), null);
  assert.equal(findFavItem(f, null), null);
  assert.equal(findFavItem(null, { rootId: 'r', path: 'P/x.tpkg', slot: 2 }), null);
});

test('FAV: flash and error texts', () => {
  const f = { name: 'master', items: new Array(5).fill({}) };
  assert.equal(favFlash('add', f), 'FAV MASTER 05/16');
  assert.equal(favFlash('remove', { ...f, items: new Array(4).fill({}) }), 'UNFAV MASTER 04/16');
  assert.equal(favFlash('full', f), 'MASTER FULL');
  assert.equal(favFlash('folder', f), 'FOLDER MASTER 05/16');
  assert.equal(favCountText(f), '05/16');
  assert.equal(favErrorText({ status: 409, code: 'FULL' }, f), 'MASTER FULL');
  assert.equal(favErrorText({ status: 409, code: 'FOLDERS_FULL' }, f), 'FOLDERS FULL');
  assert.equal(favErrorText({ status: 401 }, f), 'FAV LOCKED');
  assert.equal(favErrorText({ status: 404 }, f), 'FAV OFF');
  assert.equal(favErrorText({ status: 0 }, f), 'FAV OFFLINE');
  assert.equal(favErrorText({ status: 500 }, f), 'FAV ERROR');
  assert.equal(favErrorText({ status: 400, code: 'BAD_REQUEST', error: 'name is empty' }, f), 'NAME IS EMPTY');
});

test('FAV: next folder name is the lowest free FOLDER n from 2', () => {
  assert.equal(autoFolderName({ folders: [{ name: 'MASTER' }] }), 'FOLDER 2');
  assert.equal(autoFolderName({ folders: [{ name: 'MASTER' }, { name: 'FOLDER 2' }] }), 'FOLDER 3');
  assert.equal(autoFolderName({ folders: [{ name: 'folder 2' }, { name: 'FOLDER 4' }] }), 'FOLDER 3');
  assert.equal(autoFolderName(null), 'FOLDER 2');
});

test('FAV: slot labels, moves', () => {
  assert.equal(slotLabel(favDoc().folders[0].items[0], 4), '05 Night Drive 124');
  assert.equal(slotLabel(null, 5), '06 --');
  assert.equal(slotLabel({ songName: '', path: 'P/some.tpkg', bpm: null }, 0), '01 some --');
  assert.equal(slotLabel({ songName: '', path: 'P/some.tpkg', slot: 3, bpm: 120 }, 0), '01 some SONG 04 120', 'no own name');
  assert.equal(slotLabel({ songName: 'some', path: 'P/some.tpkg', slot: 3, bpm: 120 }, 0), '01 some SONG 04 120', 'name is just the file');
  assert.equal(slotLabel({ songName: 'Night', path: 'P/some.tpkg', slot: 3, bpm: 120 }, 0), '01 Night 120', 'own name kept');
  assert.ok(slotLabel({ songName: 'A'.repeat(40), bpm: 100 }, 0, 16).length <= 3 + 16 + 4);
  assert.equal(slotMoveTarget(1, -1, 3), 0);
  assert.equal(slotMoveTarget(1, 1, 3), 2);
  assert.equal(slotMoveTarget(0, -1, 3), null);
  assert.equal(slotMoveTarget(2, 1, 3), null);
  assert.equal(slotMoveTarget(null, 1, 3), null);
  assert.equal(slotMoveTarget(5, 1, 3), null);
});

test('FAV: build progress and report lines', () => {
  let st = BUILD_PROGRESS_START;
  st = buildProgressNext(st, { phase: 'item', itemIndex: 2, total: 7 });
  st = buildProgressNext(st, { phase: 'sample', samples: 41, total: 7 });
  assert.equal(buildProgressText(st), 'BUILD 3/7 SAMPLES 41');
  assert.equal(buildProgressText(buildProgressNext(st, { phase: 'missing', total: 7 })), 'BUILD 3/7 SAMPLES 41');
  const lines = buildReportLines({
    missing: [{ songName: 'Lost one', reason: 'source not found' }],
    ramMB: 245.4,
    warnings: ['Sample RAM 245.4 MB is over', 'slot 1: bpm differs: scene inherits the project tempo (118 BPM in the source), the master project plays at 124 BPM', '2 sample(s) not found, original refs kept: a, b'],
  });
  assert.deepEqual(lines, ['MISSING LOST ONE: SOURCE NOT FOUND', 'RAM 245 MB OVER 200 MB', 'BPM SONG 2 118 TO 124', '2 SAMPLES NOT FOUND']);
  assert.deepEqual(buildReportLines({ ramMB: 100, warnings: [], missing: [] }), []);
  assert.deepEqual(buildReportLines(null), []);
});

test('FAV: export file name', () => {
  assert.equal(folderExportName('MASTER'), 'MASTER.tpkg');
  assert.equal(folderExportName('a/b:c'), 'a_b_c.tpkg');
  assert.equal(folderExportName('  '), 'MASTER.tpkg');
});

import { saveErrorText } from '../sp16-preview-ui.js';
test('SAVE TO SP16: error texts', () => {
  assert.equal(saveErrorText({ status: 404 }), 'SAVE OFF');
  assert.equal(saveErrorText({ status: 409, error: 'busy' }), 'BUSY');
  assert.equal(saveErrorText({ status: 500, error: 'disk full' }), 'DISK FULL');
  assert.equal(saveErrorText({ status: 500 }), 'SAVE FAILED');
  assert.equal(saveErrorText({ status: 0 }), 'FAV OFFLINE');
});

test('previewOrder moves one item, clamps past the end, never mutates', () => {
  const a = ['a', 'b', 'c', 'd'];
  assert.deepEqual(previewOrder(a, 0, 2), ['b', 'c', 'a', 'd']);
  assert.deepEqual(previewOrder(a, 3, 0), ['d', 'a', 'b', 'c']);
  assert.deepEqual(previewOrder(a, 1, 15), ['a', 'c', 'd', 'b'], 'an empty slot after the last item means the end');
  assert.deepEqual(previewOrder(a, 2, 2), a);
  assert.deepEqual(previewOrder(a, 9, 0), a);
  assert.deepEqual(previewOrder(a, -1, 0), a);
  assert.deepEqual(previewOrder(a, 1, -5), ['b', 'a', 'c', 'd']);
  assert.deepEqual(a, ['a', 'b', 'c', 'd']);
  assert.deepEqual(previewOrder(null, 0, 1), []);
});

test('slotIndexFromPoint: inside a box, in a gap (nearest), outside the list', () => {
  const rects = [];
  for (let col = 0; col < 2; col += 1) for (let row = 0; row < 8; row += 1) rects.push({ left: col * 106, top: row * 12, right: col * 106 + 100, bottom: row * 12 + 10 });
  assert.equal(slotIndexFromPoint(5, 5, rects), 0);
  assert.equal(slotIndexFromPoint(5, 5 + 12 * 2, rects), 2);
  assert.equal(slotIndexFromPoint(110, 5, rects), 8, 'second column starts at slot 9');
  assert.equal(slotIndexFromPoint(103, 5, rects), 0, 'column gap snaps to the nearer slot');
  assert.equal(slotIndexFromPoint(50, 11, rects), 0, 'row gap snaps to the nearer slot (tie keeps the first)');
  assert.equal(slotIndexFromPoint(-1, 5, rects), -1);
  assert.equal(slotIndexFromPoint(50, 200, rects), -1);
  assert.equal(slotIndexFromPoint(5, 5, []), -1);
  assert.equal(slotIndexFromPoint(NaN, 5, rects), -1);
});

test('shortDate: MM/DD/YY local, blank when unknown', async () => {
  const { shortDate } = await import('../sp16-preview-ui.js');
  assert.equal(shortDate(new Date(2026, 11, 5, 13).getTime()), '12/05/26');
  assert.equal(shortDate(0), '');
  assert.equal(shortDate(undefined), '');
});

// ── SCENE (file) > SONG (slot) grouping ──
test('groupScenes: one row per file, songs by slot, best score / bpm, union tags', () => {
  const e = sceneEntries(LIB, INDEX);
  const g = groupScenes(sortEntries(filterEntries(e, {}), 'SCORE', 'desc'));
  assert.deepEqual(g.map((x) => [x.name, x.songs.map((s) => s.slot)]), [['x.prj', [0, 2]], ['z.scn', []]]);
  assert.equal(g[0].key, 'a:x.prj');
  assert.equal(g[0].bestScore, 90);
  assert.equal(g[0].bpm, 120, 'bpm of the best song');
  assert.equal(g[0].mtime, 10);
  assert.deepEqual(g[0].tags, ['COMPLETE']);
  assert.equal(g[1].indexed, false, 'unindexed file: scene row, no songs');
  assert.ok(groupScenes(e).length < e.length, 'fewer scenes than songs');
});

test('groupScenes: order follows the sort, filters keep only the matching songs', () => {
  const e = filterEntries(sceneEntries(LIB, INDEX), { dupes: true });
  assert.deepEqual(groupScenes(e, { sort: 'SCORE', dir: 'desc' }).map((x) => x.name), ['x.prj', 'y.tpkg', 'z.scn']);
  assert.deepEqual(groupScenes(e, { sort: 'DATE', dir: 'desc' }).map((x) => x.name), ['y.tpkg', 'x.prj', 'z.scn']);
  assert.deepEqual(groupScenes(e, { sort: 'BPM', dir: 'asc' }).map((x) => x.name), ['z.scn', 'x.prj', 'y.tpkg']);
  assert.deepEqual(groupScenes(e, { sort: 'NAME', dir: 'desc' }).map((x) => x.name), ['z.scn', 'y.tpkg', 'x.prj']);
  const drums = groupScenes(filterEntries(sceneEntries(LIB, INDEX), { filters: ['DRUMS'] }));
  assert.deepEqual(drums.map((x) => [x.name, x.songs.map((s) => s.slot)]), [['x.prj', [2]]]);
  assert.equal(drums[0].bestScore, 40);
  assert.deepEqual(groupScenes([]), []);
});

test('visibleRows: scenes, plus the songs of the one expanded scene', () => {
  const g = groupScenes(sceneEntries(LIB, INDEX));
  assert.deepEqual(visibleRows(g, null).map((r) => r.kind), ['scene', 'scene', 'scene']);
  const v = visibleRows(g, 'a:x.prj');
  assert.deepEqual(v.map((r) => r.kind), ['scene', 'song', 'song', 'scene', 'scene']);
  assert.deepEqual(v.filter((r) => r.kind === 'song').map((r) => r.entry.slot), [0, 2]);
  assert.equal(visibleRows(g, 'a:z.scn').length, 3, 'no songs to show');
});

test('song names: own name, else "<file> SONG NN"', () => {
  assert.equal(songNo(3), 'SONG 04');
  assert.equal(songTitle('demo sesh 0101.prj', 3), 'demo sesh 0101 SONG 04');
  assert.equal(songTitle('x.prj', 0, 'Night Drive'), 'Night Drive');
  assert.equal(songTitle('x.prj', null), 'x');
});

test('FAVORITES: findStar matches file + slot, folderBlocksAdd only when full and not already in, flash, peek entry, error text', () => {
  const ref = { rootId: 'r', path: 'A/a.tpkg', slot: 2 };
  const d = { stars: [{ id: 's1', ...ref }] };
  assert.equal(findStar(d, ref).id, 's1');
  assert.equal(findStar(d, { ...ref, slot: 3 }), null);
  assert.equal(findStar({}, ref), null);
  assert.equal(findStar(d, null), null);
  const full = { items: Array.from({ length: 16 }, (_, n) => ({ rootId: 'r', path: `p${n}.tpkg`, slot: 0 })) };
  assert.equal(folderBlocksAdd(full, ref), true);
  assert.equal(folderBlocksAdd(full, { rootId: 'r', path: 'p3.tpkg', slot: 0 }), false);
  assert.equal(folderBlocksAdd({ items: [] }, ref), false);
  assert.equal(folderBlocksAdd(null, ref), false);
  assert.equal(starFlash('add', { stars: [1, 2, 3] }), 'STARRED 3');
  assert.equal(starFlash('remove', { stars: [1] }), 'UNSTARRED 1');
  const pe = starPeekEntry({ id: 's1', rootId: 'r', path: 'A/a.tpkg', slot: 2 });
  assert.deepEqual(pe, { key: 'star:s1', item: { rootId: 'r', path: 'A/a.tpkg', name: 'a.tpkg', kind: 'tpkg', size: 0 }, slot: 2 });
  const fe = folderPeekEntry({ id: 'i9', rootId: 'r', path: 'A/a.tpkg', slot: 5, songName: 'X' });
  assert.deepEqual(fe, { key: 'slot:i9', item: { rootId: 'r', path: 'A/a.tpkg', name: 'a.tpkg', kind: 'tpkg', size: 0 }, slot: 5 }, 'plays the slot song, not song 1');
  assert.equal(favErrorText({ status: 409, code: 'STARS_FULL' }), 'FAVORITES FULL');
});
