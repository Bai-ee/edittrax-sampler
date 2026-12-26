// SP-16 preview: the stylesheet of the SLICE mode strip. Injected by the CLASSIC and EMBER LCDs.
export const SLICE_STRIP_CSS = `
#sp16-slice-strip{position:relative;overflow:hidden;display:flex;align-items:stretch;gap:8px;min-width:0;height:100%;padding:4px 8px;box-sizing:border-box;background:#1c1e22;border:1px solid #3a3d44}
#sp16-slice-strip-readout{flex:none;display:flex;flex-direction:column;justify-content:center;gap:2px;min-width:64px;font-variant-numeric:tabular-nums}
#sp16-slice-strip-label{font-size:7px;font-weight:700;letter-spacing:.1em;color:#8d9099}
#sp16-slice-strip-number{font-size:12px;font-weight:700;color:#ffd24a;white-space:nowrap}
#sp16-slice-strip-page{font-size:7px;font-weight:700;letter-spacing:.06em;color:#c9cbd1;white-space:nowrap}
#sp16-slice-strip-wave-box{position:relative;flex:1 1 0;min-width:0}
#sp16-slice-strip-wave{position:absolute;inset:0;width:100%;height:100%;display:block}
#sp16-ember-dock-middle{grid-column:span 3;min-width:0;min-height:0;height:100%;overflow:hidden;border-right:1px solid #2b2d32}
#sp16-ember-dock-middle #sp16-slice-strip{border:0}
#sp16-preview-slice-row{position:absolute;left:6px;right:6px;top:13px;height:36px}
#sp16-preview-unit[data-layout="phone"] #sp16-preview-slice-row{position:relative;left:auto;right:auto;top:auto;height:36px;margin-top:2px}
#sp16-slice-strip[data-layout="phone"] #sp16-slice-strip-number{font-size:13px}
#sp16-slice-strip[data-layout="phone"] #sp16-slice-strip-page,#sp16-slice-strip[data-layout="phone"] #sp16-slice-strip-label{font-size:8px}
`;
