'use client';

// SP-16 preview, EMBER view: the sound pages' actions (FX1-FX3, MIXER, MASTER/SEND FX, OUTPUT SETTING). It holds only view state (mixer pager, picker page)
// and turns taps and knob turns into the FX ops of sp16-fx-edit.js through `push` (the pattern edit hook), so the player plays an edit on the next hit
// and SAVE writes it exactly as the classic FX page does. No effect runs here and nothing is written outside `push`.
import { useCallback, useMemo, useState } from 'react';
import {
  readoutText, trackName, outText, paramList,
} from '../sp16-fx';
import {
  whereOf, kindOfKey, specOfSlot, nextParamValue, paramOp, typeOp, bypassOp, busModeOps, nextBusMode, INSERT_PAGE_SLOT,
} from '../sp16-ember-fx';
import { projectStepOp, projectOsd } from '../sp16-fx-project';
import { sendOp, outOp, nextOut, stepSendAmount } from '../sp16-ember-mixer';
import { fieldText } from '../sp16-ember-track';
import { TRACK_FIELDS } from '../sp16-track-edit';
import { OSD_LONG_MS, OSD_NORMAL_MS } from '../sp16-lcd-consts';

const isMidiTrack = (t) => /midi|plugin/i.test(String(t?.trackMode ?? ''));

/** d: { scene, dispScene, selTrack, setSelTrack, push, osd, shift } */
export default function useEmberSound({
  scene, dispScene, selTrack, setSelTrack, push, osd, shift,
}) {
  const [mixerPage, setMixerPage] = useState(0); // phone only: 0 = tracks 1-8, 1 = tracks 9-16
  const [pickerPage, setPickerPage] = useState(0); // 0 = stock effects, 1 = EMBER16 effects
  const [busKey, setBusKey] = useState('send'); // the MASTER/SEND FX page edits this bus
  const fx = scene?.fx || null;

  const send = useCallback((op) => {
    try {
      push(op);
      return true;
    } catch (error) { osd(`NOT APPLIED: ${String(error?.message || error).toUpperCase().slice(0, 48)}`, OSD_LONG_MS); return false; }
  }, [push, osd]);
  const slotAt = useCallback((key,
    track = selTrack) => (key === 'send' ? fx?.send : key === 'master' ? fx?.master : fx?.tracks?.[track]?.slots?.[key]) || null, [fx, selTrack]);
  const guard = useCallback((key, track = selTrack) => {
    if (!fx) { osd('NO FX DATA IN THIS SCENE'); return false; }
    if (typeof key === 'number' && isMidiTrack(fx.tracks?.[track])) { osd('MIDI TRACK: NO FX HERE'); return false; }
    return true;
  }, [fx, osd, selTrack]);
  const say = useCallback((key, slot, param) => osd(readoutText({ track: selTrack, slotKey: key, slot, param, kind: kindOfKey(key) }), OSD_NORMAL_MS), [osd, selTrack]);

  const setType = useCallback((key, type) => {
    if (!guard(key)) return false;
    const ok = send(typeOp(whereOf(key, dispScene, selTrack), type));
    if (ok) osd(readoutText({ track: selTrack, slotKey: key, slot: { ...(slotAt(key) || {}), type, known: true, bypass: !!slotAt(key)?.bypass, child: false }, param: null, kind: kindOfKey(key) }), OSD_NORMAL_MS);
    return ok;
  }, [guard, send, dispScene, selTrack, osd, slotAt]);
  const toggleBypass = useCallback((key) => {
    const slot = slotAt(key);
    if (!guard(key) || !slot || slot.type === 'Off') return;
    send(bypassOp(whereOf(key, dispScene, selTrack), !slot.bypass));
  }, [guard, slotAt, send, dispScene, selTrack]);
  /** Turns one positional knob, or cycles an option (bool / enum): `delta` is +1 / -1. */
  const turnParam = useCallback((key, param, delta) => {
    const slot = slotAt(key);
    if (!guard(key) || !slot || !specOfSlot(slot, key)) return;
    const value = nextParamValue(param, slot, delta, shift);
    if (send(paramOp(whereOf(key, dispScene, selTrack), slot, param, value))) {
      const next = param.kind === 'pos' ? { ...slot, values: slot.values.map((v, i) => (i === param.index ? value : v)) }
        : { ...slot, sync: param.key === 'bSync' ? value : slot.sync, t1: param.key === 'bType1' ? value : slot.t1,
          t2: param.key === 'bType2' ? value : slot.t2 };
      say(key, next, param);
    }
  }, [slotAt, guard, shift, send, dispScene, selTrack, say]);
  const optionParams = useCallback((key) => {
    const spec = specOfSlot(slotAt(key), key);
    return spec ? paramList(spec).filter((p) => p.kind !== 'pos') : [];
  }, [slotAt]);

  const setBusMode = useCallback((mode) => {
    if (!fx) { osd('NO FX DATA IN THIS SCENE'); return; }
    busModeOps(fx, dispScene, mode).forEach(send);
    osd(`BUS FX ${mode}${mode === 'BOTH' ? ' (PROJECT, EMBER16 ONLY)' : ''}`, OSD_NORMAL_MS);
  }, [fx, dispScene, send, osd]);
  const cycleBusMode = useCallback((delta = 1) => { if (fx) setBusMode(nextBusMode(fx, delta)); else osd('NO FX DATA IN THIS SCENE'); }, [fx, setBusMode, osd]);
  const toggleBoth = useCallback(() => {
    if (!fx) { osd('NO FX DATA IN THIS SCENE'); return; }
    setBusMode(fx.busBoth ? (fx.effectMode === 'EffectModeMaster' ? 'MASTER' : 'SEND') : 'BOTH');
  }, [fx, setBusMode, osd]);

  const turnSend = useCallback((track, ticks) => {
    const t = fx?.tracks?.[track];
    if (!fx || !t) { osd('NO FX DATA IN THIS SCENE'); return; }
    if (isMidiTrack(t)) { osd('MIDI TRACK: NO SEND HERE'); return; }
    const amount = stepSendAmount(t.sendAmount, ticks, shift);
    if (amount !== (t.sendAmount || 0) && send(sendOp(dispScene, track, amount))) osd(`${trackName(track)} SEND ${amount} OF 127`, OSD_NORMAL_MS);
  }, [fx, shift, send, dispScene, osd]);
  const stepOutput = useCallback((track, delta) => {
    const t = fx?.tracks?.[track];
    if (!fx || !t) { osd('NO FX DATA IN THIS SCENE'); return; }
    if (isMidiTrack(t)) { osd('MIDI TRACK: NO OUT ASSIGN'); return; }
    const out = nextOut(fx, track, delta);
    if (!out) { osd('UNKNOWN ASSIGN MODE: OUT NOT EDITABLE'); return; }
    if (send(outOp(dispScene, track, out))) osd(`${trackName(track)} OUT ${outText(out)} (PREVIEW PLAYS MAIN ONLY)`, OSD_NORMAL_MS);
  }, [fx, send, dispScene, osd]);
  /** One project master setting (RETURN, MASTER, SOFT LIMIT): an fx-project op (sp16-fx-project.js). */
  const stepProject = useCallback((leaf, delta) => {
    if (!fx) { osd('NO FX DATA IN THIS SCENE'); return; }
    const op = projectStepOp(fx, leaf, delta, shift);
    if (op && send(op)) osd(projectOsd(leaf, op.value), OSD_NORMAL_MS);
  }, [fx, shift, send, osd]);
  const stepTrack = useCallback((delta) => setSelTrack((t) => Math.min(15, Math.max(0, t + delta))), [setSelTrack]);
  /** One track setting (volume, pan, PLAYBACK, AMP ENVELOPE, LFO): a 'trk' op of sp16-track-edit.js on the shown scene. */
  const setField = useCallback((field, value, track = selTrack) => {
    const pad = scene?.tracks?.[track];
    if (!pad || !TRACK_FIELDS[field]) { osd('NO TRACK DATA'); return false; }
    const ok = send({ op: 'trk', scene: dispScene, track, field, value });
    if (ok) {
      const g = field.startsWith('amp.') ? 'ampEnv' : field.startsWith('lfo.') ? 'lfo' : null;
      const k = field.replace(/^(amp|lfo)\./, '');
      const next = g ? { ...pad, [g]: { ...pad[g], [k]: value } } : { ...pad, [k]: value };
      osd(`${trackName(track)} ${field.replace(/^(amp|lfo)\./, '').replace(/([a-z])([A-Z])/g, '$1 $2').toUpperCase()} ${fieldText(next, field)}`, OSD_NORMAL_MS);
    }
    return ok;
  }, [scene, dispScene, selTrack, send, osd]);

  return useMemo(() => ({
    fx, mixerPage, setMixerPage, pickerPage, setPickerPage, busKey, setBusKey, slotAt, setType, toggleBypass, turnParam, optionParams,
      setBusMode, cycleBusMode, toggleBoth, turnSend, stepOutput, stepTrack, setField, stepProject, insertSlot: INSERT_PAGE_SLOT,
  }),
    [fx, mixerPage, pickerPage, busKey, slotAt, setType, toggleBypass, turnParam, optionParams, setBusMode, cycleBusMode, toggleBoth,
    turnSend, stepOutput, stepTrack, setField, stepProject]);
}
