'use client';

// SP-16 preview, desktop layout: the top row (output and filter knobs, ACTIVE) and the USB cluster (USB STOP, WAKE UP, power-switch block).
import { memo } from 'react';
import { Knob, KNOB_DEFAULTS } from './Sp16Knob';
import { SR_ONLY } from './sp16-lcd-consts';
import {
  LAYOUT, boxStyle, fmtHz, lowPassHz, highPassHz,
} from './sp16-preview-ui';

function Sp16TopRow({
  setKnob, osd, overLed, fxOn, toggleFx, usb, usbStop, usbWake,
}) {
  return (
    <>
      {/* ── top row: output + filter knobs ── */}
      <div id="sp16-preview-top-row">
        <Knob id="sp16-preview-knob-main-out" box={LAYOUT.mainOut} label="MAIN OUT" labelAbove value={KNOB_DEFAULTS.mainOut}
          def={KNOB_DEFAULTS.mainOut} onChange={(v) => setKnob('mainOut', v)} onOsd={(t) => osd(`MAIN OUT ${t}`)} />
        {/* ONE frame holds LOW PASS and HIGH PASS: titles sit in the top border, a divider splits the two */}
        <div
          id="sp16-preview-filter-frame" className="sp16-group"
          style={{
            ...boxStyle(LAYOUT.filterFrame), '--lx': `${LAYOUT.filterFrame.lowX}%`, '--hx': `${LAYOUT.filterFrame.highX}%`,
              '--dx': `${LAYOUT.filterFrame.divX}%`,
          }}
          data-section="sp16-filter-frame"
        >
          <span id="sp16-preview-low-pass-title" className="sp16-cap sp16-group-title" data-side="low">LOW PASS</span>
          <span id="sp16-preview-high-pass-title" className="sp16-cap sp16-group-title" data-side="high">HIGH PASS</span>
          <span id="sp16-preview-filter-divider" aria-hidden="true" />
        </div>
        <Knob id="sp16-preview-knob-drive" box={LAYOUT.drive} label="DRIVE" value={0} def={0} onChange={(v) => setKnob('drive', v)}
          onOsd={(t) => osd(`DRIVE ${t}`)} />
        <span id="sp16-preview-over-led" className="sp16-led" ref={overLed} style={boxStyle(LAYOUT.overLed)} />
        <span id="sp16-preview-over-cap" className="sp16-cap sp16-abs sp16-cap-mid" style={boxStyle(LAYOUT.overCap)}>OVER</span>
        <Knob id="sp16-preview-knob-lp-cutoff" box={LAYOUT.lpCutoff} label="CUTOFF" ring value={1} def={1} fmt={(v) => fmtHz(lowPassHz(v))}
          onChange={(v) => setKnob('lpCut', v)} onOsd={(t) => osd(`LP CUTOFF ${t}`)} />
        <Knob id="sp16-preview-knob-lp-resonance" box={LAYOUT.lpResonance} label="RESONANCE" value={0} def={0}
          onChange={(v) => setKnob('lpRes', v)} onOsd={(t) => osd(`RESONANCE ${t}`)} />
        <Knob id="sp16-preview-knob-hp-cutoff" box={LAYOUT.hpCutoff} label="CUTOFF" value={0} def={0} fmt={(v) => fmtHz(highPassHz(v))}
          onChange={(v) => setKnob('hpCut', v)} onOsd={(t) => osd(`HP CUTOFF ${t}`)} />
        <button
          id="sp16-preview-active-key" type="button" className="sp16-key" data-tone="active" aria-pressed={fxOn} onClick={toggleFx}
          style={boxStyle(LAYOUT.activeKey)}
        >
          <span style={SR_ONLY}>ACTIVE</span>
        </button>
        <span id="sp16-preview-active-cap" className="sp16-cap sp16-abs sp16-cap-mid" style={boxStyle(LAYOUT.activeCap)}>ACTIVE</span>
      </div>

      {/* ── top right: WAKE UP (connects the USB stick and opens its project), USB STOP (ejects it), and the power-switch block ── */}
      <div id="sp16-preview-usb-cluster">
        <span id="sp16-preview-usb-cap" className="sp16-cap sp16-abs sp16-cap-mid" style={boxStyle(LAYOUT.usbCap)}>USB STOP</span>
        <button id="sp16-preview-usb-stop-key" type="button" className="sp16-key" data-usb={usb.status} aria-pressed={usb.status === 'on'}
          style={boxStyle(LAYOUT.usbStop)} onClick={usbStop}><span style={SR_ONLY}>{usb.status === 'on' ? 'USB STOP (EJECT)' : 'USB CONNECT'}</span></button>
        <span id="sp16-preview-usb-link" className="sp16-abs" aria-hidden="true" data-on={usb.status === 'on' ? '1' : '0'} style={boxStyle(LAYOUT.usbLink)} />
        <button id="sp16-preview-wake-up-key" type="button" className="sp16-key sp16-key-sm" style={boxStyle(LAYOUT.wakeUp)}
          data-usb={usb.status} onClick={() => usbWake()}>WAKE UP</button>
        <div id="sp16-preview-power-switch-block" className="sp16-abs" aria-hidden="true" style={boxStyle(LAYOUT.powerBlock)}>
          <span id="sp16-preview-power-switch-led" />
        </div>
      </div>
    </>
  );
}

// memo: every prop is stable or a value (setKnob, osd, toggleFx, usbStop, usbWake are useCallbacks; usb is memoised; overLed is a ref)
export default memo(Sp16TopRow);
