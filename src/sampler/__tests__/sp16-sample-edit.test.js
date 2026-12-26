// SP-16 sample edit ops (EMBER BROWSE and SAMPLING/EDIT): assign a sample, set START / LOOP START / LENGTH, add / move / delete slices, auto-slice.
// Op clean / push, the view layer CLASSIC, EMBER and the player share, the tree layer SAVE writes, the slice math, the browse rows and the docks.
// Synthetic projects and fake names only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readSp16File } from '../sp16-project-reader.js';
import { buildProject, nodeDeflate, nodeInflate } from './fixtures/ember-project-builder.js';
import { pushPatternOp, scenesWithPatternOps, editProjectPayload, cleanPatternOps } from '../sp16-pattern-edit.js';
import { cleanSampleOp, isAssignableRef, tracksWithSampleOps } from '../sp16-sample-edit.js';
import {
  padRegion, padRegionInfo, clampRegion, sliceBounds, sliceAt, addPoint, movePoint, deleteSlice, equalGrid, transientGrid, peaksFor, zoomWindow, knobStep, bufIndex, framesText,
} from '../sp16-slice-edit.js';
import {
  cardItems, projectItems, browseRows, browseTitle, parentPath, msText,
} from '../sp16-ember-browse.js';
import { browseDock, samplingDock } from '../sp16-ember-sample-dock.js';
import { pcmFrameCount } from '../sp16-sample-audition.js';
import { TRACK_MENU_TILES, PAGE_TITLES } from '../sp16-ember-pages.js';
import { parse, getNode } from '../ember/prj/valuetree.mjs';
import { unwrapContainer } from '../ember/prj/container.mjs';

const io = { inflate: nodeInflate, deflate: nodeDeflate };
const T0 = 'ProjectData/SceneData0/TrackData0';
const treeOf = async (bytes) => parse((await unwrapContainer(bytes, { inflate: nodeInflate })).payload);
const leaf = (root, p, name) => getNode(root, p).props.find((x) => x.name === name)?.var;
const project = () => buildProject({
  scenes: [{
    slot: 0,
    name: 'Fake A',
    pads: [
      { url: '$Int0/%Smp/fake/kick-a.wav', frames: 44100, grids: [], nGrids: 16 },
      { url: '$Ext0/%Smp/fake-b.wav', frames: 22050 },
    ],
  }],
});
const smp = (o = {}) => ({ op: 'smp', scene: 0, track: 0, ref: '$Int0/%Smp/fake/snare-b.wav', frames: 30000, ...o });
const rgn = (o = {}) => ({ op: 'rgn', scene: 0, track: 0, start: 100, loopStart: 200, length: 1000, ...o });
const slc = (grids, o = {}) => ({ op: 'slc', scene: 0, track: 0, grids, ...o });

// ── ops ──
test('op: refs, frames, regions and grids are validated', () => {
  assert.equal(isAssignableRef('$Int0/%Smp/XD5/BD 01.wav'), true);
  assert.equal(isAssignableRef('$Int0/%Tmp/take-1.wav'), true);
  assert.equal(isAssignableRef('/etc/passwd'), false);
  assert.equal(isAssignableRef('$Int0/%Smp/../x.wav'), false);
  assert.equal(isAssignableRef('$Int0/%Smp/café.wav'), false); // printable ASCII only (editors keep to ASCII, FORMAT.md)
  assert.deepEqual(cleanSampleOp(smp()), smp());
  assert.throws(() => cleanSampleOp(smp({ frames: 0 })), /frames/);
  assert.throws(() => cleanSampleOp(smp({ ref: 'x.wav' })), /ref/);
  assert.throws(() => cleanSampleOp(rgn({ loopStart: 50 })), /loop start/);
  assert.throws(() => cleanSampleOp(rgn({ loopStart: 1100 })), /loop start/);
  assert.throws(() => cleanSampleOp(rgn({ length: 0 })), /frames/);
  assert.throws(() => cleanSampleOp(slc([0])), /grids/);
  assert.throws(() => cleanSampleOp(slc([0, 10, 10])), /rise/);
  assert.throws(() => cleanSampleOp(slc(Array.from({ length: 66 }, (_, i) => i))), /grids/);
  assert.deepEqual(cleanSampleOp(slc([])).grids, []);
  assert.deepEqual(cleanPatternOps([smp(), rgn(), slc([0, 5, 9])]).map((o) => o.op), ['smp', 'rgn', 'slc']); // joins the shared edit list
  assert.throws(() => cleanSampleOp({ ...smp(), track: 16 }), /track/);
});

test('push: one op of a kind per track (last wins); a new sample drops that track\'s region and slice edits only', () => {
  let ops = [];
  ops = pushPatternOp(ops, rgn());
  ops = pushPatternOp(ops, slc([0, 10, 20]));
  ops = pushPatternOp(ops, rgn({ track: 1 }));
  ops = pushPatternOp(ops, rgn({ start: 0, loopStart: 0 }));
  assert.deepEqual(ops.map((o) => `${o.track}:${o.op}`), ['0:slc', '1:rgn', '0:rgn']);
  ops = pushPatternOp(ops, smp());
  assert.deepEqual(ops.map((o) => `${o.track}:${o.op}`), ['1:rgn', '0:smp']);
  ops = pushPatternOp(ops, rgn());
  assert.deepEqual(ops.map((o) => `${o.track}:${o.op}`), ['1:rgn', '0:smp', '0:rgn']); // region after the sample stays (applied in order)
});

// ── view ──
test('reader: SliceData grids come through as frames ([] = uniform grid, undefined = no leaf)', async () => {
  const r = await readSp16File(await project(), 'T.prj');
  assert.deepEqual(r.scenes[0].tracks[0].grids, []);
  assert.equal(r.scenes[0].tracks[0].nGrids, 16);
  assert.equal(r.scenes[0].tracks[1].grids, undefined);
});

test('view: assign, region and slices land on the pad CLASSIC, EMBER and the player read; the file model is never mutated', async () => {
  const r = await readSp16File(await project(), 'T.prj');
  const ops = [smp(), rgn(), slc([100, 400, 700, 1100])].map(cleanSampleOp);
  const scenes = scenesWithPatternOps(r.scenes, r.scenes, ops);
  const pad = scenes[0].tracks[0];
  assert.equal(pad.sample.raw, smp().ref);
  assert.equal(pad.sample.namespace, '$Int0/%Smp');
  assert.equal(pad.sample.relPath, 'fake/snare-b.wav');
  assert.deepEqual([pad.startSample, pad.loopStartSample, pad.lengthSample], [100, 200, 1000]);
  assert.deepEqual(pad.grids, [100, 400, 700, 1100]);
  assert.equal(pad.nGrids, 3);
  assert.equal(scenes[0].tracks[1], r.scenes[0].tracks[1]);
  assert.equal(r.scenes[0].tracks[0].sample.relPath, 'fake/kick-a.wav');
  const assignedOnly = tracksWithSampleOps(r.scenes[0].tracks, [cleanSampleOp(smp())], 0)[0];
  assert.deepEqual([assignedOnly.startSample, assignedOnly.loopStartSample, assignedOnly.lengthSample, assignedOnly.grids.length], [0, 0, 30000, 0]);
  const noGridLeaf = tracksWithSampleOps(r.scenes[0].tracks, [cleanSampleOp(smp({ track: 1 }))], 0)[1];
  assert.equal(noGridLeaf.grids, undefined); // a pad without a grids leaf does not grow one
});

// ── tree ──
test('tree: SAVE writes the sample ref, region and grid with their stored types; unchanged values keep the original bytes', async () => {
  const src = await project();
  const noop = await editProjectPayload(src, [rgn({ start: 0, loopStart: 0, length: 44100 })], io);
  assert.equal(noop.changed, false);
  assert.deepEqual(Buffer.from(noop.bytes), Buffer.from(src));
  const out = await editProjectPayload(src, [smp(), rgn(), slc([100, 400, 700, 1100])], io);
  assert.equal(out.changed, true);
  assert.ok(out.refs.includes(smp().ref)); // SAVE packs / checks the new sample like any other ref
  const root = await treeOf(out.bytes);
  const pb = `${T0}/PlaybackData`;
  assert.deepEqual([leaf(root, pb, 'audioSourceUrl').value, leaf(root, pb, 'startSample').value, leaf(root, pb, 'loopStartSample').value, leaf(root, pb, 'lengthSample').value], [smp().ref, 100, 200, 1000]);
  const g = leaf(root, `${T0}/SliceData`, 'grids');
  assert.equal(g.type, 'array');
  assert.deepEqual(g.value.map((v) => [v.type, v.value]), [['int', 100], ['int', 400], ['int', 700], ['int', 1100]]);
  assert.equal(leaf(root, `${T0}/SliceData`, 'nGrids').value, 3);
  const back = await readSp16File(out.bytes, 'T.prj'); // and the saved file reads back as edited
  assert.deepEqual(back.scenes[0].tracks[0].grids, [100, 400, 700, 1100]);
  assert.equal(back.scenes[0].tracks[0].sample.raw, smp().ref);
});

test('tree: assign clears the grid; a track without a grids leaf refuses a slice op (never added)', async () => {
  const src = await project();
  const sliced = await editProjectPayload(src, [slc([0, 22050, 44100])], io);
  const cleared = await editProjectPayload(sliced.bytes, [smp()], io);
  const root = await treeOf(cleared.bytes);
  assert.deepEqual(leaf(root, `${T0}/SliceData`, 'grids').value, []);
  await assert.rejects(editProjectPayload(src, [slc([0, 10, 20], { track: 1 })], io), (e) => e.code === 'TRACK_REFUSED' && e.opIndex === 0);
  await assert.rejects(editProjectPayload(src, [smp({ scene: 5 })], io), (e) => e.code === 'SCENE_MISSING');
});

// ── slice math ──
test('region: LENGTH 0 runs to the end, edits are clamped inside the file and LOOP START inside the region', () => {
  assert.deepEqual(padRegion({ startSample: 100, lengthSample: 0, loopStartSample: 0 }, 1000), { start: 100, length: 900, end: 1000, loopStart: 100 });
  assert.deepEqual(padRegion({ startSample: 0, lengthSample: 5000, loopStartSample: 300 }, 1000), { start: 0, length: 1000, end: 1000, loopStart: 300 });
  assert.deepEqual(clampRegion({ start: -5, loopStart: 2000, length: 9999 }, 1000), { start: 0, length: 1000, loopStart: 999 });
  assert.deepEqual(clampRegion({ start: 999, loopStart: 0, length: 0 }, 1000), { start: 999, length: 1, loopStart: 999 });
});

test('slices: uniform stock grid, explicit grid, add / move / delete, equal N', () => {
  assert.deepEqual(sliceBounds({ nGrids: 4, grids: [], startSample: 0, lengthSample: 1000 }, 1000), { points: [0, 250, 500, 750, 1000], explicit: false });
  assert.deepEqual(sliceBounds({ nGrids: 1 }, 1000).points, []);
  assert.deepEqual(sliceBounds({ grids: [0, 10, 990], nGrids: 2 }, 1000), { points: [0, 10, 990], explicit: true });
  assert.equal(sliceAt([0, 10, 20, 30], 15), 1);
  assert.equal(sliceAt([0, 10, 20, 30], 30), -1);
  assert.deepEqual(addPoint([], 400, { start: 0, end: 1000 }), [0, 400, 1000]); // no grid yet: the region is split
  assert.deepEqual(addPoint([0, 500, 1000], 250, { start: 0, end: 1000 }), [0, 250, 500, 1000]);
  const same = [0, 500, 1000];
  assert.equal(addPoint(same, 500, { start: 0, end: 1000 }), same); // a duplicate changes nothing
  assert.equal(addPoint(same, 1000, { start: 0, end: 1000 }), same);
  assert.equal(addPoint(equalGrid(0, 6400, 64), 50, { start: 0, end: 6400 }).length, 65); // full: unchanged
  assert.deepEqual(movePoint([0, 500, 1000], 1, 2000, 1000), [0, 999, 1000]); // kept clear of its neighbour
  assert.deepEqual(movePoint([0, 500, 1000], 0, -50, 1000), [0, 500, 1000]);
  assert.deepEqual(movePoint([0, 500, 1000], 2, 1500, 1200), [0, 500, 1200]);
  assert.deepEqual(deleteSlice([0, 250, 500, 1000], 2), [0, 250, 1000]);
  assert.deepEqual(deleteSlice([0, 250, 500, 1000], 0), [0, 500, 1000]);
  assert.deepEqual(deleteSlice([0, 500, 1000], 0), []); // two slices joined: no grid left
  assert.deepEqual(equalGrid(100, 1100, 4), [100, 350, 600, 850, 1100]);
  assert.equal(equalGrid(0, 1000, 999).length, 65); // capped at 64 slices
});

test('auto-slice by transients finds the hits of a synthetic drum loop', () => {
  const rate = 8000;
  const ch = new Float32Array(rate * 2); // 2 s, hits at 0.25 / 0.75 / 1.25 / 1.75 s
  const hits = [0.25, 0.75, 1.25, 1.75];
  for (const h of hits) { const s = Math.round(h * rate); for (let i = 0; i < 800; i += 1) ch[s + i] = Math.sin(i * 0.3) * Math.exp(-i / 200); }
  const pts = transientGrid([ch], { fileRate: 16000, bufRate: rate, start: 0, end: 32000, maxSlices: 16 }); // file frames at 16 kHz: x2
  assert.equal(pts[0], 0);
  assert.equal(pts[pts.length - 1], 32000);
  const onsets = pts.slice(1, -1);
  assert.equal(onsets.length, hits.length);
  onsets.forEach((f, i) => assert.ok(Math.abs(f - hits[i] * 16000) < 400, `onset ${i} at ${f}`));
  assert.equal(transientGrid([ch], { fileRate: 16000, bufRate: rate, start: 0, end: 32000, maxSlices: 3 }).length, 4); // the strongest 2
  assert.deepEqual(transientGrid([new Float32Array(rate)], { fileRate: rate, bufRate: rate, start: 0, end: rate }), []); // silence: nothing
});

test('wave helpers: peaks, zoom window, knob step, rate mapping, time text', () => {
  const ch = Float32Array.from({ length: 100 }, (_, i) => (i === 10 ? 1 : i === 60 ? -0.5 : 0));
  const pk = peaksFor(ch, 0, 100, 2);
  assert.deepEqual([pk.max[0], pk.min[1]], [1, -0.5]);
  assert.deepEqual(zoomWindow(1000, 0, 500), { v0: 0, v1: 1000 });
  assert.deepEqual(zoomWindow(1000, 1, 900), { v0: 500, v1: 1000 });
  assert.equal(knobStep(25600), 100);
  assert.equal(knobStep(25600, true), 6);
  assert.equal(knobStep(10), 1);
  assert.equal(bufIndex(44100, 44100, 48000), 48000);
  assert.equal(framesText(66150, 44100), '0:01.500');
});

test('pcmFrameCount reads WAV and AIFF headers', () => {
  const wav = new Uint8Array(44 + 400);
  const v = new DataView(wav.buffer);
  wav.set([82, 73, 70, 70], 0); v.setUint32(4, 36 + 400, true); wav.set([87, 65, 86, 69], 8);
  wav.set([102, 109, 116, 32], 12); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 2, true); v.setUint32(24, 44100, true); v.setUint32(28, 44100 * 4, true); v.setUint16(32, 4, true); v.setUint16(34, 16, true);
  wav.set([100, 97, 116, 97], 36); v.setUint32(40, 400, true);
  assert.equal(pcmFrameCount(wav), 100);
  const aif = new Uint8Array(12 + 26);
  const a = new DataView(aif.buffer);
  aif.set([70, 79, 82, 77], 0); a.setUint32(4, 30); aif.set([65, 73, 70, 70], 8);
  aif.set([67, 79, 77, 77], 12); a.setUint32(16, 18); a.setUint16(20, 2); a.setUint32(22, 777);
  assert.equal(pcmFrameCount(aif), 777);
  assert.equal(pcmFrameCount(new Uint8Array(10)), 0);
});

// ── browse ──
const INDEX = {
  dirs: ['Fake/PIONEER DJ SAMPLER/Samples/KitA', 'Fake/PIONEER DJ SAMPLER/Samples/KitA/Hats', 'Other/Stems', 'Fake/PIONEER DJ SAMPLER/Samples', 'Copy/PIONEER DJ SAMPLER/Samples/KitA'],
  items: [
    { id: 'a1', n: 'BD 01.wav', d: 0, ms: 300 }, { id: 'a2', n: 'SD 01.wav', d: 0, ms: 250 }, { id: 'h1', n: 'HH 01.wav', d: 1, ms: 90 },
    { id: 'x1', n: 'Mix.wav', d: 2, ms: 100000 }, { id: 't1', n: 'Top.aif', d: 3, ms: 1000 }, { id: 'm1', n: 'Song.mp3', d: 3 }, { id: 'dup', n: 'BD 01.wav', d: 4 },
  ],
};

test('browse: card samples map to the unit ref, project samples come first, folders then files, search, up', () => {
  const card = cardItems(INDEX);
  assert.deepEqual(card.map((c) => c.ref), ['$Int0/%Smp/KitA/BD 01.wav', '$Int0/%Smp/KitA/Hats/HH 01.wav', '$Int0/%Smp/KitA/SD 01.wav', '$Int0/%Smp/Top.aif']); // no mp3, no stems, one per path
  const proj = projectItems([{ slot: 0, tracks: [{ sample: { raw: '$Int0/%Tmp/fake-take.wav', relPath: 'fake-take.wav' } }, {}, { sample: { raw: '$Int0/%Tmp/fake-take.wav', relPath: 'fake-take.wav' } }] }]);
  assert.equal(proj.length, 1);
  const items = [...proj, ...card];
  const top = browseRows(items, { path: '' });
  assert.deepEqual(top.map((r) => `${r.kind}:${r.label}${r.count ? `:${r.count}` : ''}`), ['folder:PROJECT:1', 'folder:KitA:3', 'file:Top']);
  const kit = browseRows(items, { path: 'KitA' });
  assert.deepEqual(kit.map((r) => `${r.kind}:${r.label}`), ['up:UP', 'folder:Hats', 'file:BD 01', 'file:SD 01']);
  assert.deepEqual(browseRows(items, { query: 'hats hh' }).map((r) => r.item.ref), ['$Int0/%Smp/KitA/Hats/HH 01.wav']);
  assert.equal(parentPath('KitA/Hats'), 'KitA');
  assert.equal(parentPath('KitA'), '');
  assert.equal(browseTitle('KitA/Hats', ''), 'SAMPLES > KitA > Hats');
  assert.equal(browseTitle('A/B/C', '', true), 'B > C');
  assert.equal(browseTitle('', 'x'), 'SEARCH');
  assert.equal(msText(250), '0.25S');
  assert.equal(msText(0), '');
});

test('docks and tiles: BROWSE and SAMPLING/EDIT are live tiles with their own knobs', () => {
  assert.ok(TRACK_MENU_TILES.find((t) => t.id === 'browse').live);
  assert.ok(TRACK_MENU_TILES.find((t) => t.id === 'sampling-edit').live);
  assert.equal(PAGE_TITLES.sampling, 'SAMPLING/EDIT');
  let moved = 0;
  const b = browseDock({ rows: [1, 2, 3], focus: 1, auto: true, move: (d) => { moved += d; }, setAuto() {} });
  assert.deepEqual(b.map((c) => c.label), ['LIST', 'AUTO PREVIEW', '--', '--', '--', '--']);
  assert.equal(b[0].text, '2/3');
  b[0].turn(1); assert.equal(moved, 1);
  const calls = [];
  const s = {
    canEdit: true, total: 1000, region: { start: 0, loopStart: 0, length: 1000, end: 1000 }, pad: { bLoop: false }, slices: 4, sel: 1, zoom: 2,
    nudge: (w, d) => calls.push(`${w}${d}`), selectSlice: (d) => calls.push(`slice${d}`), zoomBy: (d) => calls.push(`zoom${d}`),
  };
  const cells = samplingDock(s, { onLoop: (v) => calls.push(`loop${v}`) });
  assert.deepEqual(cells.map((c) => c.label), ['START', 'LOOP START', 'LENGTH', 'LOOP', 'SLICE', 'ZOOM']);
  assert.deepEqual(cells.map((c) => c.text), ['0', '0', '1000', 'OFF', '2/4', 'X4']);
  cells.forEach((c) => c.turn(1));
  assert.deepEqual(calls, ['start1', 'loop1', 'end1', 'looptrue', 'slice1', 'zoom1']);
  assert.ok(samplingDock(null).every((c) => !c.turn)); // nothing decoded yet: all read-only
});

test('CLASSIC pad region info: start / loop / length and slice count of the pad as edited; null without a sample', async () => {
  const r = await readSp16File(await project(), 'T.prj');
  let ops = [];
  for (const o of [smp(), rgn(), slc([100, 400, 700, 1100])]) ops = pushPatternOp(ops, o);
  const pad = scenesWithPatternOps(r.scenes, r.scenes, ops)[0].tracks[0];
  assert.deepEqual(padRegionInfo(pad), { start: 100, loop: 200, length: 1000, slices: 3 });
  assert.equal(padRegionInfo({ ...pad, grids: [], nGrids: 1 }).slices, 0);
  assert.equal(padRegionInfo({ ...pad, grids: [], nGrids: 8 }).slices, 8);
  assert.equal(padRegionInfo({ sample: null }), null);
  assert.equal(padRegionInfo(undefined), null);
});
