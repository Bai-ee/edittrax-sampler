// Recording fake WebAudio + manual clock for driving createPreviewPlayer without real time.
//
// installFakeAudio() puts a fake AudioContext on globalThis.window and swaps the global setInterval / clearInterval /
// setTimeout / clearTimeout for virtual ones. The player resolves those globals at call time, so its 25 ms scheduler
// tick and its `later()` clean-up timers run only when the test calls advance(ms). ctx.currentTime follows the virtual
// clock (seconds = ms / 1000). Call restore() in `finally`.
//
// Every node and AudioParam call is recorded in order in `log` as { node, kind, op, args } (param calls use
// op `${param}.${method}`). Decoded buffers carry `label`: the text of the bytes loadBytes returned, so a source node
// can be traced back to its sample via labelBytes() / sourceLabel().
//
// Options beyond the defaults, each added for a test that needs it:
//   realTimers: true      leave setInterval / setTimeout real (the test waits on wall-clock ticks); advance() then moves nothing.
//   manualClock: true     ctx.currentTime is a plain writable number (starts at 0) that the test sets itself, instead of following advance().
//   resumeImpl(ctx)       replaces resume(); return the promise to hand back (it may reject or leave the state unchanged).
//   onSourceStart(n, a)   called inside every source start(...a), so a test can read playbackRate.value at that moment.
//   worklet: true         ctx.audioWorklet.addModule exists and globalThis.AudioWorkletNode is a recording fake (api.worklets).
//
// Nodes: gain, biquad, shaper, compressor, splitter, analyser, panner, buffer source, delay, convolver and oscillator.
//
// Limits: sources never end on their own (onended is not fired), an AudioParam's `value` starts at 0 and does not follow
// its automation (only direct writes change it), Date.now() stays real (the player's load-retry back-off reads it). Delay, convolver and oscillator nodes exist but do nothing (no echo, no impulse response, no waveform).

const PARAMS = ['gain', 'frequency', 'Q', 'pan', 'playbackRate', 'detune', 'delayTime', 'threshold', 'knee', 'ratio', 'attack', 'release'];

export function labelBytes(text) {
  return new TextEncoder().encode(text);
}

export function installFakeAudio({
  state = 'running', duration = 1, sampleRate = 44100, realTimers = false, manualClock = false, resumeImpl, onSourceStart, worklet = false,
} = {}) {
  const log = [];
  const contexts = [];
  const worklets = [];
  let nodeId = 0;
  let nowMs = 0;
  let timerId = 0;
  const timers = new Map(); // id -> { fn, due, every }

  const record = (node, op, args) => log.push({ node: node.id, kind: node.kind, op, args });

  function makeParam(owner, name) {
    const p = { value: 0 };
    for (const m of ['setValueAtTime', 'linearRampToValueAtTime', 'exponentialRampToValueAtTime', 'setTargetAtTime', 'cancelScheduledValues']) {
      p[m] = (...args) => { record(owner, `${name}.${m}`, args); };
    }
    return p;
  }

  function makeNode(ctx, kind) {
    nodeId += 1;
    const n = { id: nodeId, kind, connections: [] };
    for (const name of PARAMS) n[name] = makeParam(n, name);
    n.connect = (dest, ...rest) => { n.connections.push(dest); record(n, 'connect', [dest?.id ?? null, ...rest]); return dest; };
    n.disconnect = (...args) => { // no argument: every edge; a destination: only the edges to it
      if (!args.length) n.connections = [];
      else if (typeof args[0] === 'object') n.connections = n.connections.filter((d) => d !== args[0]); // an output index alone is not modelled
      record(n, 'disconnect', args.map((a) => a?.id ?? a));
    };
    n.start = (...args) => { record(n, 'start', args); if (n.kind === 'source') onSourceStart?.(n, args); };
    n.stop = (...args) => { record(n, 'stop', args); };
    n.getFloatTimeDomainData = (buf) => { buf.fill(0); };
    ctx.nodes.push(n);
    return n;
  }

  class FakeAudioContext {
    constructor() {
      this.state = state;
      this.sampleRate = sampleRate;
      this.nodes = [];
      this.closed = false;
      this.resumeCalls = 0;
      if (manualClock) Object.defineProperty(this, 'currentTime', { value: 0, writable: true, enumerable: true, configurable: true });
      if (worklet) this.audioWorklet = { addModule: async () => {} };
      this.destination = makeNode(this, 'destination');
      contexts.push(this);
    }

    get currentTime() { return nowMs / 1000; }

    resume() {
      this.resumeCalls += 1;
      if (resumeImpl) return resumeImpl(this);
      this.state = 'running';
      return Promise.resolve();
    }

    close() { this.closed = true; this.state = 'closed'; return Promise.resolve(); }

    createGain() { return makeNode(this, 'gain'); }

    createBiquadFilter() { return makeNode(this, 'biquad'); }

    createWaveShaper() { return makeNode(this, 'shaper'); }

    createDynamicsCompressor() { return makeNode(this, 'compressor'); }

    createChannelSplitter() { return makeNode(this, 'splitter'); }

    createAnalyser() { const n = makeNode(this, 'analyser'); n.fftSize = 0; return n; }

    createStereoPanner() { return makeNode(this, 'panner'); }

    createDelay() { return makeNode(this, 'delay'); }

    createConvolver() { return makeNode(this, 'convolver'); }

    createOscillator() { const n = makeNode(this, 'osc'); n.type = 'sine'; return n; }

    createBufferSource() { const n = makeNode(this, 'source'); n.buffer = null; n.onended = null; return n; }

    createBuffer(channels, length, rate) {
      const data = Array.from({ length: channels }, () => new Float32Array(length));
      return { numberOfChannels: channels, length, sampleRate: rate, duration: length / rate, getChannelData: (c) => data[c] };
    }

    async decodeAudioData(arrayBuffer) {
      const label = new TextDecoder().decode(new Uint8Array(arrayBuffer));
      const length = Math.round(duration * sampleRate);
      return { label, length, numberOfChannels: 1, sampleRate, duration, getChannelData: () => new Float32Array(length) };
    }
  }

  class FakeWorkletNode {
    constructor(ctx, name, opts) {
      this.name = name;
      this.opts = opts;
      this.port = { postMessage() {}, onmessage: null };
      this.parameters = new Map([['pitch', makeParam({ id: 0, kind: 'worklet' }, 'pitch')], ['detune', makeParam({ id: 0, kind: 'worklet' }, 'detune')]]);
      worklets.push(this);
    }

    connect() {}

    disconnect() {}
  }

  const saved = {
    AudioWorkletNode: globalThis.AudioWorkletNode,
    window: globalThis.window,
    setInterval: globalThis.setInterval,
    clearInterval: globalThis.clearInterval,
    setTimeout: globalThis.setTimeout,
    clearTimeout: globalThis.clearTimeout,
  };
  const addTimer = (fn, ms, every, args) => { timerId += 1; timers.set(timerId, { fn, args, due: nowMs + Math.max(0, ms || 0), every }); return timerId; };
  globalThis.window = { AudioContext: FakeAudioContext };
  if (worklet) globalThis.AudioWorkletNode = FakeWorkletNode;
  if (!realTimers) {
    globalThis.setInterval = (fn, ms, ...args) => addTimer(fn, ms, Math.max(1, ms || 0), args);
    globalThis.setTimeout = (fn, ms, ...args) => addTimer(fn, ms, 0, args);
    globalThis.clearInterval = (id) => { timers.delete(id); };
    globalThis.clearTimeout = (id) => { timers.delete(id); };
  }

  /** Moves the virtual clock forward `ms`, firing every due timer in time order (intervals re-arm). */
  function advance(ms) {
    const end = nowMs + ms;
    try {
      for (;;) {
        let next = null;
        for (const [id, t] of timers) if (t.due <= end && (!next || t.due < next[1].due || (t.due === next[1].due && id < next[0]))) next = [id, t];
        if (!next) break;
        const [id, t] = next;
        nowMs = t.due;
        if (t.every) t.due += t.every; else timers.delete(id);
        t.fn(...t.args);
      }
    } finally { nowMs = end; }
  }

  const ctx = () => contexts.at(-1) || null;
  const sources = () => (ctx()?.nodes || []).filter((n) => n.kind === 'source');
  /** Args of every `op` call (e.g. 'start', 'stop') on source nodes, in call order. */
  const sourceCalls = (op) => log.filter((e) => e.kind === 'source' && e.op === op).map((e) => e.args);
  const ops = (node, op) => log.filter((e) => e.node === node.id && (op === undefined || e.op === op));

  return {
    log,
    contexts,
    worklets,
    ctx,
    advance,
    now: () => nowMs / 1000,
    /** Live virtual timers: { intervals, timeouts }. */
    timerCount: () => {
      let intervals = 0;
      let timeouts = 0;
      for (const t of timers.values()) if (t.every) intervals += 1; else timeouts += 1;
      return { intervals, timeouts };
    },
    sources,
    sourceCalls,
    ops,
    /** The sample label of a source node (from its buffer). */
    sourceLabel: (node) => node.buffer?.label ?? null,
    restore() {
      timers.clear();
      for (const [k, v] of Object.entries(saved)) {
        if (v === undefined) delete globalThis[k]; else globalThis[k] = v;
      }
    },
  };
}

/** Lets pending promise callbacks run (decode, resume) without touching the virtual clock. */
export async function flush(rounds = 5) {
  for (let i = 0; i < rounds; i += 1) await Promise.resolve();
}
