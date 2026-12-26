import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  buildScnBytes, deflateZlib, wrapVltrgzip, encodeIntField, encodeDoubleField, encodeBoolField, encodeStringField, buildScnZip,
} from '../sp16-scn-writer.js';
import { encodeArrangementSections } from '../sp16-arrangement-codec.js';
import { encodePatternCoordinates } from '../sp16-pattern-codec.js';
import { encodeWavPcm16 } from '../wav-encode.js';
import { syntheticProjectTemplate, syntheticSceneTemplate } from './fixtures/synthetic-template.js';
import { readSp16File, resolveSamplePath, parseSampleRef } from '../sp16-project-reader.js';

// ── Hand-built TLV (grammar in sp16-scn-writer.js) ──────────────────────
const enc = new TextEncoder();
const cat = (chunks) => { const out = new Uint8Array(chunks.reduce((n, c) => n + c.length, 0)); let at = 0; chunks.forEach((c) => { out.set(c, at); at += c.length; }); return out; };
const key = (k) => cat([enc.encode(k), new Uint8Array([0])]);
const leaf = (k, field) => cat([key(k), field]);
const int = (k, v) => leaf(k, encodeIntField(v));
const str = (k, v) => leaf(k, encodeStringField(v));
const bool = (k, v) => leaf(k, encodeBoolField(v));
const dbl = (k, v) => leaf(k, encodeDoubleField(v));
const flags = (k, on = []) => leaf(k, cat([new Uint8Array([0x01, 51, 0x07, 0x01, 16]), ...Array.from({ length: 16 }, (_, i) => new Uint8Array([0x01, 0x01, on.includes(i) ? 0x02 : 0x03]))]));
const blob = (k, payload) => leaf(k, cat([new Uint8Array([0x02, (payload.length + 1) & 0xff, ((payload.length + 1) >> 8) & 0xff, 0x08]), payload]));
const list = (items) => (items.length ? cat([new Uint8Array([0x01, items.length]), ...items]) : new Uint8Array([0x00]));
const node = (k, leaves = [], kids = []) => cat([key(k), list(leaves), list(kids)]);

const EMPTY = new Uint8Array(152); new DataView(EMPTY.buffer).setInt32(0, -127, true); new DataView(EMPTY.buffer).setInt32(4, -126, true);
const ACTIVE = new Uint8Array(152); { const v = new DataView(ACTIVE.buffer); v.setInt32(0, 0, true); v.setInt32(4, 0, true); [0x3f800001, 0x3f800002, 0x3f800003].forEach((w, i) => v.setUint32(16 + i * 4, w, true)); }

async function pattern(index, length, events, { mutes = [], solos = [] } = {}) {
  const steps = encodePatternCoordinates(events, { activeRecord: ACTIVE, emptyRecord: EMPTY });
  return node(`PatternData${index}`, [blob('Steps', await deflateZlib(steps)), int('Length', length), flags('TrackMutes', mutes), flags('TrackSolos', solos)]);
}

function track(i, pad) {
  const leaves = [str('trackMode', pad?.trackMode ?? 'Sample'), str('triggerMode', pad?.triggerMode ?? 'OneShot'), int('chokeGroup', -1), int('volume', pad?.volume ?? 100), int('pan', pad?.pan ?? 0), bool('soloSetting', false), bool('muteSetting', !!pad?.mute), int('colourIndex', i)];
  const playback = node('PlaybackData', [int('startSample', 0), int('loopStartSample', 0), int('lengthSample', pad?.frames ?? 0), bool('bLoop', !!pad?.loop), bool('bReverse', false), int('pitchCent', pad?.pitch ?? 0), str('stretchMode', pad?.stretch ?? 'Off'), str('audioSourceUrl', pad?.url ?? '')]);
  const kids = [playback, node('SliceData', [int('nGrids', pad?.nGrids ?? 1)]), node('InsertFx0', [str('effectType', pad?.fx ?? 'Off')]), node('SendData', [int('sendAmount', 0)])];
  return node(`TrackData${i}`, leaves, kids);
}

async function scene(slot, { name, bpm = 0, pads = {}, patterns = [] }) {
  const tracks = Array.from({ length: 16 }, (_, i) => track(i, pads[i]));
  const routing = node('RoutingData', [str('assignMode', '4Assign')], Array.from({ length: 16 }, (_, i) => node(`TrackRoutingData${i}`, [str('assignableOutCh', i === 0 ? 'AssignTo1' : 'AssignToNull')])));
  return node(`SceneData${slot}`, [int('colourIndex', -1), str('name', name), dbl('bpm', bpm)], [...tracks, ...patterns, node('SendFx', [str('effectType', 'Off')]), node('MasterFx', [str('effectType', 'Off')]), routing]);
}

async function project({ withArrangement = true } = {}) {
  const sections = encodeArrangementSections([
    { sceneIndex: 0, patternIndex: 0, repeats: 2, bpm: 0 },
    { sceneIndex: 1, patternIndex: 0, repeats: 1, bpm: 120 },
  ]);
  const arr = node('ArrangementData0', [int('length', 2), blob('Sections', await deflateZlib(sections))]);
  const s0 = await scene(0, {
    name: 'Alpha', pads: { 0: { url: '$Int0/%Tmp/kick.wav', frames: 44100, volume: 101, pan: -3, pitch: 12, loop: true, stretch: 'MT' }, 1: { url: '$Int0/%Smp/lib/hat.wav', frames: 500, nGrids: 4, triggerMode: 'Gate', fx: 'FxType_InsertDelay' }, 2: { url: '$Ext0/%Smp/card.wav', frames: 9, mute: true } },
    patterns: [await pattern(0, 16, [{ trackIndex: 0, stepIndex: 0 }, { trackIndex: 1, stepIndex: 8 }], { mutes: [3], solos: [5] })],
  });
  const s1 = await scene(1, { name: '', bpm: 90 });
  const kids = [s0, s1];
  if (withArrangement) kids.push(arr);
  return node('ProjectData', [int('masterVolume', 100), bool('bPlayArrangement', true), int('swingRate', 25), dbl('projectBpm', 125), int('sceneIndex', 1), int('patternIndex', 2)], kids);
}

test('parseSampleRef recognises the three observed namespaces and keeps the raw string', () => {
  assert.deepEqual(parseSampleRef('$Int0/%Smp/[Imported]/x/y.wav'), { raw: '$Int0/%Smp/[Imported]/x/y.wav', namespace: '$Int0/%Smp', relPath: '[Imported]/x/y.wav' });
  assert.equal(parseSampleRef('$Int0/%Tmp/a.wav').namespace, '$Int0/%Tmp');
  assert.equal(parseSampleRef('$Ext0/%Smp/a.wav').namespace, '$Ext0/%Smp');
  assert.equal(parseSampleRef('/mnt/emmc/x.wav').namespace, 'other');
  assert.equal(parseSampleRef(''), null);
  assert.equal(parseSampleRef(undefined), null);
});

test('reads a hand-built .prj: raw leaves, patterns, arrangement, notEmulated', async () => {
  const bytes = await wrapVltrgzip(await project());
  const r = await readSp16File(bytes, 'My Song.prj');
  assert.equal(r.kind, 'prj');
  assert.equal(r.name, 'My Song');
  assert.deepEqual(r.warnings, []);
  assert.equal(r.bpm, 125); assert.equal(r.swingRate, 25); assert.equal(r.masterVolume, 100);
  assert.equal(r.sceneIndex, 1); assert.equal(r.patternIndex, 2); assert.equal(r.playArrangement, true);
  assert.equal(r.scenes.length, 2);
  const [s0, s1] = r.scenes;
  assert.equal(s0.name, 'Alpha'); assert.equal(s0.empty, false); assert.equal(s0.assignMode, '4Assign');
  assert.equal(s0.tracks.length, 16);
  const kick = s0.tracks[0];
  assert.equal(kick.volume, 101); assert.equal(kick.pan, -3); assert.equal(kick.pitchCent, 12);
  assert.equal(kick.lengthSample, 44100); assert.equal(kick.bLoop, true); assert.equal(kick.assign, 'AssignTo1');
  assert.deepEqual(kick.sample, { raw: '$Int0/%Tmp/kick.wav', namespace: '$Int0/%Tmp', relPath: 'kick.wav' });
  assert.deepEqual(kick.notEmulated, ['stretch:MT']);
  assert.deepEqual(s0.tracks[1].notEmulated, ['gate', 'slices', 'fx']);
  assert.equal(s0.tracks[2].muteSetting, true); assert.equal(s0.tracks[2].sample.namespace, '$Ext0/%Smp');
  assert.equal(s0.tracks[3].sample, null);
  assert.equal(s0.patterns.length, 1);
  assert.deepEqual(s0.patterns[0].events, [{ trackIndex: 0, stepIndex: 0 }, { trackIndex: 1, stepIndex: 8 }]);
  assert.equal(s0.patterns[0].length, 16);
  assert.equal(s0.patterns[0].trackMutes[3], true); assert.equal(s0.patterns[0].trackMutes[2], false);
  assert.equal(s0.patterns[0].trackSolos[5], true);
  assert.equal(s0.effectiveBpm, 125); assert.equal(s1.effectiveBpm, 90);
  assert.equal(s1.empty, true);
  assert.equal(r.arrangement.length, 2);
  assert.deepEqual(r.arrangement.rows[1], { row: 1, scene: 1, pattern: 0, repeats: 1, bpm: 120 });
  assert.equal(s0.arrangement.length, 1); assert.equal(s0.arrangement.rows[0].repeats, 2);
});

test('a project without ArrangementData reads with arrangement null; volume stays a raw integer', async () => {
  const r = await readSp16File(await wrapVltrgzip(await project({ withArrangement: false })), 'x.prj');
  assert.equal(r.arrangement, null);
  assert.equal(r.scenes[0].arrangement, null);
  assert.ok(Number.isInteger(r.scenes[0].tracks[0].volume));
});

test('missing leaves tolerated (older project)', async () => {
  const sparse = node('ProjectData', [], [node('SceneData0', [str('name', 'Old')], [node('TrackData0', [], [node('PlaybackData', [str('audioSourceUrl', '$Int0/%Smp/a.wav')])])])]);
  const r = await readSp16File(await wrapVltrgzip(sparse), 'old.prj');
  assert.equal(r.scenes[0].tracks[0].volume, undefined);
  assert.equal(r.scenes[0].tracks[0].sample.relPath, 'a.wav');
  assert.equal(r.scenes[0].tracks[1].sample, null);
  assert.ok(r.warnings.some((w) => /TrackData1 missing/.test(w)));
});

test('.tpkg returns the samples map; .scn reads too; resolveSamplePath tells package from library', async () => {
  const prj = await wrapVltrgzip(await project());
  const wav = new Uint8Array([1, 2, 3]);
  const zip = buildScnZip([{ name: 'Song.prj', data: prj }, { name: 'kick.wav', data: wav }, { name: 'kick.wav.dat', data: new Uint8Array(68) }]);
  const pkg = await readSp16File(zip, 'Song.tpkg');
  assert.equal(pkg.kind, 'tpkg');
  assert.deepEqual([...pkg.samples.keys()], ['kick.wav']);
  assert.deepEqual([...pkg.samples.get('kick.wav')], [1, 2, 3]);
  const [kick, hat, card] = pkg.scenes[0].tracks;
  assert.deepEqual(resolveSamplePath(kick.sample, { tpkgSamples: pkg.samples }), { where: 'package', key: 'kick.wav' });
  assert.deepEqual(resolveSamplePath(hat.sample, { tpkgSamples: pkg.samples }), { where: 'library', ref: hat.sample.raw });
  assert.deepEqual(resolveSamplePath(hat.sample, {}), { where: 'library', ref: hat.sample.raw });
  assert.deepEqual(resolveSamplePath(null, {}), { where: 'none' });
  // basename fallback only for %Tmp refs; an $Int0/%Smp ref in a subfolder does not match a flat member
  const flat = new Map([['take.wav', new Uint8Array(1)], ['hat.wav', new Uint8Array(1)]]);
  assert.deepEqual(resolveSamplePath(parseSampleRef('$Int0/%Tmp/x/take.wav'), { tpkgSamples: flat }), { where: 'package', key: 'take.wav' });
  assert.equal(resolveSamplePath(parseSampleRef('$Int0/%Smp/x/hat.wav'), { tpkgSamples: flat }).where, 'library');
  assert.equal(resolveSamplePath(parseSampleRef('/mnt/Samples/hat.wav'), { tpkgSamples: flat }).where, 'library', 'no /Samples/ guessing; the route decides');
  const scn = await readSp16File(buildScnZip([{ name: '# Song.prj', data: prj }]), '# Song.scn');
  assert.equal(scn.kind, 'scn');
  assert.equal(scn.scenes.length, 2);
});

test('bad input never throws: garbage, truncated zip, empty bytes, corrupt blob', async () => {
  for (const [bytes, name] of [[new Uint8Array(0), 'a.prj'], [new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8, 9]), 'b.tpkg'], [enc.encode('vltrgzipnot-zlib'), 'c.prj'], [new Uint8Array(30), 'd.scn']]) {
    const r = await readSp16File(bytes, name);
    assert.deepEqual(r.scenes, []);
    assert.ok(r.warnings.length >= 1, name);
  }
  const good = await wrapVltrgzip(await project());
  const r = await readSp16File(good.subarray(0, good.length - 20), 'trunc.prj');
  assert.deepEqual(r.scenes, []);
  assert.ok(r.warnings.length >= 1);
  const noPrj = await readSp16File(buildScnZip([{ name: 'a.wav', data: new Uint8Array(4) }]), 'z.tpkg');
  assert.ok(noPrj.warnings.some((w) => /no \.prj/.test(w)));
});

test('raw (uncompressed) ProjectData reads like a wrapped one', async () => {
  const r = await readSp16File(await project(), 'Demo.prj');
  assert.deepEqual(r.warnings, []);
  assert.equal(r.scenes.length, 2);
  assert.equal(r.scenes[0].name, 'Alpha');
});

test('device-style zip with data-descriptor flags reads tolerantly', async () => {
  const prj = await wrapVltrgzip(await project());
  const zip = buildScnZip([{ name: 'Song.prj', data: prj }, { name: 'a.wav', data: new Uint8Array([9, 8]) }]);
  const dv = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
  for (let p = 0; p + 4 < zip.length; p += 1) {
    const sig = dv.getUint32(p, true);
    if (sig === 0x04034b50) dv.setUint16(p + 6, dv.getUint16(p + 6, true) | 8, true);
    else if (sig === 0x02014b50) dv.setUint16(p + 8, dv.getUint16(p + 8, true) | 8, true);
  }
  const r = await readSp16File(zip, 'Device.scn');
  assert.equal(r.scenes.length, 2);
  assert.deepEqual([...r.samples.keys()], ['a.wav']);
  assert.ok(r.warnings.some((w) => /tolerantly/.test(w)));
});

// ── Synthetic project and scene ─────────────────────────────────────────
test('synthetic full project reads without warnings', async () => {
  const r = await readSp16File(await syntheticProjectTemplate(), 'Fixture Project.prj');
  assert.deepEqual(r.warnings, []);
  assert.equal(r.scenes.length, 16);
  assert.ok(r.scenes.some((s) => !s.empty));
  assert.equal(r.arrangement.length, 3);
});

test('a generated .scn reads as one scene with its sample', async () => {
  const ch = new Float32Array(44100).fill(0.1);
  const wavBytes = new Uint8Array(encodeWavPcm16({ channelData: [ch, ch], sampleRate: 44100 }));
  const { bytes } = await buildScnBytes({
    templateBytes: await syntheticSceneTemplate(), sceneName: 'Fixture Scene', projectBpm: 120, barsPerLoop: 1,
    pads: [{ padIndex: 0, filename: 'fixture-pad1.wav', frames: 44100, bpm: 120, colourIndex: 0, wavBytes }],
  });
  const r = await readSp16File(new Uint8Array(bytes), 'Fixture Scene.scn');
  assert.equal(r.kind, 'scn');
  assert.equal(r.scenes.length, 1);
  assert.ok(r.scenes[0].tracks.some((p) => p.sample));
  assert.ok(r.samples.size > 0);
});

// Optional real-file check: point SP16_PRIVATE_FIXTURE at a .prj of your own (no private path or name lives in the repo).
const PRIVATE = process.env.SP16_PRIVATE_FIXTURE;
test('SP16_PRIVATE_FIXTURE reads without warnings (skips when unset)', { skip: !PRIVATE || !fs.existsSync(PRIVATE) }, async () => {
  const r = await readSp16File(new Uint8Array(fs.readFileSync(PRIVATE)), PRIVATE.split('/').pop());
  assert.deepEqual(r.warnings, []);
  assert.ok(r.scenes.length > 0);
});

// ── bug 8: string values are UTF-8 (JUCE ValueTree string var, the vendored PAIR codec and FORMAT.md agree), not latin-1 ──

test('strings decode as UTF-8: a sample name with an accent or CJK reads back as written', async () => {
  const { buildProject } = await import('./fixtures/ember-project-builder.js');
  const bytes = await buildProject({ scenes: [{ name: 'Café 你', pads: { 0: { url: '$Int0/%Smp/café.wav' }, 1: { url: '$Ext0/%Smp/鼓/你.wav' } } }] });
  const r = await readSp16File(bytes, 'utf8.prj');
  assert.equal(r.scenes[0].tracks[0].sample.raw, '$Int0/%Smp/café.wav');
  assert.equal(r.scenes[0].tracks[0].sample.relPath, 'café.wav');
  assert.equal(r.scenes[0].tracks[1].sample.raw, '$Ext0/%Smp/鼓/你.wav');
  assert.equal(r.scenes[0].name, 'Café 你');
});

test('strings that are not valid UTF-8 keep one character per byte (latin-1), never a replacement character', async () => {
  const { buildProject } = await import('./fixtures/ember-project-builder.js');
  const bytes = await buildProject({ wrap: false, scenes: [{ name: 'S', pads: { 0: { url: '$Int0/%Smp/cafQ.wav' } } }] });
  const at = Buffer.from(bytes).indexOf(Buffer.from('cafQ.wav'));
  assert.ok(at > 0);
  bytes[at + 3] = 0xe9; // a lone latin-1 byte: not valid UTF-8
  const r = await readSp16File(bytes, 'latin1.prj');
  assert.equal(r.scenes[0].tracks[0].sample.raw, '$Int0/%Smp/café.wav');
});

test('a UTF-8 pad ref still finds its package member when the zip reader decoded the member name byte by byte', () => {
  const asBytes = (s, label) => new TextDecoder(label).decode(new TextEncoder().encode(s)); // how a zip reader shows the UTF-8 name bytes
  for (const label of ['latin1', 'iso-8859-1']) {
    const member = asBytes('Café.wav', label);
    assert.notEqual(member, 'Café.wav');
    const samples = new Map([[member, new Uint8Array(1)]]);
    assert.deepEqual(resolveSamplePath(parseSampleRef('$Int0/%Tmp/Café.wav'), { tpkgSamples: samples }), { where: 'package', key: member });
    assert.deepEqual(resolveSamplePath(parseSampleRef('$Int0/%Tmp/Café.wav'), { tpkgMembers: new Set([member]) }), { where: 'pkgmember', name: member });
  }
  // the decoded name itself still wins, and ASCII is untouched
  const both = new Map([['Café.wav', new Uint8Array(1)], [asBytes('Café.wav', 'latin1'), new Uint8Array(1)]]);
  assert.equal(resolveSamplePath(parseSampleRef('$Int0/%Tmp/Café.wav'), { tpkgSamples: both }).key, 'Café.wav');
  assert.equal(resolveSamplePath(parseSampleRef('$Int0/%Tmp/kick.wav'), { tpkgSamples: new Map() }).where, 'library');
});
