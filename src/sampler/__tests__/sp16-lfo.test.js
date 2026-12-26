// SP-16 track LFO (P8): LfoData read from a synthetic project tree, timing / shape math, and the Web Audio graph applyLfo builds on a track strip
// (volume / pan stage, pitch on the voice detune, FX parameter, Trigger restart, BPM sync). Mock context only, no real project data.
import assert from 'node:assert/strict';
import test from 'node:test';
import zlib from 'node:zlib';
import { makeNode, V, serialize } from '../ember/prj/valuetree.mjs';
import { wrapContainer } from '../ember/prj/container.mjs';
import {
  readProjectLfos, attachLfos, lfoOf, lfoRateHz, LFO_SYNC_STEPS, lfoShape, lfoValueAt, lfoPhase, lfoTarget, lfoHitValue, applyLfo, lfoSignature, LFO_DEST,
} from '../sp16-lfo.js';
import { buildTrackStrip } from '../sp16-fx-play.js';
import { fxSpec, encodeValue, POS_MAX } from '../sp16-fx.js';
import { fxMockCtx } from './fixtures/fx-graph-dump.mjs';

const near = (a, b, msg, eps = 1e-6) => assert.ok(Math.abs(a - b) < eps, `${msg}: ${a} vs ${b}`);
const LFO = (o = {}) => ({ speed: 0, depth: 63, phase: 0, dest: 20, type: 'Sine', triggerMode: 'Free', triggerOn: 'Full', sync: false, randStart: 0, bypass: false, ...o });

function lfoNode(o) {
  return makeNode('LfoData', {
    speed: V.double(o.speed), depth: V.int(o.depth), phaseOffset: V.int(o.phase), destination: V.int(o.dest), type: V.string(o.type),
    triggerMode: V.string(o.triggerMode), triggerOn: V.string('Full'), sync: V.bool(o.sync), randStartNum: V.int(0), bypass: V.bool(false),
  });
}

test('reads LfoData of every track of every scene from .prj bytes; attaches to the reader project', async () => {
  const scene = (slot, lfos) => makeNode(`SceneData${slot}`, { bpm: V.double(0) }, Array.from({ length: 16 }, (_, t) => makeNode(`TrackData${t}`, { volume: V.int(100) }, lfos[t] ? [lfoNode(lfos[t])] : [])));
  const root = makeNode('ProjectData', { projectBpm: V.double(120) }, [
    scene(0, { 2: LFO({ dest: 13, type: 'Triangle', sync: true, speed: 4 / 11, depth: 42, phase: 11, triggerMode: 'Trigger' }) }),
    scene(1, {}),
  ]);
  const bytes = await wrapContainer(serialize(root), { deflate: (b) => zlib.deflateSync(b) });
  const map = await readProjectLfos(bytes, 'x.prj');
  assert.equal(map.size, 2);
  const l = map.get(0)[2];
  assert.deepEqual({ ...l, speed: Math.round(l.speed * 1e6) / 1e6 }, { speed: Math.round((4 / 11) * 1e6) / 1e6, depth: 42, phase: 11, dest: 13, type: 'Triangle', triggerMode: 'Trigger', triggerOn: 'Full', sync: true, randStart: 0, bypass: false });
  assert.equal(map.get(0)[0], null, 'a track without LfoData');
  const project = attachLfos({ scenes: [{ slot: 0, tracks: [] }, { slot: 1, tracks: [] }] }, map);
  assert.equal(lfoOf(project.scenes[0], 2).dest, 13);
  assert.equal(lfoOf({ tracks: [{ lfo: { dest: 30 } }], lfos: [{ dest: 20 }] }, 0).dest, 30, "the reader's own field wins");
  assert.equal((await readProjectLfos(new Uint8Array([1, 2, 3]), 'bad.prj')).size, 0, 'unreadable: empty, no throw');
});

test('rate: SYNC = LFO_SYNC_STEPS 16ths at the tempo, FREE 16 Hz (0) .. 1/16 Hz (1), higher = slower; phase and shapes', () => {
  near(lfoRateHz(LFO({ sync: true, speed: 6 / 11 }), 120), 120 / (15 * LFO_SYNC_STEPS[6]), 'sync pos 6 at 120');
  near(lfoRateHz(LFO({ sync: true, speed: 0 }), 120), 16, 'pos 0 = 1/2 step: 16 Hz at 120 BPM');
  near(lfoRateHz(LFO({ sync: true, speed: 1 }), 120), 1 / 16, 'pos 11 = 128 steps = 16 s at 120 BPM');
  near(lfoRateHz(LFO({ speed: 0 }), 120), 16, 'free 0'); near(lfoRateHz(LFO({ speed: 1 }), 120), 1 / 16, 'free 1 = one cycle in 16 s');
  near(lfoPhase(LFO({ phase: 32 })), 0.25, 'phase 32 = quarter cycle');
  near(lfoShape('Sine', 0.25), 1, 'sine'); near(lfoShape('Triangle', 0.5), 0, 'tri mid'); near(lfoShape('Triangle', 0.25), 1, 'tri top');
  near(lfoShape('Saw', 0), 1, 'saw'); near(lfoShape('Square', 0.75), -1, 'square');
  const r = lfoShape('Random', 0.1, 5); assert.ok(r >= -1 && r <= 1); assert.equal(lfoShape('Random', 0.1, 5), r, 'seeded');
  near(lfoValueAt(LFO({ sync: true, speed: 4 / 11 }), 0.125, 120), 1, 'a quarter of a 0.5 s (4-step) cycle = sine top');
  assert.equal(lfoTarget(LFO({ dest: 0 })), null); assert.equal(lfoTarget(LFO({ dest: 999 })), null, 'unknown code plays nothing');
  assert.equal(lfoTarget(LFO({ bypass: true })), null);
  assert.equal(lfoHitValue(LFO({ dest: 20 }), 0, 120), 0, 'continuous target: no per-hit value');
  near(lfoHitValue(LFO({ dest: 13, type: 'Saw' }), 0, 120), 1, 'LENGTH per-hit value');
  assert.notEqual(lfoSignature(LFO()), lfoSignature(LFO({ depth: 1 })));
  assert.ok(LFO_DEST[20].kind === 'volume');
});

test('VOLUME: a gain stage after the strip output, base 1 - depth/2, free LFO started at build; the strip exists without any FX', () => {
  const ctx = fxMockCtx();
  const strip = buildTrackStrip(ctx, { slots: [], sendAmount: 0 }, { bpm: 120, lfo: LFO({ dest: 20, depth: 63 }) });
  assert.ok(strip && strip.lfo && strip.lfo.kind === 'volume');
  near(strip.output.gain.value, 0.5, 'base'); near(strip.lfo.scale.gain.value, 0.5, 'swing');
  const src = ctx.made.find((n) => n.kind === 'source');
  assert.ok(src.started && src.loop, 'free-running loop');
  near(src.playbackRate.value, 16 / (44100 / 1024), 'playback rate = Hz / natural cycle rate (free speed 0 = 16 Hz)');
  assert.equal(buildTrackStrip(fxMockCtx(), { slots: [], sendAmount: 0 }, { lfo: LFO({ dest: 0 }) }), null, 'no target, no FX: no strip');
});

test('PAN and PITCH (per voice detune, released at voice end); Trigger restarts per hit; SYNC follows tempo', () => {
  let ctx = fxMockCtx();
  let strip = buildTrackStrip(ctx, { slots: [], sendAmount: 0 }, { bpm: 120, lfo: LFO({ dest: 30, depth: 32 }) });
  assert.equal(strip.output.kind, 'pan'); near(strip.lfo.scale.gain.value, 32 / 63, 'pan depth');
  ctx = fxMockCtx();
  strip = buildTrackStrip(ctx, { slots: [], sendAmount: 0 }, { bpm: 120, lfo: LFO({ dest: 10, depth: 63, sync: true, speed: 1, triggerMode: 'Trigger' }) });
  assert.equal(ctx.made.filter((n) => n.kind === 'source').length, 0, 'Trigger: nothing runs before the first hit');
  const voice = ctx.createBufferSource();
  strip.lfo.hit(voice, 2);
  near(strip.lfo.scale.gain.value, 1200, 'pitch +-1 oct');
  assert.ok(strip.lfo.scale.links.includes(voice.detune), 'LFO -> voice detune');
  const srcs = ctx.made.filter((n) => n.kind === 'source' && n.loop);
  assert.equal(srcs.length, 1);
  strip.lfo.hit(ctx.createBufferSource(), 3);
  assert.equal(ctx.made.filter((n) => n.kind === 'source' && n.loop).length, 2, 'restarted at the next hit');
  strip.lfo.release(voice); assert.ok(!strip.lfo.scale.links.includes(voice.detune), 'released');
  strip.setBpm(60, 4);
  const last = ctx.made.filter((n) => n.kind === 'source' && n.loop).at(-1);
  near(last.playbackRate.events.at(-1)[1], (60 / (15 * 128)) / (44100 / 1024), 'retimed: 128 steps at 60 BPM'); assert.equal(last.playbackRate.events.at(-1)[2], 4);
});

test('FX target: drives the FX1 unit AudioParam named by the spec position (110 = FX1 first parameter)', () => {
  const spec = fxSpec('Tremolo');
  const x = Array(POS_MAX).fill(0); const values = Array(POS_MAX).fill(null);
  spec.pos.forEach((p, i) => { if (p) { values[i] = p.def; x[i] = encodeValue(p, p.def); } });
  const slot = { exists: true, type: 'Tremolo', bypass: false, sync: false, t1: 'FilterTypeOff', t2: 'FilterTypeOff', x, names: Array(6).fill('None'), values, known: true, child: false };
  const ctx = fxMockCtx();
  const strip = buildTrackStrip(ctx, { slots: [slot], sendAmount: 0 }, { bpm: 120, lfo: LFO({ dest: 110, depth: 63 }) });
  assert.equal(strip.lfo.kind, 'fx');
  assert.ok(strip.lfo.scale.links.includes(strip.chain.bySlot[0].params.rate), 'LFO -> Tremolo RATE');
  assert.equal(applyLfo(null, LFO(), 120), null);
});
