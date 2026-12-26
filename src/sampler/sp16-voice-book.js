// Loop Studio — SP-16 PREVIEW voice book: the mono-per-track cut and choke-group bookkeeping.

/**
 * Mono-per-track voice book (the cut semantics of sp16-multitrack-sim): a new trigger on a track ends that track's
 * previous voice at the new trigger's time, unless it would already have ended. A choke group > 0 also cuts the
 * other tracks of the same group (see chokeGroupOf). `voice` is an opaque handle (a WebAudio node bundle in the driver).
 * trigger() returns the cuts to apply: [{ voice, at }].
 */
export function createVoiceTracks() {
  const live = new Map(); // track -> { voice, start, end, choke }
  return {
    trigger(track, time, durationSec, voice, choke = -1) {
      const cuts = [];
      for (const [t, v] of live) {
        const sameGroup = choke > 0 && v.choke === choke;
        if ((t === track || sameGroup) && v.end > time) cuts.push({ voice: v.voice, at: time });
        if (t === track || sameGroup) live.delete(t);
      }
      live.set(track, { voice, start: time, end: Number.isFinite(durationSec) ? time + durationSec : Infinity, choke });
      return cuts;
    },
    /** A HALF step restarted the envelope of the track's sounding `voice`: it now ends at `end`. */
    setEnd(track, voice, end) {
      const v = live.get(track);
      if (v && v.voice === voice) v.end = end;
    },
    /** The track's voice still sounding at `time`, or null (a HALF / PARAM step acts on it). */
    live(track, time) {
      const v = live.get(track);
      return v && v.start <= time && v.end > time ? v.voice : null;
    },
    /** Voices still sounding at `time` (for STOP). */
    all() { return [...live.values()].map((v) => v.voice); },
    clear() { live.clear(); },
  };
}
