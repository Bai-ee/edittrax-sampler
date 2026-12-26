// SP-16 preview, EMBER view: layout of the track pages (PLAYBACK, AMP ENVELOPE, LFO). Same rings, buttons and spacing as the FX page (ember-sound-css.js);
// only the page's own containers are placed here.
export const EMBER_TRACK_CSS = `
#sp16-ember-track-head-row{flex:none;display:flex;align-items:center;gap:12px;min-width:0;height:28px;padding:0 12px;border:1px solid #484b52;border-radius:2px;background:#1c1e22}
#sp16-ember-track-head-row .sp16-ember-track-head-ico{width:16px;height:16px;color:var(--track,#e9eaee)}
#sp16-ember-track-options .sp16-ember-fx-btn{display:inline-flex;align-items:center;gap:4px}
.sp16-ember-track-option-ico{width:12px;height:12px}
#sp16-ember-track-head-title{flex:none;font-size:11px;font-weight:700;letter-spacing:.06em;color:#f1f2f4}
#sp16-ember-track-head-sample{flex:1 1 0;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:8px;font-weight:700;letter-spacing:.06em;color:#8d9099;text-align:right}
#sp16-ember-track-rings{flex:1 1 0;min-height:0;display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:8px;align-items:center}
#sp16-ember-track-options{flex:none;display:flex;flex-wrap:wrap;align-items:center;gap:8px;min-height:20px}
#sp16-ember-track-notes{flex:none;min-height:12px;font-size:7px;font-weight:700;letter-spacing:.06em;line-height:12px;white-space:normal;color:#ffd24a}
#sp16-ember-screen[data-layout="phone"] #sp16-ember-track-rings{grid-template-columns:repeat(3,minmax(0,1fr));flex:none;gap:12px}
#sp16-ember-screen[data-layout="phone"] #sp16-ember-track-head-title{font-size:12px}
`;
