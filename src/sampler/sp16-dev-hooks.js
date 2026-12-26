// SP-16 preview: the dev-only test seam. The e2e scripts read the preview through four window hooks; none exists in a production build.
//   __sp16PreviewOps    () => the pattern edit list (e2e-sp16-ember-fx saves it to scratch)
//   __sp16PreviewEdits  () => { ops, rootId, path, scene }: the session's edit list with its file (e2e-sp16-classic-samples saves it through the real save code)
//   __sp16PreviewLive   () => the player's live voices (e2e-sp16-ember-binding)
//   __sp16PreviewSched  [{ scene, pattern, step, arrRow, bpm, hits }]: what the sequencer scheduled, last 600 ticks (e2e-sp16-pattern-edit)
const HOOK_NAMES = {
  ops: '__sp16PreviewOps', edits: '__sp16PreviewEdits', live: '__sp16PreviewLive', sched: '__sp16PreviewSched',
};

// installDevHooks({ ops, edits, live }): sets the hooks named in the argument (any subset) on window.
export function installDevHooks(hooks) {
  if (process.env.NODE_ENV === 'production' || typeof window === 'undefined') return;
  for (const name of ['ops', 'edits', 'live']) if (hooks[name]) window[HOOK_NAMES[name]] = hooks[name];
}

// removeDevHooks(...names): deletes the named hooks ('ops' | 'edits' | 'live' | 'sched'); no names removes all four.
export function removeDevHooks(...names) {
  if (typeof window === 'undefined') return;
  for (const name of names.length ? names : Object.keys(HOOK_NAMES)) delete window[HOOK_NAMES[name]];
}

// The player's onSchedule callback in a dev build (null in production): appends every scheduled tick to window.__sp16PreviewSched.
export function devScheduleLogger() {
  if (process.env.NODE_ENV === 'production') return null;
  return (t) => {
    const log = window.__sp16PreviewSched || (window.__sp16PreviewSched = []);
    log.push({ scene: t.sceneSlot, pattern: t.patternIndex, step: t.step, arrRow: t.arrRow, bpm: t.bpm, hits: t.events.map((e) => [e.trackIndex, e.stepIndex, e.pitch ?? null, e.slice?.startFrame ?? null]) });
    if (log.length > 600) log.splice(0, log.length - 600);
  };
}
