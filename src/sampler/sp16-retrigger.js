// SP-16 preview: RETRIGGER (manual, SEQUENCE page: RETRIGGER CNT = how many times a trigger repeats over a short period, default 1;
// RETRIGGER SPD = the repeat speed). Pure: the decode and a small queue the player's scheduler drains. No DOM, no Web Audio.
//
// DECODE (INFERRED from the value distribution of 270 real projects, 1.4 M locked steps; not measured on the unit):
//  - Track default SequencerData.retriggerSpeed is packed (1 << 16) | d with d in {1, 2, 3, 4, 6, 8, 12, 16} (0x10008 = the template
//    default). Read as a note value of 1/d BEAT: quarter, 8th, 8th triplet, 16th, 16th triplet, 32nd, 32nd triplet, 64th, the usual
//    note-repeat list. A division of a STEP instead would give 1/64..1/256 notes, triplets of a step and a 7.8 ms "roll" at 120 BPM, which
//    does not fit a musical list. The manual's "default 1/4 (step)" reads as 1/4 beat = one step; the stored template default is 1/8.
//  - The step lock (id 0xC) holds an INDEX: only 0, 2 and 4 occur, 2 on almost every locked step. Indexing the list from fast to slow
//    [16, 12, 8, 6, 4, 3, 2, 1] makes the lock default (2) the same 1/8 as the track default; 0 (no division) cannot be a raw divisor.
//  - The step lock id 0xB is the count (1..16 seen; the track default goes to 60, which then rolls until the track's next trigger).
//  - A step lock replaces the track value (a parameter lock); the count includes the step's own trigger (1 = no repeat).
//  - The next FULL trigger of the track (and STOP) ends a roll that is still running. A scene change does not (its hits ring on like the old
//    scene's one-shots), except on a looping pad: its loop fades at the scene boundary, so its roll ends there.

const RETRIG_DIVISIONS = Object.freeze([1, 2, 3, 4, 6, 8, 12, 16]);
/** Step lock index -> beat division (fast to slow). INFERRED. */
const RETRIG_LOCK_DIVISIONS = Object.freeze([16, 12, 8, 6, 4, 3, 2, 1]);
export const RETRIG_DEFAULT_DIVISION = 8;
const RETRIG_MAX_COUNT = 64;

const int = (v) => (Number.isInteger(v) ? v : undefined);

/** Track default speed (packed) -> beat division; the default 8 when the value is not one of the known packings. */
export function trackDivision(packed) {
  const v = int(packed);
  if (v === undefined) return RETRIG_DEFAULT_DIVISION;
  const d = v & 0xffff;
  return (v >>> 16) === 1 && RETRIG_DIVISIONS.includes(d) ? d : RETRIG_DEFAULT_DIVISION;
}

/** Step lock speed index -> beat division; the default for an index out of range. */
export const lockDivision = (index) => RETRIG_LOCK_DIVISIONS[int(index)] ?? RETRIG_DEFAULT_DIVISION;

/**
 * The repeats of one FULL trigger: { count, interval } (count includes the trigger itself; interval in seconds at `bpm`), or null when the
 * step plays once. The step's count / speed locks win over the track's SequencerData.
 */
export function retrigPlan(pad, ev, bpm) {
  const count = Math.min(RETRIG_MAX_COUNT, int(ev?.retrigCount) ?? int(pad?.seq?.retriggerCount) ?? 1);
  if (!(count > 1) || !(bpm > 0)) return null;
  const div = int(ev?.retrigSpeed) !== undefined ? lockDivision(ev.retrigSpeed) : trackDivision(pad?.seq?.retriggerSpeed);
  return { count, interval: 60 / bpm / div };
}

/**
 * Rolls waiting to be scheduled. add() starts one after a trigger at `at`; cancel(track, from) ends the track's roll from that time;
 * take(until, now) returns every repeat before `until` in time order (repeats already in the past are skipped), each
 * { track, at, ev, scene, bpm }.
 */
export function createRetrigQueue() {
  const rolls = new Map(); // track -> { next, left, interval, ev, scene, bpm }
  return {
    add(track, at, plan, ev, scene, bpm) {
      if (!plan || plan.count < 2) { rolls.delete(track); return; }
      rolls.set(track, { next: at + plan.interval, left: plan.count - 1, interval: plan.interval, ev: { ...ev, retrigRepeat: true }, scene, bpm });
    },
    /** Ends the track's roll at `from`: repeats before it still play, none at or after it. */
    cancel(track, from = -Infinity) {
      const r = rolls.get(track);
      if (!r) return;
      r.left = Math.min(r.left, Math.max(0, Math.ceil((from - r.next) / r.interval - 1e-9)));
      if (r.left <= 0) rolls.delete(track);
    },
    clear() { rolls.clear(); },
    /** Ends every roll for which `fn(roll, track)` is true. */
    dropWhere(fn) { for (const [track, r] of rolls) if (fn(r, track)) rolls.delete(track); },
    size() { return rolls.size; },
    take(until, now = -Infinity) {
      const out = [];
      for (const [track, r] of rolls) {
        while (r.left > 0 && r.next < until) {
          if (r.next >= now) out.push({ track, at: r.next, ev: r.ev, scene: r.scene, bpm: r.bpm });
          r.next += r.interval; r.left -= 1;
        }
        if (r.left <= 0) rolls.delete(track);
      }
      return out.sort((a, b) => a.at - b.at);
    },
  };
}
