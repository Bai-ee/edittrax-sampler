// SP-16 PREVIEW player: the FX rack. Per-track strips (insert FX + send tap), the SEND and MASTER bus units, the soft limit,
// and the Ducker sidechain buses (sp16-fx-play.js builds the nodes). Shares the player state (sp16-preview-player.js).

import { buildFxUnit, buildTrackStrip, busPlan, busSignature, trackSignature, setUnitsBpm, disposeUnit, sendReturnStage,
  softLimitUnit } from './sp16-fx-play.js';
import { lfoOf, lfoSignature } from './sp16-lfo.js';

export function createFxRack({ state, fxState }) {
  const later = (fn, ms) => { const t = setTimeout(fn, ms); if (t && typeof t.unref === 'function') t.unref(); };
  // an edit lets the delay / reverb tail ring out first; STOP cuts it (0.03 s)
  const dropNodes = (nodes, seconds = 8) => later(() => nodes.forEach((n) => { try { n.disconnect(); } catch { /* gone */ } }), seconds * 1000);
  const resetFx = () => { // detaches every strip and bus unit; the next hit rebuilds what its scene needs
    const old = [];
    const strips = [...fxState.strips.values()].map((e) => e.strip).filter(Boolean);
    for (const u of [fxState.sendUnit, fxState.masterUnit, fxState.softUnit]) if (u) {
      old.push(u.input, u.output);
      disposeUnit(u);
    }
    if (fxState.returnNode) old.push(fxState.returnNode);
    old.push(...fxState.keys.values());
    if (strips.length) later(() => strips.forEach((st) => st.disconnect()), 30);
    Object.assign(fxState,
      { strips: new Map(), sendUnit: null, masterUnit: null, softUnit: null, returnNode: null, sendIn: null, sig: '', gen: 0, ref: null, keys: new Map() });
    if (old.length) dropNodes(old, 0.03);
    if (state.ctx && state.master && state.hp) { try { state.master.disconnect(); state.master.connect(state.hp); } catch { /* closed */ } }
  };
  // The scene's bus effects (SEND unit fed by the track sends, MASTER unit before the filter section). Rebuilt only when their settings change.
  const syncBus = (scene, bpm) => {
    const fx = scene?.fx;
    fxState.ref = fx;
    const sig = busSignature(fx);
    if (!state.ctx || !state.master || !state.hp || sig === fxState.sig) return;
    fxState.sig = sig; fxState.gen += 1;
    const oldUnits = [fxState.sendUnit, fxState.masterUnit, fxState.softUnit].filter(Boolean);
    const old = [...oldUnits.flatMap((u) => [u.input, u.output]), ...(fxState.returnNode ? [fxState.returnNode] : [])];
    for (const u of oldUnits) disposeUnit(u, (state.ctx.currentTime || 0) + 8); // LFOs stop once the tail has rung out
    const plan = busPlan(fx);
    const keyOf = keyOfScene(scene);
    fxState.sendUnit = fx && plan.send ? buildFxUnit(state.ctx, fx.send, 'bus', { bpm, keyOf }) : null;
    fxState.masterUnit = fx && plan.master ? buildFxUnit(state.ctx, fx.master, 'bus', { bpm, keyOf }) : null;
    fxState.sendIn = fxState.sendUnit ? fxState.sendUnit.input : null;
    fxState.returnNode = fxState.sendUnit ? sendReturnStage(state.ctx, fx?.project) : null; // send return level (ProjectData.sendTrackVolume)
    if (fxState.returnNode) {
      fxState.sendUnit.output.connect(fxState.returnNode);
      fxState.returnNode.connect(state.master);
    } else if (fxState.sendUnit) fxState.sendUnit.output.connect(state.master);
    fxState.softUnit = softLimitUnit(state.ctx, fx?.project); // master SOFT LIMIT (ProjectData.bSoftLimitter), after the MASTER effect
    state.master.disconnect();
    const busTail = [fxState.masterUnit, fxState.softUnit].filter(Boolean);
    let from = state.master;
    for (const u of busTail) { from.connect(u.input); from = u.output; }
    from.connect(state.hp);
    if (old.length) dropNodes(old);
  };
  // Ducker sidechain: the bus a source track's voices also feed (made on demand when a Ducker asks for that track).
  const keyOfScene = (scene) => (t) => {
    const k = `${scene.slot}:${t}`;
    if (!fxState.keys.has(k) && state.ctx) fxState.keys.set(k, state.ctx.createGain());
    return fxState.keys.get(k) || null;
  };
  // `bpm` / `when`: the hit's tempo and audio time. Tempo-synced delays (strip or bus) are retimed to it from `when` on; a strip is never rebuilt for
  // a tempo change.
  const stripFor = (scene, track, bpm = 0, when = 0) => {
    if (scene.fx !== fxState.ref) syncBus(scene, bpm);
    if (bpm > 0) setUnitsBpm([fxState.sendUnit, fxState.masterUnit], bpm, when);
    const trackFx = scene.fx?.tracks?.[track];
    if (!trackFx || !state.ctx || !state.master) return null;
    const key = `${scene.slot}:${track}`;
    const lfo = lfoOf(scene, track);
    const sig = `${fxState.gen}#${trackSignature(trackFx)}#${lfoSignature(lfo)}`;
    const hit = fxState.strips.get(key);
    if (hit && hit.sig === sig) { if (bpm > 0 && hit.strip) hit.strip.setBpm(bpm, when); return hit.strip; }
    if (hit?.strip) later(() => hit.strip.disconnect(), 8000); // the old strip's tail rings out, then every node of it is freed
    const strip = buildTrackStrip(state.ctx, trackFx, { sendBus: fxState.sendIn, bpm, keyOf: keyOfScene(scene), lfo });
    if (strip) strip.output.connect(state.master);
    fxState.strips.set(key, { sig, strip });
    return strip;
  };
  return { later, resetFx, stripFor };
}
