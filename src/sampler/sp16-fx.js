// SP-16 FX model: the effect type table of the spec, the slot codec (stored doubles <-> integer values), the track output
// routing lists and the texts the FX page shows. Pure ESM, no I/O. Every range, default and enum string below is copied from the spec; a parameter the
// spec leaves unnamed ("unnamed") is `null` here: it is shown as nothing, never edited and never written.
//
// Storage: an insert FX node InsertFx0 / InsertFx1 (stock) / InsertFx2 (FX3, EMBER only) holds `effectType`, `bSync`, `bBypass`, `bType1`, `bType2` and
// `params` (6 pairs ["None", double]); positional parameter i (0..5) lives in params[i][1], 6..11 in `sp16Params[i-6]`.
// Stored double = float32((value - min) / (max - min)), read back = min + round(x * (max - min)).
// A parameter with a treeKey (bSync, bType1, bType2) is a node attribute instead.

import { paramFormatter } from './sp16-fx-units.js';
import { clampInt } from './sp16-math.js';

export const FX_SLOT_COUNT = 3; // FX1, FX2 (stock) and FX3 (EMBER)
export const POS_MAX = 12; // positional parameters: params[0..5] + sp16Params[0..5]
export const f32 = Math.fround;

const P = (name, min, max, def, o = {}) => ({ name, min, max, def, ...o });
const N = null; // unnamed positional slot (spec): never edited, never written
const SYNC = { label: 'SYNC', def: false };
const T1_FILTER = ['FilterTypeLowPass', 'FilterTypeHighPass', 'FilterTypeBandPass'];
const EQ_TYPES = ['FilterTypeLowShelving', 'FilterTypeHighShelving', 'FilterTypePeaking', 'FilterTypeLowPass', 'FilterTypeHighPass'];
const SOURCES = ['SourceTrackNone', ...Array.from({ length: 16 }, (_, i) => `SourceTrack${i + 1}`)];
const EQ_FREQ = (name, def) => P(name, 0, 1000, def, { hz: true });
const GAIN_DB = (name, min = -30, max = 15) => P(name, min, max, 0, { unit: 'dB' });
const GAIN_X10 = (name) => P(name, -150, 150, 0, { div: 10, unit: 'dB' });

/**
 * One effect type. `pos`: positional parameters in order (null = unnamed); `keys`: treeKey parameters { bSync, bType1, bType2 };
 * `approx`: how the preview plays it (see sp16-fx-play.js: a name from that file, or 'off' = pass-through, not emulated); `ember`: page 2 (stock
 * shows it as NONE).
 */
const type = (id, label, pos, keys = {}, o = {}) => ({ id, label, pos, keys, ember: false, approx: 'off', ...o });

const STOCK = [
  type('Chorus', 'CHORUS', [
    P('RATE', 1, 100, 20, { div: 10, unit: 'Hz' }), P('WIDTH', 0, 100, 100), P('PHASE', 0, 180, 0), P('DELAY', 10, 100, 10, { div: 10, unit: 'ms' }),
    N, P('MIX', 0, 100, 0)
  ], { bSync: SYNC }, { approx: 'chorus' }),
  type('Flanger', 'FLANGER', [
    P('RATE', 1, 100, 20, { div: 100, unit: 'Hz' }), P('WIDTH', 0, 100, 100), P('PHASE', 0, 180, 0), P('DELAY', 1, 70, 1, { div: 10, unit: 'ms' }),
    P('FDBK', 0, 99, 0), P('MIX', 0, 100, 0)
  ], { bSync: SYNC }, { approx: 'flanger' }),
  type('FxType_2BandEQ', '2BAND EQ', [
    EQ_FREQ('B1 FREQ', 566), GAIN_DB('B1 GAIN'), P('B1 Q', 1, 100, 7, { div: 10 }), EQ_FREQ('B2 FREQ', 566), GAIN_DB('B2 GAIN'),
    P('B2 Q', 1, 100, 7, { div: 10 })
  ], {
    bType1: { label: 'B1 TYPE', values: EQ_TYPES, def: 'FilterTypeLowShelving' }, bType2: { label: 'B2 TYPE', values: EQ_TYPES, def: 'FilterTypeHighShelving' },
  }, { approx: 'eq2' }),
  type('FxType_MultiModeFilter', 'FILTER', [EQ_FREQ('CUTOFF', 566), GAIN_DB('GAIN'), P('RESO', 2, 100, 7), P('GLIDE', 0, 100, 0), N, P('MIX', 0, 100, 100)], {
    bType1: { label: 'TYPE', values: [...T1_FILTER, 'FilterTypeLowPass24', 'FilterTypeHighPass24', 'FilterTypeBandPass24', 'FilterTypeOff'],
      def: 'FilterTypeLowPass' },
    bType2: { label: 'SLOPE', values: ['FilterOrder1', 'FilterOrder2', 'FilterOrder4'], def: 'FilterOrder2' },
  }, { approx: 'filter' }),
  // SYNC on by default: 25,082 of 25,088 Insert Delays in real unit data are synced (the spec's EMBER default is off; the unit's own pick wins)
  type('FxType_InsertDelay', 'DELAY', [
    P('TIME', 10, 1000, 500, { unit: 'ms' }), P('FDBK', 0, 100, 70), P('HI CUT', 0, 100, 100), N, N, P('MIX', 0, 100, 0)
  ], { bSync: { label: 'SYNC', def: true } }, { approx: 'delay' }),
  type('FxType_LoFi', 'LOFI', [
    P('PREAMP', 0, 42, 0, { unit: 'dB' }), P('REDUCE', 0, 127, 127), P('BITS', 0, 17, 17), EQ_FREQ('CUTOFF', 566), P('RESO', 2, 100, 7),
    P('MIX', 0, 100, 100)
  ], {
    bType1: { label: 'FILTER', values: [...T1_FILTER, 'FilterTypeOff'], def: 'FilterTypeOff', unverified: true }, // order UNVERIFIED
    bType2: { label: 'POSITION', values: ['FilterPositionPre', 'FilterPositionPost'], def: 'FilterPositionPost' },
  }, { approx: 'bitcrush', defaultsUnverified: true }),
  type('FxType_Compressor', 'COMP', [
    P('THRESH', -52, 0, 0, { unit: 'dB' }), P('RATIO', 10, 300, 10, { div: 10 }), P('ATTACK', 1, 1019, 1), P('RELEASE', 10, 4000, 10, { unit: 'ms' }),
    P('GAIN', 0, 50, 0, { unit: 'dB' }), P('MIX', 0, 100, 100)
  ], {
    bType1: { label: 'KNEE', values: ['CompressorKneeHard', 'CompressorKneeSoft'], def: 'CompressorKneeHard' },
    bType2: { label: 'DETECT', values: ['LevelDetectPeak', 'LevelDetectRMS'], def: 'LevelDetectPeak' }, bSync: { label: 'LOOKAHD', def: false },
  }, { approx: 'comp' }),
  type('FxType_Distortion', 'DISTORT', [
    P('DRIVE', 0, 100, 0), P('TONE', 0, 1000, 1000), P('LO FREQ', 0, 1000, 0), P('HI FREQ', 0, 1000, 1000), P('DYNAMIC', 0, 100, 0),
    P('MIX', 0, 100, 100)
  ], {}, { approx: 'drive', defaultsUnverified: true }),
  type('FxType_Phaser', 'PHASER', [
    P('RATE', 1, 1000, 200, { div: 100, unit: 'Hz' }), P('WIDTH', 0, 100, 100), P('PHASE', 0, 180, 0), P('FREQ', 0, 256, 256), P('FDBK', 0, 99, 0),
    P('MIX', 0, 100, 0)
  ], { bSync: SYNC }, { approx: 'phaser' }),
  type('FxType_Ducker', 'DUCKER', [
    P('ATTACK', 0, 10000, 300, { div: 10, unit: 'ms' }), P('CURVE', 0, 127, 64), P('RELEASE', 1, 80000, 3000, { div: 10, unit: 'ms' }),
    P('CURVE', 0, 127, 64), N, P('DEPTH', 0, 100, 100)
  ], {
    bSync: SYNC, bType1: { label: 'SOURCE', values: SOURCES, def: 'SourceTrackNone' },
  }, { approx: 'ducker' }),
];

const EMBER = [
  type('Reverb', 'REVERB', [
    P('PRE', 0, 100, 0), P('ROOM', 0, 100, 50), P('DECAY', 0, 100, 50), P('DAMP', 0, 100, 30), P('TONE', 0, 100, 80), P('MIX', 0, 100, 0)
  ], {}, { ember: true, approx: 'plate' }),
  type('TapeEcho', 'TAPE ECHO', [
    P('TIME', 0, 100, 50), P('FDBK', 0, 100, 40), P('TONE', 0, 100, 60), P('DRIVE', 0, 100, 30), P('FLUTTER', 0, 100, 30), P('MIX', 0, 100, 0)
  ], { bSync: { label: 'SYNC', def: true } }, { ember: true, approx: 'tape' }),
  type('RingMod', 'RING MOD', [
    P('FREQ', 0, 100, 50), P('DEPTH', 0, 100, 0), P('RATE', 0, 100, 40), N, N, P('MIX', 0, 100, 100)
  ], { bSync: SYNC }, { ember: true, approx: 'ringmod' }),
  type('Tremolo', 'TREMOLO', [
    P('RATE', 0, 100, 60), P('DEPTH', 0, 100, 100), P('SHAPE', 0, 100, 0), P('PHASE', 0, 100, 0), N, N
  ], { bSync: SYNC }, { ember: true, approx: 'tremolo' }),
  type('AutoPan', 'AUTO PAN', [
    P('RATE', 0, 100, 50), P('DEPTH', 0, 100, 100), P('SHAPE', 0, 100, 0), N, N, N
  ], { bSync: SYNC }, { ember: true, approx: 'autopan' }),
  type('AutoWah', 'AUTO WAH', [
    P('SENS', 0, 100, 50), P('FREQ', 0, 100, 30), P('RANGE', 0, 100, 70), P('RESO', 0, 100, 50), N, P('MIX', 0, 100, 100)
  ], {}, { ember: true, approx: 'autowah' }),
  type('Sp16Limiter', 'LIMITER', [
    P('GAIN', 0, 24, 0, { unit: 'dB' }), P('CEILING', -120, 0, -3, { div: 10, unit: 'dB' }), P('RELEASE', 5, 1000, 100, { unit: 'ms' }), N, N, N
  ], {}, { ember: true, approx: 'limiter' }),
  type('Sp16ChannelEq', 'CHAN EQ', [
    P('LO CUT', 0, 100, 0), GAIN_X10('LOW GAIN'), P('MID FRQ', 0, 100, 50), GAIN_X10('MID GAIN'), GAIN_X10('HI GAIN'), GAIN_X10('OUT GAIN'),
    P('HI CUT', 0, 100, 100), P('LO FRQ', 0, 100, 50), P('MID Q', 0, 100, 50), P('HI FRQ', 0, 100, 75), N, N
  ], {}, { ember: true, approx: 'chaneq' }),
  type('Sp16ParamEq', 'PARAM EQ', [
    EQ_FREQ('B1 FREQ', 233), GAIN_X10('B1 GAIN'), P('B1 Q', 1, 100, 7, { div: 10 }), EQ_FREQ('B2 FREQ', 466), GAIN_X10('B2 GAIN'),
    P('B2 Q', 1, 100, 10, { div: 10 }),
    EQ_FREQ('B3 FREQ', 667), GAIN_X10('B3 GAIN'), P('B3 Q', 1, 100, 10, { div: 10 }), EQ_FREQ('B4 FREQ', 867), GAIN_X10('B4 GAIN'),
    P('B4 Q', 1, 100, 7, { div: 10 })
  ], {}, { ember: true, approx: 'parameq' }),
  type('Sp16Transient', 'TRANSIENT', [
    P('ATTACK', -100, 100, 0), P('SUSTAIN', -100, 100, 0), P('SPEED', 0, 100, 50), GAIN_X10('OUT GAIN'), P('MIX', 0, 100, 100), P('CLIP', 0, 1, 0)
  ], {}, { ember: true, approx: 'transient' }),
];

// Bus (SEND / MASTER) types of the stock bank. Delay / Reverb are the BUS layouts (real parameter pair names); the other eight reuse the insert layouts.
const BUS_DELAY = type('Delay', 'BUS DELAY', [
  P('TIME', 10, 4000, 500, { unit: 'ms' }), P('FDBK', 0, 100, 70), P('HI CUT', 0, 100, 100), P('LO CUT', 0, 100, 0), P('SPREAD', 0, 100, 0),
  P('MIX', 0, 100, 50)
], { bSync: { label: 'SYNC', def: false } }, { approx: 'delay', bus: true });
BUS_DELAY.names = ['DelayTime', 'DelayFeedback', 'DelayHiCut', 'DelayLoCut', 'DelaySpread', 'DelayMixRatio'];
const BUS_REVERB = type('Reverb', 'BUS REVERB', [
  P('PRE DLY', 0, 100, 0), P('ROOM', 0, 99, 50), P('REV TIME', 0, 99, 50), P('DAMP', 0, 99, 0), P('SPREAD', 0, 100, 0), P('MIX', 0, 100, 100)
], {}, { approx: 'reverb', bus: true });
BUS_REVERB.names = ['ReverbPreDelay', 'ReverbRoomSize', 'ReverbRevTime', 'ReverbDamping', 'ReverbSpread', 'ReverbMixRatio'];
const BANK_IDS = ['Chorus', 'Flanger', 'FxType_2BandEQ', 'FxType_MultiModeFilter', 'FxType_LoFi', 'FxType_Compressor', 'FxType_Distortion', 'FxType_Phaser'];

const byId = (list) => new Map(list.map((t) => [t.id, t]));
const INSERT_MAP = byId([...STOCK, ...EMBER]);
const BUS_BANK_MAP = byId([BUS_DELAY, BUS_REVERB, ...BANK_IDS.map((id) => INSERT_MAP.get(id))]);
// page 2 on a bus: parent Off + child Sp16BusFx; the plate Reverb is the bus Reverb already
const BUS_CHILD = [...STOCK, ...EMBER].filter((t) => !BANK_IDS.includes(t.id) && t.id !== 'Reverb');

// Display formatters (sp16-fx-units.js): every positional parameter gets the text law of its type; the bus Delay / Reverb layouts have their own.
for (const t of [...STOCK, ...EMBER]) t.pos.forEach((p, i) => { if (p) p.fmt = paramFormatter(t.id, i, 'insert'); });
for (const t of [BUS_DELAY, BUS_REVERB]) t.pos.forEach((p, i) => { if (p) p.fmt = paramFormatter(t.id, i, 'bus'); });

export const INSERT_TYPES = Object.freeze([...STOCK, ...EMBER]);
export const BUS_TYPES = Object.freeze([BUS_DELAY, BUS_REVERB, ...BANK_IDS.map((id) => INSERT_MAP.get(id)), ...BUS_CHILD]);
export const BUS_CHILD_IDS = new Set(BUS_CHILD.map((t) => t.id));

/**
 * The type spec of `id` for a slot kind ('insert' | 'bus'), or null (Off / unknown). On a bus, an id of the bank is the parent node's type, any other
 * known id lives in the Sp16BusFx child.
 */
export function fxSpec(id, kind = 'insert') {
  if (kind === 'bus') return BUS_BANK_MAP.get(id) || (BUS_CHILD_IDS.has(id) ? INSERT_MAP.get(id) : null) || null;
  return INSERT_MAP.get(id) || null;
}

/** Types a slot offers (Off first). */
export const typeList = (kind) => ['Off', ...(kind === 'bus' ? BUS_TYPES : INSERT_TYPES).map((t) => t.id)];
export const isEmberType = (id, kind = 'insert') => !!fxSpec(id, kind)?.ember || (kind === 'bus' && BUS_CHILD_IDS.has(id));
export const typeLabel = (id, kind = 'insert') => (
  id === 'Off' || id === undefined ? 'OFF' : (fxSpec(id, kind)?.label ?? String(id).replace(/^FxType_/, '').toUpperCase().slice(0, 9))
);

// ── parameter keys of the op list ────────────────────────────────────────────

/** The parameters a type has, in page order: positional ('p0'..'p11', one per named slot) then the treeKey ones (bSync, bType1, bType2). */
export function paramList(spec) {
  if (!spec) return [];
  const out = [];
  spec.pos.forEach((p, i) => { if (p) out.push({ key: `p${i}`, kind: 'pos', index: i, ...p }); });
  for (const k of ['bType1', 'bType2']) if (spec.keys[k]) out.push({ key: k, kind: 'enum', ...spec.keys[k] });
  if (spec.keys.bSync) out.push({ key: 'bSync', kind: 'bool', ...spec.keys.bSync });
  return out;
}

export { clampInt };

/** Stored double of integer value `v` in [min, max] (float32). */
export const encodeValue = (p, v) => f32((clampInt(v, p.min, p.max) - p.min) / (p.max - p.min));
/** Integer value of stored double `x`. */
export const decodeValue = (p, x) => (Number.isFinite(x) ? clampInt(p.min + Math.round(x * (p.max - p.min)), p.min, p.max) : p.def);

/**
 * The defaults a freshly picked type writes: { sync, t1, t2, x: stored doubles[12] }. `track` (0..15) seeds the Ducker source (a fresh pick listens
 * to its own track).
 */
export function defaultSlot(spec, track = 0) {
  const x = Array(POS_MAX).fill(0);
  spec.pos.forEach((p, i) => { if (p) x[i] = encodeValue(p, p.def); });
  return {
    sync: !!spec.keys.bSync?.def,
    t1: spec.id === 'FxType_Ducker' ? `SourceTrack${track + 1}` : (spec.keys.bType1?.def ?? 'FilterTypeOff'),
    t2: spec.keys.bType2?.def ?? 'FilterTypeOff',
    x,
  };
}

// ── routing ──────────────────────────────────────────────────────

const OUT_LISTS = Object.freeze({
  Master: ['AssignToNull', 'AssignTo34', 'AssignTo56', 'AssignTo78', ...[3, 4, 5, 6, 7, 8].map((n) => `AssignTo${n}`)], // M+6ch
  '4Assign': ['AssignTo12', 'AssignTo34', 'AssignTo56', 'AssignTo78', ...[1, 2, 3, 4, 5, 6, 7, 8].map((n) => `AssignTo${n}`)], // 8ch
});
export const ALL_OUTS = Object.freeze([...new Set([...OUT_LISTS.Master, ...OUT_LISTS['4Assign']])]);
export const outList = (assignMode) => OUT_LISTS[assignMode] || null;
export const outText = (v) => (v === 'AssignToNull' ? 'MAIN'
  : (/^AssignTo(\d)(\d)?$/.exec(v || '')
    ? (/^AssignTo(\d)(\d)$/.test(v) ? v.replace(/^AssignTo(\d)(\d)$/, '$1-$2') : v.replace('AssignTo', ''))
    : '--'));
export const modeText = (assignMode) => (assignMode === 'Master' ? 'M+6' : assignMode === '4Assign' ? '8CH' : '--');
/** The routing value `step` places after `current` in the mode's list (wraps); a value outside the list starts from its first entry. */
export function stepOut(assignMode, current, step) {
  const list = outList(assignMode);
  if (!list) return null;
  const at = list.indexOf(current);
  if (at < 0) return list[0];
  return list[(at + step + list.length) % list.length];
}

export const SEND_MAX = 127; // SendData.sendAmount 0..127

/**
 * Project master leaves (stock ProjectData, one set per project): the send return level, the master volume, the master soft limiter.
 * Ranges from unit data (0..127 seen; 100 is the common value). Meaning of the levels on the unit is UNVERIFIED: real live sets hold masterVolume 0
 * and sendTrackVolume 0 while their send FX are in use, so the preview treats 0 as "not set" (unity) for the return and never plays masterVolume
 * (the unit's MASTER knob is a front-panel control); bSoftLimitter plays as a soft limiter on the preview master.
 */
export const PROJECT_FX = Object.freeze([
  { leaf: 'sendTrackVolume', key: 'sendReturn', label: 'RETURN', kind: 'int', min: 0, max: 127, def: 100 },
  { leaf: 'masterVolume', key: 'masterVolume', label: 'MASTER', kind: 'int', min: 0, max: 127, def: 100 },
  { leaf: 'bSoftLimitter', key: 'softLimit', label: 'SOFT LIMIT', kind: 'bool', def: false },
]);
/** Send return gain the preview plays for a sendTrackVolume value (0 / missing = unity, see PROJECT_FX). */
export const sendReturnGain = (v) => (Number.isFinite(v) && v > 0 ? clampInt(v, 0, 127) / 100 : 1);
export const BUS_MODES = Object.freeze(['SEND', 'MASTER', 'BOTH']);
export const busModeOf = (fx) => (fx?.busBoth ? 'BOTH' : (fx?.effectMode === 'EffectModeMaster' ? 'MASTER' : 'SEND'));
export const busModeLeaf = (mode) => (mode === 'MASTER' ? 'EffectModeMaster' : 'EffectModeSend');

// ── reading a slot out of a node's variables ─────────────────────────────────

/**
 * Decodes one FX node. `get(name)` returns the node's variable `{ type, value }` or undefined (the reader and the tree layer each supply their own).
 * `kind` 'insert' | 'bus'; `child` = the Sp16BusFx variable getter of a bus slot (type read from it while the parent is Off).
 * Returns { exists, type, bypass, sync, t1, t2, x: stored doubles[12], names: pair names[6], values: integers[12] (null for an unnamed / unknown),
 * known, child }.
 */
export function decodeSlot(get, kind = 'insert', getChild = null) {
  let g = get;
  let child = false;
  const parentType = get ? get('effectType')?.value : undefined;
  if (kind === 'bus' && (parentType === undefined || parentType === 'Off') && getChild) { g = getChild; child = true; }
  if (!g) return { exists: false, type: 'Off', bypass: false, sync: false, t1: 'FilterTypeOff', t2: 'FilterTypeOff', x: Array(POS_MAX).fill(0),
    names: Array(6).fill('None'), values: Array(POS_MAX).fill(null), known: true, child: false };
  const effectType = g('effectType')?.value;
  const typeId = typeof effectType === 'string' ? effectType : 'Off';
  const params = g('params');
  const sp = g('sp16Params');
  const x = Array(POS_MAX).fill(0);
  const names = Array(6).fill('None');
  if (params?.type === 'array') {
    params.value.slice(0, 6).forEach((pair, i) => {
      const items = pair?.type === 'array' ? pair.value : [];
      if (items[0]?.type === 'string') names[i] = items[0].value;
      if (items[1]?.type === 'double') x[i] = items[1].value;
    });
  }
  if (sp?.type === 'array') sp.value.slice(0, 6).forEach((d, i) => { if (d?.type === 'double') x[6 + i] = d.value; });
  const spec = typeId === 'Off' ? null : fxSpec(typeId, child ? 'insert' : kind);
  const values = x.map((xv, i) => { const p = spec?.pos[i]; return p ? decodeValue(p, xv) : null; });
  return {
    exists: true, type: typeId, bypass: g('bBypass')?.value === true, sync: g('bSync')?.value === true,
    t1: g('bType1')?.value ?? 'FilterTypeOff', t2: g('bType2')?.value ?? 'FilterTypeOff', x, names, values, known: typeId === 'Off' || !!spec, child,
  };
}

/** The reader model of a scene's FX: `kid(parent, type)` finds a child container, `leaf(node, name)` a variable. Plain data (no tree objects). */
export function readSceneFx(scene, { kid, leaf, projectBoth = false, project = null }) {
  const routing = kid(scene, 'RoutingData');
  const slotOf = (node, kind, childNode) => decodeSlot(node ? (n) => leaf(node, n) : null, kind, childNode ? (n) => leaf(childNode, n) : null);
  const tracks = [];
  for (let t = 0; t < 16; t += 1) {
    const track = kid(scene, `TrackData${t}`);
    const send = kid(track, 'SendData');
    const slots = [0, 1, 2].map((s) => slotOf(kid(track, `InsertFx${s}`), 'insert', null));
    tracks.push({
      trackMode: leaf(track, 'trackMode')?.value,
      slots,
      sendAmount: leaf(send, 'sendAmount')?.value ?? 0,
      sendMode: leaf(send, 'sp16SendMode')?.value,
      out: leaf(kid(routing, `TrackRoutingData${t}`), 'assignableOutCh')?.value,
    });
  }
  const bus = (name) => { const node = kid(scene, name); return slotOf(node, 'bus', node ? kid(node, 'Sp16BusFx') : null); };
  return {
    assignMode: leaf(routing, 'assignMode')?.value, effectMode: leaf(routing, 'effectMode')?.value, busBoth: projectBoth,
    tracks, send: bus('SendFx'), master: bus('MasterFx'), project: project || {},
  };
}

// ── texts ────────────────────────────────────────────────────────────────────

const two = (n) => String(n).padStart(2, '0');
export const slotName = (slot) => (slot === 'send' ? 'SEND' : slot === 'master' ? 'MSTR' : `FX${slot + 1}`);
export const trackName = (t) => `TRK ${two(t + 1)}`;

/** Display text of integer value `v` of parameter `p`: scaled by `div`, plus the unit. */
export function valueText(p, v) {
  if (v === null || v === undefined || !p) return '--';
  if (p.fmt) return p.fmt(v);
  if (p.hz) return `${Math.round(20 * (1000 ** (v / 1000)))}HZ`;
  const scaled = p.div ? (v / p.div).toFixed(p.div >= 100 ? 2 : 1) : String(v);
  return `${scaled}${p.unit && p.unit !== 'dB' ? p.unit.toUpperCase() : (p.unit ? 'DB' : '')}`;
}

/** Short text of an enum string: `FilterTypeLowPass24` -> `LOWPASS24`, `SourceTrack3` -> `TRK3`, `CompressorKneeSoft` -> `SOFT`. */
export function enumText(v) {
  if (v === 'SourceTrackNone') return 'NONE';
  const src = /^SourceTrack(\d+)$/.exec(v || '');
  if (src) return `TRK${src[1]}`;
  return String(v ?? '').replace(/^(FilterType|FilterOrder|FilterPosition|CompressorKnee|LevelDetect)/,
    (m) => (m === 'FilterOrder' ? 'ORD' : '')).toUpperCase() || '--';
}

/** What the preview does with this type, for the FX page: 'APPROX' (a Web Audio approximation plays) or 'APPROX OFF' (passed through). */
export const approxText = (id, kind = 'insert') => {
  if (id === 'Off' || id === undefined) return '';
  return fxSpec(id, kind)?.approx && fxSpec(id, kind).approx !== 'off' ? 'APPROX' : 'APPROX OFF';
};

/** True when any track or bus slot of the scene holds an effect, a send or a routing the preview does not show as plain (the scene has FX data worth a tag). */
export function sceneHasFx(fx) {
  if (!fx) return false;
  const on = (s) => s && s.type !== 'Off';
  return on(fx.send) || on(fx.master) || fx.tracks.some((t) => t.slots.some(on) || t.sendAmount > 0);
}

/** One line for the LCD message area: what the FX page selection is and what it holds, with the spec range and whether the preview plays it. */
export function readoutText({ track, slotKey, slot, param, kind }) {
  const where = typeof slotKey === 'number' ? `${trackName(track)} ${slotName(slotKey)}` : slotName(slotKey);
  if (!slot || slot.type === 'Off') return `${where} OFF`;
  const label = slot.known ? typeLabel(slot.type, slot.child ? 'insert' : kind) : `${String(slot.type).slice(0, 12).toUpperCase()} (UNKNOWN)`;
  const flags = [slot.bypass ? 'BYPASSED' : '', slot.known ? approxText(slot.type, slot.child ? 'insert' : kind) : 'APPROX OFF',
    isEmberType(slot.type, kind) ? 'EMBER ONLY' : ''].filter(Boolean).join(' ');
  if (!param) return `${where} ${label} ${flags}`.trim();
  const detail = param.kind === 'pos'
    ? `${param.name} ${valueText(param, slot.values[param.index])} (${param.min} TO ${param.max})`
    : `${param.label} ${param.kind === 'bool' ? (slot.sync ? 'ON' : 'OFF') : enumText(param.key === 'bType1' ? slot.t1 : slot.t2)}`;
  return `${where} ${label} ${detail} ${flags}`.trim();
}
