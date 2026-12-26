// Fakes for the SP-16 loader hook tests: no-op setters, real ref boxes, a load line that records what it was set to.
import { USB_ROOT_ID } from '../../sp16-usb-layout.js';

export const noop = () => {};
// Every setter / callback the loader takes is a no-op unless the test asks for it; refs are real { current } boxes.
export function fakes(over = {}) {
  const msgs = []; // every message the load line was set to, in order
  const state = { msg: '' };
  const refs = {};
  for (const k of ['loadBusyRef', 'previewPausedRef', 'peekRef', 'voxRef', 'playerRef', 'tempoBaseRef', 'patEditResetRef', 'projectRef', 'muteSoloRef',
    'lengthModeRef', 'pendingPlayRef', 'playingRef', 'pausedRef', 'transportRef', 'stepTickRef', 'autoLoadedRef', 'fileRefRootRef', 'usbRef']) refs[k] = { current: null };
  refs.loadTokenRef = { current: 0 };
  refs.autoLoadedRef.current = false;
  const base = new Proxy({ ...refs, roots: [], incomingPackage: null, openRequest: null, refreshList: noop, paintHead: noop, setLoadMsg: (m) => { state.msg = typeof m === 'function' ? m(state.msg) : m; msgs.push(state.msg); } }, {
    get: (t, k) => (k in t ? t[k] : noop),
  });
  return { params: Object.assign(base, over), msgs, refs, state };
}
// A copy of the fakes with some props replaced (a spread would drop the Proxy's no-op defaults).
export const withProps = (params, extra) => Object.assign(Object.create(params), extra);
export const USB_ROOT = USB_ROOT_ID;
export const usbItem = { name: 'A.prj', path: 'A.prj', rootId: USB_ROOT_ID, kind: 'prj', size: 1 };

