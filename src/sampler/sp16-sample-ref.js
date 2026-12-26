// Loop Studio: a pad's sample reference (`$Int0/%Smp/...`) and where its audio is found.

import { SAMPLE_NAMESPACES_KNOWN, SAMPLE_NS_TEMP } from './sp16-format/constants.js';
import { SAMPLE_REF_RE } from './sp16-format/names.js';
import { latin1 } from './sp16-bytes.js';

/**
 * `$Int0/%Smp/<rel>` | `$Int0/%Tmp/<name>` | `$Ext0/%Smp/<rel>` -> { raw, namespace, relPath }.
 * Anything else keeps namespace 'other' and the raw string as relPath.
 */
export function parseSampleRef(raw) {
  if (typeof raw !== 'string' || raw === '') return null;
  const m = SAMPLE_REF_RE.exec(raw);
  if (!m) return { raw, namespace: 'other', relPath: raw };
  return { raw, namespace: SAMPLE_NAMESPACES_KNOWN.includes(m[1]) ? m[1] : 'other', relPath: m[2] };
}

/**
 * Is a pad's sample bundled in the package?
 *  { where:'package', key }  `tpkgSamples` (Map relPath -> bytes) holds it: exact relPath match; a basename match only for
 *                            `$Int0/%Tmp` refs (the unit's temp takes land flat in the archive)
 *  { where:'pkgmember', name } `tpkgMembers` (Set of member names, no in-memory samples Map) holds it; fetch it with op=pkgmember
 *  { where:'library', ref }  anything else the library route can serve: send the RAW ref to `op=sample`
 *                            (the route maps `$Int0/%Smp` and `$Ext0/%Smp` to `Samples/`; other refs 404 there)
 *  { where:'none' }          no sample reference at all
 * Only decides; never touches the filesystem.
 */
export function resolveSamplePath(sample, { tpkgSamples, tpkgMembers } = {}) {
  if (!sample || !sample.relPath) return { where: 'none' };
  const set = tpkgSamples && typeof tpkgSamples.has === 'function' ? tpkgSamples
    : tpkgMembers && typeof tpkgMembers.has === 'function' ? tpkgMembers : null;
  if (set) {
    // tpkgMembers: the project came from a package whose samples are fetched per member (no bytes in memory): same matching rules.
    const found = (name) => byteNames(name).find((n) => set.has(n));
    const hit = (key) => (set === tpkgSamples ? { where: 'package', key } : { where: 'pkgmember', name: key });
    const exact = found(sample.relPath);
    if (exact !== undefined) return hit(exact);
    if (sample.namespace === SAMPLE_NS_TEMP) {
      const base = found(sample.relPath.split('/').pop());
      if (base !== undefined) return hit(base);
    }
  }
  return { where: 'library', ref: sample.raw };
}

const WIN1252 = new TextDecoder('latin1'); // the WHATWG 'latin1' label is windows-1252: what the tolerant zip reader decodes member names with
const UTF8_ENC = new TextEncoder();
/**
 * A name as written, then its UTF-8 bytes read one character per byte (the zip readers decode member names that way, while project
 * strings decode as UTF-8), so a non-ASCII pad ref still finds its member. ASCII names have the one form.
 */
function byteNames(name) {
  if (!/[^\x00-\x7f]/.test(name)) return [name];
  const bytes = UTF8_ENC.encode(name);
  return [...new Set([name, WIN1252.decode(bytes), latin1(bytes)])];
}
