// Test helper: a recording mock AudioContext with every node the SP-16 FX builders may use, and a stable text dump of the graph it built
// (node kinds in creation order, their param values, curve checksums, buffer sizes and links). Used by the FX regression snapshot and the FX type tests.

const PARAMS = ['gain', 'frequency', 'detune', 'Q', 'pan', 'delayTime', 'threshold', 'knee', 'ratio', 'attack', 'release', 'offset', 'playbackRate'];

export function recParam(name) {
  const p = { name, value: 0, events: [] };
  p.setValueAtTime = (v, t) => { p.events.push(['set', v, t]); p.value = v; return p; };
  p.linearRampToValueAtTime = (v, t) => { p.events.push(['lin', v, t]); return p; };
  p.exponentialRampToValueAtTime = (v, t) => { p.events.push(['exp', v, t]); return p; };
  p.setTargetAtTime = (v, t, c) => { p.events.push(['target', v, t, c]); return p; };
  p.cancelScheduledValues = () => p;
  return p;
}

/** A mock context. `rich` = false drops the optional nodes (delay, convolver, oscillator, merger, compressor ...) to test the pass-through fallbacks. */
export function fxMockCtx({ rich = true, sampleRate = 44100 } = {}) {
  const made = [];
  const node = (kind, extra = {}) => {
    const n = { kind, links: [], connect(to) { this.links.push(to); return to; }, disconnect() { this.links = []; }, start() { this.started = true; }, stop() {}, getFloatTimeDomainData() {} };
    for (const k of PARAMS) n[k] = recParam(k);
    Object.assign(n, extra);
    made.push(n);
    return n;
  };
  const ctx = {
    sampleRate, currentTime: 0, state: 'running', made,
    createGain: () => node('gain'), createBiquadFilter: () => node('biquad', { type: 'lowpass' }), createWaveShaper: () => node('shaper'), createStereoPanner: () => node('pan'),
    createChannelSplitter: () => node('split'), createAnalyser: () => node('analyser', { fftSize: 0 }), createBufferSource: () => node('source'),
    resume: async () => {}, close() {},
    async decodeAudioData() { return { length: 100, numberOfChannels: 1, sampleRate, duration: 100 / sampleRate, getChannelData: () => new Float32Array(100) }; },
  };
  ctx.destination = node('dest');
  if (rich) {
    ctx.createDynamicsCompressor = () => node('limiter');
    ctx.createDelay = (max) => node('delay', { maxDelayTime: max });
    ctx.createConvolver = () => node('convolver');
    ctx.createBuffer = (ch, len, sr) => { const data = Array.from({ length: ch }, () => new Float32Array(len)); return { numberOfChannels: ch, length: len, sampleRate: sr, getChannelData: (c) => data[c] }; };
    ctx.createOscillator = () => node('osc', { type: 'sine', setPeriodicWave(w) { this.wave = w; this.type = 'custom'; } });
    ctx.createConstantSource = () => node('const');
    ctx.createChannelMerger = () => node('merge');
    ctx.createPeriodicWave = (real, imag) => ({ real: Array.from(real), imag: Array.from(imag) });
  }
  return ctx;
}

const checksum = (arr) => { let s = 0; for (let i = 0; i < arr.length; i += 1) s = (s + arr[i] * (i % 97 + 1)) % 1e9; return Math.round(s * 1e4) / 1e4; };
const r = (v) => (typeof v === 'number' ? Math.round(v * 1e9) / 1e9 : v);

/** The nodes of `made` from index `from` as plain data (links point at node indices, or `index.param` for an AudioParam). */
export function dumpGraph(made, from = 0) {
  const list = made.slice(from);
  const idx = new Map(list.map((n, i) => [n, i]));
  const paramOwner = new Map();
  list.forEach((n, i) => { for (const k of PARAMS) paramOwner.set(n[k], `${i}.${k}`); });
  return list.map((n) => {
    const out = { kind: n.kind };
    if (n.type !== undefined) out.type = n.type;
    for (const k of PARAMS) if (n[k] && (n[k].value !== 0 || n[k].events.length)) out[k] = n[k].events.length ? [r(n[k].value), n[k].events.map((e) => e.map(r))] : r(n[k].value);
    if (n.curve) out.curve = [n.curve.length, checksum(n.curve)];
    if (n.buffer) out.buffer = [n.buffer.length, n.buffer.numberOfChannels];
    if (n.maxDelayTime !== undefined) out.max = n.maxDelayTime;
    out.links = n.links.map((t) => (idx.has(t) ? idx.get(t) : (paramOwner.get(t) ?? 'ext')));
    return out;
  });
}
