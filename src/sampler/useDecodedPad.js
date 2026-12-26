import { useMemo } from 'react';

/**
 * The player's decoded PCM of one pad (null until it is decoded). `ready` is true when the pad has a sample to read; `extraDeps` are the
 * caller's own reasons to read again (the pad object, the sample key and status), a fixed-length list per call site.
 */
export default function useDecodedPad(pl, ready, dispScene, selTrack, sampleVer, extraDeps = []) {
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(() => (pl && ready ? pl.getDecoded(dispScene, selTrack) : null), [pl, ready, dispScene, selTrack, sampleVer, ...extraDeps]);
}
