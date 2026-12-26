// SP-16 preview, EMBER view: the MIXER and OUTPUT SETTING logic. Pure: columns, send steps, output steps and the mixer dock cells.
// Sends and outputs go through the FX ops (fx-send, fx-out); VOLUME and PAN through the track op (sp16-track-edit.js); the headphone / master levels
// stay read-only.
import {
  SEND_MAX, clampInt, outText, modeText, stepOut, outList, typeLabel,
} from './sp16-fx.js';
import { panLabel } from './sp16-preview-ui.js';
import { TRACKS } from './sp16-lcd-consts.js';
import { trackDock } from './sp16-ember-track.js';

const MIXER_TRACKS = TRACKS;
const PHONE_PER_PAGE = 8; // phone: BAR 1 / BAR 2 style pager shows tracks 1-8 / 9-16
const SEND_STEP = 4; // a drag tick moves the send by 4, SHIFT by 1

const isMidi = (t) => /midi|plugin/i.test(String(t?.trackMode ?? ''));

/** One column per track: number, send amount 0..127, output text, volume ratio, pan text, and whether it is a MIDI / PLUGIN track (no send, no output). */
export function mixerColumns(scene) {
  const fx = scene?.fx || null;
  return Array.from({ length: MIXER_TRACKS }, (_, i) => {
    const tfx = fx?.tracks?.[i] || null;
    const pad = scene?.tracks?.[i] || null;
    const midi = isMidi(tfx);
    const vol = Number.isFinite(pad?.volume) ? pad.volume : null;
    return {
      track: i,
      no: i + 1,
      hasFx: !!tfx,
      midi,
      send: tfx && !midi ? tfx.sendAmount || 0 : null,
      sendRatio: tfx && !midi ? (tfx.sendAmount || 0) / SEND_MAX : 0,
      out: tfx && !midi ? outText(tfx.out) : '--',
      level: vol === null ? 0 : Math.min(1, Math.max(0, vol / 127)),
      pan: pad ? panLabel(pad.pan) : '--',
      used: !!pad?.sample,
    };
  });
}

/** Which tracks a mixer page shows: all 16 on desktop, 8 per page on phone. */
export const pageTracks = (phone,
  page) => (phone ? Array.from({ length: PHONE_PER_PAGE }, (_, i) => page * PHONE_PER_PAGE + i) : Array.from({ length: MIXER_TRACKS }, (_, i) => i));

/** The send after `ticks` drag ticks (or dock steps). */
export const stepSendAmount = (amount, ticks, fine = false) => clampInt((amount || 0) + ticks * (fine ? 1 : SEND_STEP), 0, SEND_MAX);

export const sendOp = (scene, track, amount) => ({ op: 'fx-send', scene, track, amount: clampInt(amount, 0, SEND_MAX) });
export const outOp = (scene, track, out) => ({ op: 'fx-out', scene, track, out });

/** The next output assignment of a track after `delta` (null when the scene's assign mode is unknown). */
export const nextOut = (fx, track, delta) => stepOut(fx?.assignMode, fx?.tracks?.[track]?.out, delta);

/** Output rows for OUTPUT SETTING: one per track, text and whether the track can be assigned. */
export function outputRows(scene) {
  const fx = scene?.fx || null;
  return Array.from({ length: MIXER_TRACKS }, (_, i) => {
    const t = fx?.tracks?.[i] || null;
    return { track: i, no: i + 1, text: t && !isMidi(t) ? outText(t.out) : '--', editable: !!t && !isMidi(t) && !!outList(fx.assignMode) };
  });
}

/**
 * The MIXER dock: 3 track cells (VOLUME and PAN live through `onField` when `pad` is given, SEND AMOUNT live), then 3 bus cells (HEADPHONES, SEND,
 * MASTER: read-only;
 * SEND and MASTER show the bus effect type). `onSend(delta)` is called with +1 / -1 per turn.
 */
export function mixerDock({
  col, fx, shift = false, onSend, pad = null, onField = null,
}) {
  const [vol, pan] = pad && onField && !col?.midi ? trackDock({ page: 'home', pad, shift, onField }) : [null, null];
  const send = col && col.send !== null ? col.send : null;
  const bus = (s) => (s && s.type !== 'Off' ? typeLabel(s.type, s.child ? 'insert' : 'bus') : 'OFF');
  const cell = (id, label, text, extra = {}) => ({
    id, label, short: extra.short || label, text, ratio: null, lockable: false, turn: null, ...extra,
  });
  return [
    cell('volume', 'VOLUME', col && col.hasFx ? String(Math.round(col.level * 127)) : '--',
      { ratio: col ? col.level : null, lockable: true, turn: vol?.turn || null }),
    cell('pan', 'PAN', col ? col.pan : '--', { lockable: true, turn: pan?.turn || null }),
    cell('send-amount', 'SEND AMOUNT', send === null ? '--' : String(send), {
      short: 'SEND AMT', ratio: send === null ? null : send / SEND_MAX, lockable: true, turn: send !== null && onSend ? (d) => onSend(d, shift) : null,
    }),
    cell('headphones', 'HEADPHONES', '--', { short: 'HP' }),
    cell('send-bus', 'SEND', fx ? bus(fx.send) : '--'),
    cell('master-bus', 'MASTER', fx ? bus(fx.master) : '--'),
  ];
}

/** The OUTPUT SETTING dock: TRACK (selects), ASSIGN MODE (read-only), OUT ASSIGN (live), three dim cells. */
export function outputDock({ col, fx, onTrack, onOut }) {
  const cell = (id, label, text, turn = null, extra = {}) => ({
    id, label, short: extra.short || label, text, ratio: null, lockable: false, turn,
  });
  return [
    cell('track', 'TRACK', col ? String(col.no).padStart(2, '0') : '--', onTrack),
    cell('assign-mode', 'ASSIGN MODE', modeText(fx?.assignMode), null, { short: 'MODE' }),
    cell('out-assign', 'OUT ASSIGN', col ? col.out : '--', col && !col.midi && col.hasFx ? onOut : null, { short: 'OUT' }),
    cell('o4', '--', '--'), cell('o5', '--', '--'), cell('o6', '--', '--'),
  ];
}
