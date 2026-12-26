// SP-16 preview: the state and actions of the EMBER page FX: which track / slot / parameter the page shows, and the ops its keys push.
// The ops (sp16-fx-edit.js) go through the pattern edit hook, so the player plays an edit on the next hit and SAVE TO VIRTUAL writes it.
import { useCallback, useState } from 'react';
import {
  fxSpec, paramList, typeList, stepOut, outText, busModeOf, BUS_MODES, clampInt, readoutText,
} from './sp16-fx.js';
import { syncStepValue } from './sp16-fx-sync.js';
import { OSD_LONG_MS, OSD_NORMAL_MS } from './sp16-lcd-consts';

const FX_SLOT_KEYS = [0, 1, 2, 'send', 'master'];
const isMidiTrack = (t) => /midi|plugin/i.test(String(t?.trackMode ?? ''));
const FX_FINE_RATIO = 50; // a coarse value step is 1/50 of the range, SHIFT steps by 1

/**
 * @param {object} o
 * @param {object|null} o.scene the shown scene (reader model: `fx`)
 * @param {number} o.dispScene its stored index
 * @param {number} o.track the selected track 0..15
 * @param {(t:number)=>void} o.setTrack
 * @param {(op:object)=>void} o.push pushes one op onto the edit list (throws BAD_EDIT for a bad op)
 * @param {(text:string, ms?:number)=>void} o.osd
 * @param {boolean} o.shift fine steps
 */
export default function useSp16FxPage({
  scene, dispScene, track, setTrack, push, osd, shift,
}) {
  const [view, setView] = useState('slots'); // 'slots' | 'mix'
  const [slotKey, setSlotKey] = useState(0);
  const [paramKey, setParamKey] = useState(null);
  const fx = scene?.fx || null;
  const trackFx = fx?.tracks?.[track] || null;
  const kind = typeof slotKey === 'number' ? 'insert' : 'bus';
  const slot = slotKey === 'send' ? fx?.send : slotKey === 'master' ? fx?.master : trackFx?.slots?.[slotKey];
  const spec = slot && slot.type !== 'Off' ? fxSpec(slot.type, slot.child ? 'insert' : kind) : null;
  const params = paramList(spec);
  const param = params.find((p) => p.key === paramKey) || params[0] || null;
  const where = typeof slotKey === 'number' ? { scene: dispScene, track, slot: slotKey } : { scene: dispScene, bus: slotKey };
  const midiTrack = isMidiTrack(trackFx); // the track's type, whatever slot is shown: a MIDI / PLUGIN track has no FX, SEND or OUT ASSIGN
  const midi = typeof slotKey === 'number' && midiTrack;
  const ready = !!fx && !midi;

  const say = useCallback((s, k,
    p) => osd(readoutText({ track, slotKey: k, slot: s, param: p, kind: typeof k === 'number' ? 'insert' : 'bus' }), OSD_NORMAL_MS), [osd, track]);
  const send = useCallback((op) => {
    try {
      push(op);
      return true;
    } catch (error) { osd(`NOT APPLIED: ${String(error?.message || error).toUpperCase().slice(0, 48)}`, OSD_LONG_MS); return false; }
  }, [push, osd]);
  const guard = useCallback(() => {
    if (!fx) { osd('NO FX DATA IN THIS SCENE'); return false; }
    if (midi) { osd('MIDI TRACK: NO FX HERE'); return false; }
    return true;
  }, [fx, midi, osd]);

  const stepTrack = useCallback((d) => { const t = clampInt(track + d, 0, 15); if (t !== track) setTrack(t); }, [track, setTrack]);
  const stepSlot = useCallback((d) => {
    const next = FX_SLOT_KEYS[(FX_SLOT_KEYS.indexOf(slotKey) + d + FX_SLOT_KEYS.length) % FX_SLOT_KEYS.length];
    setSlotKey(next); setParamKey(null);
    const s = next === 'send' ? fx?.send : next === 'master' ? fx?.master : trackFx?.slots?.[next];
    if (fx) say(s, next, null);
  }, [slotKey, fx, trackFx, say]);
  const stepType = useCallback((d) => {
    if (!guard()) return;
    const list = typeList(kind);
    const at = Math.max(0, list.indexOf(slot?.type ?? 'Off'));
    const type = list[(at + d + list.length) % list.length];
    if (send({ op: 'fx-type', ...where, type })) { setParamKey(null); osd(readoutText({ track, slotKey, slot: { ...(slot || {}), type, known: true, bypass: !!slot?.bypass, child: false }, param: null, kind }), OSD_NORMAL_MS); }
  }, [guard, kind, slot, send, where, track, slotKey, osd]);
  const toggleBypass = useCallback(() => {
    if (!guard() || !slot || slot.type === 'Off') return;
    send({ op: 'fx-bypass', ...where, on: !slot.bypass });
  }, [guard, slot, send, where]);
  const stepParam = useCallback((d) => {
    if (!params.length) return;
    const at = Math.max(0, params.findIndex((p) => p.key === param?.key));
    const next = params[(at + d + params.length) % params.length];
    setParamKey(next.key);
    say(slot, slotKey, next);
  }, [params, param, slot, slotKey, say]);
  const stepValue = useCallback((d) => {
    if (!guard() || !slot || !param) return;
    let value;
    if (param.kind === 'bool') value = !slot.sync;
    else if (param.kind === 'enum') {
      const cur = param.key === 'bType1' ? slot.t1 : slot.t2;
      const at = Math.max(0, param.values.indexOf(cur));
      value = param.values[(at + d + param.values.length) % param.values.length];
    } else if ((value = syncStepValue(param, slot, d)) === null) { // SYNC ON TIME / RATE: one note value per step
      const cur = Number.isFinite(slot.values[param.index]) ? slot.values[param.index] : param.def;
      const coarse = Math.max(1, Math.round((param.max - param.min) / FX_FINE_RATIO));
      value = clampInt(cur + d * (shift ? 1 : coarse), param.min, param.max);
    }
    if (send({ op: 'fx-param', ...where, type: slot.type, param: param.key, value })) {
      const next = param.kind === 'pos' ? { ...slot, values: slot.values.map((v, i) => (i === param.index ? value : v)) } : { ...slot,
        sync: param.key === 'bSync' ? value : slot.sync, t1: param.key === 'bType1' ? value : slot.t1, t2: param.key === 'bType2' ? value : slot.t2 };
      say(next, slotKey, param);
    }
  }, [guard, slot, param, shift, send, where, slotKey, say]);

  const stepSend = useCallback((d) => {
    if (!fx || midiTrack) { osd(fx ? 'MIDI TRACK: NO SEND HERE' : 'NO FX DATA IN THIS SCENE'); return; }
    const amount = clampInt((trackFx.sendAmount || 0) + d * (shift ? 1 : 8), 0, 127);
    if (send({ op: 'fx-send', scene: dispScene, track, amount })) osd(`${`TRK ${String(track + 1).padStart(2, '0')}`} SEND ${amount} OF 127`, OSD_NORMAL_MS);
  }, [fx, midiTrack, trackFx, shift, send, dispScene, track, osd]);
  const stepOutput = useCallback((d) => {
    if (!fx || midiTrack) { osd(fx ? 'MIDI TRACK: NO OUT ASSIGN' : 'NO FX DATA IN THIS SCENE'); return; }
    const next = stepOut(fx.assignMode, trackFx.out, d);
    if (!next) { osd('UNKNOWN ASSIGN MODE: OUT NOT EDITABLE'); return; }
    if (send({ op: 'fx-out', scene: dispScene, track, out: next })) osd(`TRK ${String(track + 1).padStart(2, '0')} OUT ${outText(next)} (PREVIEW PLAYS MAIN ONLY)`, OSD_NORMAL_MS);
  }, [fx, midiTrack, trackFx, send, dispScene, track, osd]);
  const stepBus = useCallback((d) => {
    if (!fx) { osd('NO FX DATA IN THIS SCENE'); return; }
    const cur = BUS_MODES.indexOf(busModeOf(fx));
    const mode = BUS_MODES[(cur + d + BUS_MODES.length) % BUS_MODES.length];
    if (mode === 'BOTH') send({ op: 'fx-bus-both', on: true });
    else { send({ op: 'fx-bus-mode', scene: dispScene, mode }); if (fx.busBoth) send({ op: 'fx-bus-both', on: false }); }
    osd(`BUS FX ${mode}${mode === 'BOTH' ? ' (PROJECT, EMBER16 ONLY)' : ''}`, OSD_NORMAL_MS);
  }, [fx, send, dispScene, osd]);

  const toggleView = useCallback(() => setView((v) => (v === 'slots' ? 'mix' : 'slots')), []);
  return {
    view, toggleView, slotKey, slot, kind, param, params, trackFx, fx, ready, midi, midiTrack, stepTrack, stepSlot, stepType, toggleBypass,
      stepParam, stepValue, stepSend, stepOutput, stepBus,
  };
}
