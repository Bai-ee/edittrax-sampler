// SP-16 preview: the M.TMP (keep pitch) time-stretch processor, as AudioWorklet source text (registered from a Blob by sp16-stretch.js).
// Plain text on purpose: a bundler cannot rewrite it, and the tests run the same text with small stand-ins for the worklet globals.
//
// Algorithm: WSOLA (waveform-similarity overlap-add), our own code, no libraries.
//  - Grains of N frames (about 23 ms) with a Hann window, synthesis hop Hs = N / 2, so the windows sum to exactly 1.
//  - Grain k is read from the source at nominal position offset + k * Hs * tempo (tempo = source frames per output frame), moved by up to
//    +-Hs / 2 to the spot that best matches the natural continuation of grain k - 1 (normalised cross-correlation on the mono sum,
//    coarse then fine). That alignment is what keeps drums from flamming and vocals from phasing.
//  - PITCH: a grain reads the source at `pitch` frames per output frame (linear interpolation), so the pitch moves while the time base
//    (tempo) does not. When tempo == pitch the grains line up exactly and the output is the plain resampled source.
//  - Grain 0 has no fade-in, so the voice starts on its exact first source frame at its exact start frame: no latency, no softened attack.
//  - Start / stop are sample accurate (absolute context frames); the slice window (offset .. end) and the loop (loopStart .. loopEnd) are
//    in source frames of the AudioBuffer (context rate).
// Messages: processorOptions { id, channels? (sent once per buffer), startFrame, offset, end, loop, loopStart, loopEnd, tempo, pitch }
// or { drop: id } (frees a buffer). port <- { stop: frame }. port -> 'ended' once.
// AudioParams (k-rate): pitch (ratio, x the base pitch), detune (cents, the track LFO's pitch target).

export const STRETCH_PROCESSOR = 'sp16-mtmp-stretch';

export const STRETCH_WORKLET_SRC = String.raw`
const STORE = globalThis.__sp16StretchStore || (globalThis.__sp16StretchStore = new Map());
class Sp16Stretch extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [
      { name: 'pitch', defaultValue: 1, minValue: 0.0625, maxValue: 16, automationRate: 'k-rate' },
      { name: 'detune', defaultValue: 0, minValue: -4800, maxValue: 4800, automationRate: 'k-rate' },
    ];
  }
  constructor(opts) {
    super();
    const o = (opts && opts.processorOptions) || {};
    this.done = false;
    this.endedSent = false;
    if (o.drop !== undefined) { STORE.delete(o.drop); this.done = true; return; }
    if (o.channels) STORE.set(o.id, o.channels);
    this.src = STORE.get(o.id) || null;
    const sr = sampleRate;
    this.N = sr > 64000 ? 2048 : 1024;
    this.Hs = this.N >> 1;
    this.D = this.Hs >> 1;
    this.win = new Float32Array(this.N);
    for (let i = 0; i < this.N; i += 1) this.win[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / this.N);
    this.startFrame = o.startFrame || 0;
    this.stopFrame = Infinity;
    this.offset = o.offset || 0;
    this.end = o.end || 0;
    this.loop = !!o.loop && o.loopEnd > o.loopStart;
    this.loopStart = o.loopStart || 0;
    this.loopEnd = o.loopEnd || 0;
    this.tempo = o.tempo > 0 ? o.tempo : 1;
    this.basePitch = o.pitch > 0 ? o.pitch : 1;
    const nch = this.src ? this.src.length : 1;
    this.acc = [];
    for (let c = 0; c < nch; c += 1) this.acc.push(new Float32Array(this.N));
    this.ref = new Float32Array(this.Hs);
    this.k = 0;
    this.avail = 0;
    this.prevStart = this.offset;
    this.prevPitch = this.basePitch;
    this.port.onmessage = (e) => { const m = e.data || {}; if (Number.isFinite(m.stop)) this.stopFrame = Math.min(this.stopFrame, m.stop); };
  }
  // Source frame index -> wrapped index, or -1 when outside the playable data.
  at(x) {
    if (this.loop && x >= this.loopEnd) x = this.loopStart + ((x - this.loopStart) % (this.loopEnd - this.loopStart));
    else if (!this.loop && x >= this.end) return -1;
    return x < 0 ? -1 : x;
  }
  read(ch, x) {
    const p = this.at(x);
    if (p < 0) return 0;
    const i = Math.floor(p);
    const f = p - i;
    const a = ch[i] || 0;
    if (f === 0) return a;
    let j = i + 1;
    if (this.loop && j >= this.loopEnd) j = this.loopStart;
    else if (!this.loop && j >= this.end) return a * (1 - f);
    return a + ((ch[j] || 0) - a) * f;
  }
  mono(x) {
    const p = this.at(x);
    if (p < 0) return 0;
    const i = Math.floor(p);
    const s = this.src;
    return s.length > 1 ? (s[0][i] || 0) + (s[1][i] || 0) : (s[0][i] || 0);
  }
  // Similarity of the candidate grain start x (read at stride pitch) to the reference continuation, every 'step' frames.
  score(x, pitch, step) {
    let dot = 0; let en = 1e-9;
    const ref = this.ref;
    for (let i = 0; i < ref.length; i += step) { const v = this.mono(x + i * pitch); dot += v * ref[i]; en += v * v; }
    return dot / Math.sqrt(en);
  }
  grainStart(pitch) {
    if (this.k === 0) return this.offset;
    const nominal = this.offset + this.k * this.Hs * this.tempo;
    const natural = this.prevStart + this.Hs * this.prevPitch;
    if (Math.abs(natural - nominal) < 1e-6) return natural; // tempo == pitch: the grains already line up
    for (let i = 0; i < this.Hs; i += 1) this.ref[i] = this.mono(natural + i * pitch);
    let best = nominal; let bestS = -Infinity;
    for (let d = -this.D; d <= this.D; d += 8) { const s = this.score(nominal + d, pitch, 4); if (s > bestS) { bestS = s; best = nominal + d; } }
    const c = best;
    for (let d = -7; d <= 7; d += 1) { if (!d) continue; const s = this.score(c + d, pitch, 2); if (s > bestS) { bestS = s; best = c + d; } }
    return best;
  }
  grain(pitch) {
    const N = this.N; const Hs = this.Hs;
    if (this.k > 0) for (const a of this.acc) { a.copyWithin(0, Hs); a.fill(0, N - Hs); }
    let start = this.grainStart(pitch);
    const first = this.k === 0;
    // Pitch 1: whole-frame grain starts (under one frame of time drift, never heard) let a grain inside the data copy without interpolation.
    if (pitch === 1 && !first) start = Math.round(start);
    const direct = pitch === 1 && start === Math.floor(start) && start >= 0 && (this.loop ? start + N < this.loopEnd : start + N <= this.end);
    for (let c = 0; c < this.acc.length; c += 1) {
      const ch = this.src[c]; const a = this.acc[c]; const w = this.win;
      if (direct) { for (let i = 0; i < N; i += 1) a[i] += (ch[start + i] || 0) * (first && i < Hs ? 1 : w[i]); continue; }
      for (let i = 0; i < N; i += 1) a[i] += this.read(ch, start + i * pitch) * (first && i < Hs ? 1 : w[i]);
    }
    this.prevStart = start; this.prevPitch = pitch;
    this.k += 1;
    this.avail = Hs;
  }
  finished() {
    if (this.loop) return false;
    return this.offset + (this.k - 1) * this.Hs * this.tempo >= this.end && this.prevStart >= this.end;
  }
  close() { if (!this.endedSent) { this.endedSent = true; this.port.postMessage('ended'); } return false; }
  process(inputs, outputs, params) {
    if (this.done) return false;
    const out = outputs[0];
    if (!this.src) return this.close();
    const f0 = currentFrame;
    const n = out[0].length;
    if (f0 >= this.stopFrame) return this.close();
    let i = Math.max(0, Math.min(n, this.startFrame - f0));
    if (i >= n) return true;
    const pitch = Math.min(16, Math.max(0.0625, this.basePitch * params.pitch[0] * Math.pow(2, params.detune[0] / 1200)));
    const stopAt = Math.min(n, this.stopFrame - f0);
    while (i < stopAt) {
      if (this.avail === 0) { if (this.k > 0 && this.finished()) return this.close(); this.grain(pitch); }
      const from = this.Hs - this.avail;
      const take = Math.min(this.avail, stopAt - i);
      for (let c = 0; c < out.length; c += 1) {
        const a = this.acc[Math.min(c, this.acc.length - 1)];
        out[c].set(a.subarray(from, from + take), i);
      }
      this.avail -= take; i += take;
    }
    if (stopAt < n) return this.close();
    return true;
  }
}
registerProcessor('sp16-mtmp-stretch', Sp16Stretch);
`;
