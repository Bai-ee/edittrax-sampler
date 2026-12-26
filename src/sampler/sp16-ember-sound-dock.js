// SP-16 preview, EMBER view: the dock cells and dock tab of the sound pages (FX1-FX3, MIXER, MASTER/SEND FX, OUTPUT SETTING). Pure.
// `sound` is the useEmberSound result; every `turn` ends in one of its ops (and so in an FX op).
import { fxDockCells, fxTabText, INSERT_PAGE_SLOT } from './sp16-ember-fx.js';
import { mixerColumns, mixerDock, outputDock } from './sp16-ember-mixer.js';
import { TRACK_PAGES, trackDock, trackTabText } from './sp16-ember-track.js';

/** The slot key an FX-type page edits (insert slot index, or the bus tab of the MASTER/SEND FX page). */
export const slotKeyOf = (page, busKey) => (page === 'busfx' ? busKey : INSERT_PAGE_SLOT[page]);

/** { cells, tab } for a sound page, or null when `page` is not one. */
export function soundDockFor({
  page, sound, scene, selTrack, shift,
}) {
  const fx = scene?.fx || null;
  if (page === 'fx1' || page === 'fx2' || page === 'fx3' || page === 'busfx') {
    const key = slotKeyOf(page, sound.busKey);
    const slot = sound.slotAt(key, selTrack);
    const midi = typeof key === 'number' && /midi|plugin/i.test(String(fx?.tracks?.[selTrack]?.trackMode ?? ''));
    return {
      cells: fxDockCells({
        slot, slotKey: key, shift, enabled: !!fx && !midi, onParam: (param, delta) => sound.turnParam(key, param, delta),
      }),
      tab: fxTabText(key, slot, selTrack),
    };
  }
  const pad = scene?.tracks?.[selTrack] || null;
  const midiTrack = /midi|plugin/i.test(String(fx?.tracks?.[selTrack]?.trackMode ?? pad?.trackMode ?? ''));
  if (TRACK_PAGES.includes(page)) {
    const cells = trackDock({
      page, pad, enabled: !midiTrack || page === 'lfo', shift, onField: (field, value) => sound.setField(field, value, selTrack),
    });
    if (page === 'tracksetting') { // OUT ASSIGN is an FX op (fx-out), not a track field
      const col = mixerColumns(scene)[selTrack];
      cells[5] = { ...cells[5], text: col.out, turn: col.hasFx && !col.midi ? (d) => sound.stepOutput(selTrack, d) : null };
    }
    return {
      cells,
      tab: trackTabText(page, selTrack),
    };
  }
  const col = mixerColumns(scene)[selTrack] || null;
  if (page === 'mixer') {
    return {
      cells: mixerDock({
        col, fx, shift, pad, onSend: (d) => sound.turnSend(selTrack, d), onField: (field, value) => sound.setField(field, value, selTrack),
      }),
      tab: `MIXER TRACK ${selTrack + 1}`,
    };
  }
  if (page === 'output') {
    return { cells: outputDock({ col, fx, onTrack: (d) => sound.stepTrack(d), onOut: (d) => sound.stepOutput(selTrack, d) }),
      tab: `OUTPUT TRACK ${selTrack + 1}` };
  }
  return null;
}
