// SP-16 preview transport keys (useSp16TransportKeys): PLAY while a resume is still waiting on the audio context, STOP in the short
// window between the arrangement's last step and its 'ended' event. Fake player, no audio.
import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { renderHook } from './fixtures/hook-runner.js';
import './fixtures/resolve-extensionless.mjs';

// The hook file imports KNOB_DEFAULTS from Sp16Knob.jsx (JSX: Node cannot load it); the keys under test never read it.
register('data:text/javascript,' + encodeURIComponent(`
export async function resolve(specifier, context, next) {
  if (specifier === './Sp16Knob') return { url: 'data:text/javascript,export const KNOB_DEFAULTS = { mainOut: 0.8 };', shortCircuit: true };
  return next(specifier, context);
}`));
const { useSp16TransportKeys } = await import('../useSp16Transport.js');

const noop = () => {};
function keys(player, phase) {
  const calls = [];
  const box = (v) => ({ current: v });
  const p = new Proxy(player, { get: (t, k) => (k in t ? (...a) => { calls.push(k); return t[k](...a); } : undefined) });
  const params = {
    playerRef: box(p), playingRef: box(phase === 'playing'), pausedRef: box(phase === 'paused'), setPlaying: noop, projectRef: box({}),
    loadBusyRef: box(false), pendingPlayRef: box(false), transportRef: box({ phase, tails: false }), arr: false, selScene: 0, selPattern: 0,
    startPlayRef: box(null), previewPausedRef: box(false), setPaused: noop, stepTickRef: box(null), setMeta: noop, paintHead: noop, setArr: noop,
    peekRef: box(null), voxRef: box(null), osd: (m) => calls.push(`osd:${m}`),
  };
  const h = renderHook((q) => useSp16TransportKeys(q), params);
  return { press: (k) => h.result.pressTransport(k), calls, params };
}

test('PLAY pressed again while a resume waits on the audio context keeps resuming (no soft stop, position kept)', async () => {
  let paused = true;
  const player = {
    isPlaying: () => true, isPaused: () => paused,
    pause: () => false, // already paused: the resume has not landed yet
    resume: () => new Promise(noop), // ctx.resume() still pending
    stopSoft: () => { paused = false; }, stop: noop, play: async () => true,
    prime: () => Promise.resolve(true), // the second PLAY is a user gesture: it resumes the context again (iOS needs that)
  };
  const { press, calls, params } = keys(player, 'paused');
  press('play'); // resume
  press('play'); // while the resume is pending
  assert.ok(!calls.includes('stopSoft') && !calls.includes('stop'), `the second PLAY stopped the transport: ${calls.join(', ')}`);
  assert.equal(params.transportRef.current.phase, 'playing');
  assert.equal(params.playingRef.current, true);
  assert.deepEqual(calls.slice(calls.indexOf('pause')), ['pause', 'isPaused', 'prime'], 'the second PLAY primes the context inside its gesture');
});

test('STOP between the arrangement\'s last step and its ended event is the soft first STOP, not ALL OFF', async () => {
  const player = {
    isPlaying: () => false, isPaused: () => false, isEnding: () => true, // last step scheduled, 'ended' not delivered yet
    pause: () => false, resume: async () => false, stopSoft: noop, stop: noop, play: async () => true,
  };
  const { press, calls, params } = keys(player, 'playing');
  press('stop');
  assert.deepEqual(calls.filter((c) => c === 'stopSoft' || c === 'stop' || c.startsWith('osd:')), ['stopSoft']);
  assert.deepEqual(params.transportRef.current, { phase: 'stopped', tails: true }, 'a second STOP is ALL OFF');
});
