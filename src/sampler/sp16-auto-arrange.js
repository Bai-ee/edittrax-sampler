// SP-16 PREVIEW "AUTO ARR": arrangement rows built from one scene's patterns. Pure and deterministic per seed.
//
// METHOD
//  1. Per pattern: bars = length/16, active tracks, density (events/step), kick/bass presence (role via the pad sample name;
//     'drums'/'full' count as kick). energy = 0.5*active + 0.3*density + 0.2*bass (each normalised to the scene max).
//  2. Class: break = no kick or density < 35% of the densest; the rest ranked by energy -> intro (lowest 20%), groove, build, peak (top 25%).
//     One kick pattern = groove; two = groove + peak.
//  3. Form (weights in 8-bar units, scaled to `bars`): intro 2, groove 3, build 1, peak 3, break 2, peak2 3, outro 2 (= 128 bars).
//     Fewer than 7 units keep sections in PRIORITY order. Empty classes fall back along FALLBACK.
//  4. A pattern never plays more than 16 bars in a row unless it is the only pattern; same-class patterns rotate, the seed picks the
//     rotation. Rows split at maxRepeats (default 4, the largest repeat count seen on a device). The total is nudged to an 8-bar boundary.
import { padRole } from './sp16-auto-tweak.js';

const FORM = [['intro', 2], ['groove', 3], ['build', 1], ['peak', 3], ['break', 2], ['peak', 3], ['outro', 2]];
const PRIORITY = [3, 1, 0, 6, 4, 2, 5]; // form indices kept first when units < 7
const POOL_OF = { outro: 'intro' };
const FALLBACK = {
  intro: ['intro', 'groove', 'break', 'build', 'peak'], groove: ['groove', 'build', 'intro', 'peak', 'break'],
  build: ['build', 'groove', 'peak', 'intro', 'break'], peak: ['peak', 'build', 'groove', 'intro', 'break'],
  break: ['break', 'intro', 'groove', 'build', 'peak'],
};
const MAX_RUN_BARS = 16;
const KICKISH = new Set(['kick', 'drums', 'full']);
const BASSISH = new Set(['bass', 'sub']);

function mulberry(seed) {
  let a = (Math.imul((Number(seed) || 0) >>> 0 ^ 0x9e3779b9, 0x85ebca6b) >>> 0) || 1;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0; let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** [{ index, bars, active, density, kick, bass, energy, cls }] for the patterns that have events. */
export function measurePatterns(scene) {
  const roles = (scene?.tracks || []).map((p) => (p?.sample ? padRole(p) : null));
  const list = [];
  for (const p of scene?.patterns || []) {
    const ev = p.events || [];
    if (!ev.length) continue;
    const len = Number.isFinite(p.length) && p.length > 0 ? p.length : Math.max(16, Math.max(...ev.map((e) => e.stepIndex)) + 1);
    const act = new Set(ev.map((e) => e.trackIndex));
    list.push({
      index: p.index, bars: len / 16, active: act.size, density: ev.length / len,
      kick: [...act].some((t) => KICKISH.has(roles[t])), bass: [...act].some((t) => BASSISH.has(roles[t])),
    });
  }
  const mx = (k) => Math.max(1e-9, ...list.map((x) => x[k]));
  const [ma, md] = [mx('active'), mx('density')];
  for (const x of list) x.energy = 0.5 * (x.active / ma) + 0.3 * (x.density / md) + (x.bass ? 0.2 : 0);
  const kicks = list.filter((x) => x.kick && x.density >= 0.35 * md).sort((a, b) => a.energy - b.energy || a.index - b.index);
  for (const x of list) x.cls = 'break';
  const n = kicks.length;
  kicks.forEach((x, i) => {
    if (n === 1) x.cls = 'groove';
    else if (n === 2) x.cls = i ? 'peak' : 'groove';
    else { const f = i / (n - 1); x.cls = f < 0.2 ? 'intro' : f < 0.5 ? 'groove' : f < 0.75 ? 'build' : 'peak'; }
  });
  return list;
}

function sectionUnits(units) {
  if (units < FORM.length) {
    const keep = new Set(PRIORITY.slice(0, Math.max(1, units)));
    return FORM.map((f, i) => (keep.has(i) ? [f[0], 1] : null)).filter(Boolean);
  }
  const total = FORM.reduce((s, f) => s + f[1], 0);
  const raw = FORM.map((f) => (f[1] * units) / total);
  const got = raw.map((r) => Math.max(1, Math.floor(r)));
  let left = units - got.reduce((s, g) => s + g, 0);
  const order = raw.map((r, i) => [r - Math.floor(r), i]).sort((a, b) => b[0] - a[0] || a[1] - b[1]);
  for (let k = 0; left > 0; k = (k + 1) % order.length, left -= 1) got[order[k][1]] += 1;
  for (let k = got.length - 1; left < 0 && k >= 0; k -= 1) while (left < 0 && got[k] > 1) { got[k] -= 1; left += 1; }
  return FORM.map((f, i) => [f[0], got[i]]);
}

export function autoArrangeScene(scene, { bars = 128, seed = 1, maxRepeats = 4 } = {}) {
  const pats = measurePatterns(scene);
  if (!pats.length) return [];
  const slot = scene.slot ?? 0;
  const rnd = mulberry(seed);
  const byClass = (c) => pats.filter((p) => p.cls === c);
  const rotate = (arr) => { if (arr.length < 2) return arr.slice(); const k = Math.floor(rnd() * arr.length); return [...arr.slice(k), ...arr.slice(0, k)]; };
  const pools = {};
  for (const c of ['intro', 'groove', 'build', 'peak', 'break']) pools[c] = rotate(byClass(c));
  const sections = sectionUnits(Math.max(1, Math.round(bars / 8)));
  const placed = []; // [{ pat, repeats, section }]
  const cursor = {};
  const single = pats.length === 1;
  sections.forEach(([name, units], si) => {
    const cls = POOL_OF[name] || name;
    const secBars = units * 8;
    const chain = FALLBACK[cls];
    let cand = chain.flatMap((c) => pools[c]).filter((p, i, a) => a.indexOf(p) === i);
    const primary = pools[cls].length ? pools[cls] : cand.slice(0, 1);
    cand = primary.length >= 2 || secBars <= MAX_RUN_BARS ? primary : cand.filter((p) => cls === 'break' || cls === 'intro' || p.cls !== 'break');
    if (!cand.length) cand = primary;
    let remaining = secBars;
    while (remaining > 0.01) {
      const k = cursor[si + cls] || 0;
      let pat = cand[k % cand.length];
      const prev = placed[placed.length - 1]?.pat;
      if (cand.length > 1 && prev === pat) pat = cand[(k + 1) % cand.length];
      cursor[si + cls] = k + 1;
      const chunk = single || cand.length < 2 ? remaining : Math.min(remaining, MAX_RUN_BARS);
      const reps = Math.max(1, Math.round(chunk / pat.bars));
      placed.push({ pat, repeats: reps, section: name });
      remaining -= reps * pat.bars;
    }
  });
  // nudge the total onto an 8-bar boundary (add/remove repeats on the last rows first)
  const total = () => placed.reduce((s, r) => s + r.repeats * r.pat.bars, 0);
  const off = (t) => Math.abs(Math.round(t * 16) / 16 % 8);
  if (off(total()) > 1e-6) {
    outer: for (let d = 1; d <= 8; d += 1) {
      for (const dir of [1, -1]) for (let i = placed.length - 1; i >= 0; i -= 1) {
        const r = placed[i]; if (r.repeats + dir * d < 1) continue;
        r.repeats += dir * d;
        if (off(total()) < 1e-6) break outer;
        r.repeats -= dir * d;
      }
    }
  }
  const rows = [];
  for (const r of placed) {
    let left = r.repeats;
    while (left > 0) { const c = Math.min(left, maxRepeats); rows.push({ scene: slot, pattern: r.pat.index, repeats: c, bpm: 0 }); left -= c; }
  }
  return rows;
}

/** Short LCD summary per section: [{ section, startBar, bars, text }]. Sections are runs of rows of one pattern class (first = INTRO, last = OUTRO when sparse). */
export function describeArrangement(rows, scene) {
  const info = new Map(measurePatterns(scene).map((p) => [p.index, p]));
  const runs = [];
  let bar = 0;
  for (const r of rows || []) {
    const p = info.get(r.pattern);
    const b = (p?.bars ?? 1) * r.repeats;
    const cls = p?.cls || 'groove';
    const last = runs[runs.length - 1];
    if (last && last.cls === cls) { last.bars += b; last.patterns.add(r.pattern); } else runs.push({ cls, startBar: bar, bars: b, patterns: new Set([r.pattern]) });
    bar += b;
  }
  return runs.map((s, i) => {
    let section = s.cls;
    if (runs.length > 1 && i === 0 && s.cls !== 'peak') section = 'intro';
    else if (runs.length > 1 && i === runs.length - 1 && s.cls !== 'peak' && s.cls !== 'build') section = 'outro';
    return { section, startBar: s.startBar, bars: s.bars, text: `${section.toUpperCase()} ${s.startBar + 1}-${s.startBar + s.bars} P${[...s.patterns].map((x) => x + 1).join('/')}` };
  });
}

/** Per arrangement row, the section it sits in: [{ section, text, first }] (`first`: the row opens its section). Same section runs as describeArrangement. */
export function rowSections(rows, scene) {
  const secs = describeArrangement(rows, scene);
  const info = new Map(measurePatterns(scene).map((p) => [p.index, p]));
  let bar = 0;
  return (rows || []).map((r) => {
    const at = bar + 1e-6;
    const sec = secs.find((s) => at >= s.startBar && at < s.startBar + s.bars) || null;
    const out = { section: sec ? sec.section.toUpperCase() : '', text: sec ? sec.text : '', first: !!sec && Math.abs(bar - sec.startBar) < 1e-6 };
    bar += (info.get(r.pattern)?.bars ?? 1) * r.repeats;
    return out;
  });
}
