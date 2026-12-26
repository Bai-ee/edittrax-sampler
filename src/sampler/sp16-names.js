// File and project name helpers shared by the SP-16 readers, writers and exporters.

import { NAME_MAX_CHARS } from './sp16-format/constants.js';

/** Last path segment without a `.prj`, `.scn` or `.tpkg` extension. */
export const stripProjectExt = (fileName) => String(fileName || '').split(/[\\/]/).pop().replace(/\.(prj|scn|tpkg)$/i, '');

/** The name without its last extension; the path is kept (export file names). */
export const stripExt = (fileName) => String(fileName).replace(/\.[^./]+$/, '');

/** Project or song name the unit accepts: letters, digits, space, `_`, `-`; at most NAME_MAX_CHARS; `fallback` when nothing is left. */
export const cleanProjectName = (name, fallback) => String(name ?? '').normalize('NFKD').replace(/[^A-Za-z0-9 _-]+/g, ' ')
  .replace(/\s+/g, ' ').trim().slice(0, NAME_MAX_CHARS).trim() || fallback;
