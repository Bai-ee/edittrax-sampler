// Loop Studio — SP-16 PREVIEW: the "pause the main transport once, hand it back on a user stop" rule shared by PEEK and VOX.
//
// pause() calls pauseMain() only when this session has not paused it already; the session counts as paused only when pauseMain() returned
// true (the main transport was playing). resumeIfPaused() resumes once and forgets. forget() drops the claim without resuming.

export function createMainPauseSession({ pauseMain, resumeMain }) {
  let pausedMain = false;
  return {
    pause() {
      if (!pausedMain) { try { pausedMain = !!pauseMain(); } catch { pausedMain = false; } }
    },
    resumeIfPaused() {
      if (pausedMain) { pausedMain = false; try { resumeMain(); } catch { /* main view gone */ } }
    },
    forget() { pausedMain = false; },
  };
}
