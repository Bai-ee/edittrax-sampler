import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { readSp16File as readNew } from '../sp16-project-reader.js';
import { buildProject } from './fixtures/ember-project-builder.js';

// What the reader returned before the pattern/arrangement codec moved, saved as JSON (fixtures/sp16-reader-v0-output.json), one entry per input
// below, keyed by the file name passed to the reader. The key `$undefined` stands for a field the reader left unset, which JSON cannot hold.
const unfreeze = (v) => {
  if (Array.isArray(v)) return v.map(unfreeze);
  if (v && typeof v === 'object') {
    const tag = Object.keys(v).find((k) => k.startsWith('$'));
    if (tag === '$undefined') return undefined;
    if (tag) throw new Error(`frozen reader output: unsupported tag ${tag} (only $undefined is supported)`);
    return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, unfreeze(x)]));
  }
  return v;
};
const frozenOutput = unfreeze(JSON.parse(fs.readFileSync(new URL('./fixtures/sp16-reader-v0-output.json', import.meta.url), 'utf8')));
const frozen = (name) => {
  assert.ok(frozenOutput[name], `no frozen output for ${name}`);
  return frozenOutput[name];
};

// Fields the reader gained after the codec move (full step words, long patterns, mute memory, amp envelope; the scene's FX data;
// instrument, SequencerData, LfoData, the other step locks and the trigger type).
// Everything else must equal the frozen v0 reader.
function withoutNewFields(result) {
  const out = { ...result, scenes: result.scenes.map(({ fx, ...sc }) => ({
    ...sc,
    tracks: sc.tracks.map(({
      ampEnv, instrument, seq, lfo, ...pad
    }) => pad),
    patterns: sc.patterns.map(({
      realLength, extEvents, appMutes, appSolos, ...pat
    }) => ({
      ...pat,
      events: pat.events.map(({
        velocity, prob, pitch, hold, stepOffset, retrigCount, retrigSpeed, volume, pan, send, trig, trigFlags, ...ev
      }) => ev),
    })),
  })) };
  return out;
}

// Intended change: the 'velocity' and 'envelope' notEmulated labels went away when the player started applying them.
function withoutPlayedLabels(result) {
  return { ...result, scenes: result.scenes.map((sc) => ({ ...sc, tracks: sc.tracks.map((pad) => ({ ...pad, notEmulated: pad.notEmulated.filter((n) => n !== 'velocity' && n !== 'envelope') })) })) };
}

// Intended change (bug 8): strings are now decoded as UTF-8, as the format stores them; the v0 reader decoded latin-1, so the
// frozen JSON holds 'cafÃ©.wav' for the UTF-8 bytes of 'café.wav'. The fixture stays as frozen; a frozen string whose characters are all
// bytes forming valid UTF-8 is compared as that UTF-8 text. ASCII strings are unchanged.
const UTF8 = new TextDecoder('utf-8', { fatal: true });
function withUtf8Strings(v) {
  if (typeof v === 'string') {
    if (!/[\x80-\xff]/.test(v) || /[^\x00-\xff]/.test(v)) return v;
    try { return UTF8.decode(Uint8Array.from(v, (c) => c.charCodeAt(0))); } catch { return v; }
  }
  if (Array.isArray(v)) return v.map(withUtf8Strings);
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, withUtf8Strings(x)]));
  return v;
}

async function same(bytes, name, old = frozen(name)) {
  const raw = await readNew(bytes, name);
  const a = withUtf8Strings(withoutPlayedLabels(old));
  const b = withoutNewFields(raw);
  assert.deepEqual(b, a, `${name}: new reader output differs from the frozen v0 reader`);
  return raw;
}

const demo = () => buildProject({
  scenes: [
    { name: 'Alpha', pads: { 0: { url: '$Int0/%Tmp/kick.wav', frames: 44100, volume: 101, pan: -3, pitch: 12, loop: true, stretch: 'MT' }, 1: { url: '$Int0/%Smp/lib/hat.wav', frames: 500, nGrids: 4, triggerMode: 'Gate', fx: 'FxType_InsertDelay' }, 2: { url: '$Ext0/%Smp/card.wav', frames: 9, mute: true }, 3: { url: '$Int0/%Smp/café.wav', env: { attackNorm: 0.2, releaseNorm: 0.1, bVelocityEffective: true } } },
      patterns: [{ index: 0, length: 16, steps: [{ track: 0, step: 0 }, { track: 1, step: 8 }], trackMutes: [3], trackSolos: [5] }, { index: 2, length: 64, steps: [{ track: 4, step: 63 }] }] },
    { name: '', bpm: 90 },
  ],
  arrangement: [{ sceneIndex: 0, patternIndex: 0, repeats: 2, bpm: 0 }, { sceneIndex: 1, patternIndex: 0, repeats: 1, bpm: 120 }],
});

test('parity: synthetic project (wrapped) reads identically', async () => {
  const r = await same(await demo(), 'Song.prj');
  assert.equal(r.scenes.length, 2);
  assert.deepEqual(r.warnings, []);
});

test('parity: synthetic project (bare tree) reads identically', async () => {
  const r = await same(await buildProject({ wrap: false, scenes: [{ name: 'x' }] }), 'Bare.prj');
  assert.equal(r.scenes.length, 1);
});

test('parity: sparse and corrupt inputs', async () => {
  await same(await buildProject({ scenes: [] }), 'empty.prj');
  // Unreadable input: same empty result; only the wording of the warning may differ.
  for (const [bytes, name] of [[new Uint8Array(0), 'a.prj'], [new TextEncoder().encode('vltrgzipnot-zlib'), 'c.prj']]) {
    const [a, b] = [frozen(name), await readNew(bytes, name)];
    assert.deepEqual({ ...withoutNewFields(b), warnings: [] }, { ...withoutPlayedLabels(a), warnings: [] });
    assert.ok(a.warnings.length >= 1 && b.warnings.length >= 1);
  }
});

// Private specimens (real project, oracle and T1 files) are never in the repo: SP16_PRIVATE_FIXTURE = a .prj file or a directory of them.
// Each specimen needs the v0 reader's output saved beside it as `<file>.reader-v0.json` (same format as the fixture above, one entry under the file name).
// The v0 reader is in git history at cc3f831f:app/dashboard/studio/loop/__tests__/fixtures/sp16-project-reader-v0.js. To regenerate the committed JSON or a
// sidecar, check that file out (with the modules it imports) to a scratch dir and write its output with undefined replaced by { "$undefined": true }; no other tag is supported.
const PRIVATE = process.env.SP16_PRIVATE_FIXTURE;
function privateFiles() {
  if (!PRIVATE || !fs.existsSync(PRIVATE)) return [];
  if (fs.statSync(PRIVATE).isFile()) return [PRIVATE];
  return fs.readdirSync(PRIVATE).filter((f) => /\.(prj|tpkg)$/i.test(f)).map((f) => path.join(PRIVATE, f));
}
test('parity: private fixtures (skips when SP16_PRIVATE_FIXTURE is unset)', { skip: privateFiles().length === 0 }, async (t) => {
  for (const file of privateFiles()) {
    const name = path.basename(file);
    if (!fs.existsSync(`${file}.reader-v0.json`)) {
      t.skip(`missing ${file}.reader-v0.json (v0 reader output for this specimen; see the recipe above)`);
      return;
    }
    const saved = unfreeze(JSON.parse(fs.readFileSync(`${file}.reader-v0.json`, 'utf8')));
    await same(new Uint8Array(fs.readFileSync(file)), name, saved[name]);
  }
});
