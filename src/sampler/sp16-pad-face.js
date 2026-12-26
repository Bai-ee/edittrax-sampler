// SP-16 preview: how a pad looks (colour, sample flags, label) and the tint of the SCENE / PATTERN keys. Pure: no React, no DOM.
import { padSurface, padColor, EMPTY_PAD } from './sp16-pad-colors';
import { KIND_CODES } from './sp16-lcd-consts';
import { sampleSourceFor, padSampleName } from './sp16-preview-player';

// makePadFace({ scene, playerRef, projectRef, isMuted }) -> padFace(track): the face of the pad for one track of the shown scene.
export const makePadFace = ({
  scene, playerRef, projectRef, isMuted,
}) => (track) => {
  const pad = scene?.tracks?.[track];
  const player = playerRef.current;
  const hasSample = !!pad?.sample;
  const src = hasSample ? sampleSourceFor(pad, projectRef.current?.samples, projectRef.current?.members) : null;
  const key = src && scene ? player?.sampleKeyFor(scene, track) : null;
  const st = key ? player?.getSampleStatus(key) : undefined;
  const missing = hasSample && (!src || st === 'missing');
  const failed = hasSample && !!src && st === 'failed'; // bytes arrived but would not decode (e.g. AIFF)
  // the pads carry no marks: a missing / undecodable sample shows on the LCD track tile instead (status), and in the pad's aria-label
  const num = Number.isInteger(pad?.colourIndex) && pad.colourIndex >= 0 && padColor(pad.colourIndex + 1) ? pad.colourIndex + 1 : track + 1;
  const col = padColor(num);
  return {
    pad, hasSample, missing, failed, num, base: hasSample ? col.base : '#3a3d44', muted: isMuted(track),
    bg: hasSample ? padSurface(num, {}) : `radial-gradient(circle at 50% 42%, ${EMPTY_PAD.base} 0%, ${EMPTY_PAD.edge} 100%)`,
    chip: hasSample ? (KIND_CODES[pad?.notEmulated?.[0]?.split(':')[0]] || (pad?.notEmulated?.length ? '~' : null)) : null,
    label: hasSample ? padSampleName(pad) || 'SAMPLE' : '',
  };
};

// Colour of the SCENE / PATTERN panel keys: the scene's colourIndex in the pad palette. The files seen so far store -1 on every scene
// (filled ones too): treated as the unit default = the palette entry of the scene's own number (a guess).
export const sceneTint = (sc) => {
  if (!sc) return '#4ab3ff';
  const num = Number.isInteger(sc.colourIndex) && sc.colourIndex >= 0 ? sc.colourIndex + 1 : sc.slot + 1;
  return padColor(num)?.base || '#4ab3ff';
};
