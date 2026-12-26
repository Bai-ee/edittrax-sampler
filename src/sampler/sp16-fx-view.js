// Loop Studio: the FX edit view layer (layer 2): the reader's `scene.fx` with the ops laid over it.

import { busModeLeaf } from './sp16-fx.js';
import { isFxOp, isSceneless, applySlotOp } from './sp16-fx-ops.js';

const slotOps = (ops, scene) => ops.filter((o) => isFxOp(o) && !isSceneless(o) && o.scene === scene);

/** `fx` (a reader scene's FX model) with the FX ops of scene `slot` laid over it. The same object comes back when no op applies. */
export function fxWithOps(fx, ops, slot) {
  if (!fx) return fx;
  const mine = slotOps(ops, slot);
  const both = ops.findLast((o) => o.op === 'fx-bus-both');
  const proj = ops.filter((o) => o.op === 'fx-project' && fx.project?.[o.key] !== o.value);
  if (!mine.length && !proj.length && (!both || both.on === !!fx.busBoth)) return fx;
  let next = { ...fx, tracks: [...fx.tracks] };
  if (both) next.busBoth = both.on;
  if (proj.length) next.project = proj.reduce((acc, o) => ({ ...acc, [o.key]: o.value }), { ...(fx.project || {}) });
  const putTrack = (t, patch) => { next.tracks[t] = { ...next.tracks[t], ...patch }; };
  for (const op of mine) {
    if (op.op === 'fx-bus-mode') { next.effectMode = busModeLeaf(op.mode); continue; }
    if (op.op === 'fx-send') { putTrack(op.track, { sendAmount: op.amount }); continue; }
    if (op.op === 'fx-out') { putTrack(op.track, { out: op.out }); continue; }
    if (op.bus) {
      const cur = next[op.bus];
      const upd = applySlotOp(cur, op, 'bus', 0);
      if (upd) next[op.bus] = upd;
      continue;
    }
    const tr = next.tracks[op.track];
    const upd = applySlotOp(tr.slots[op.slot], op, 'insert', op.track);
    if (upd && upd !== tr.slots[op.slot]) putTrack(op.track, { slots: tr.slots.map((s, i) => (i === op.slot ? upd : s)) });
  }
  return next;
}
