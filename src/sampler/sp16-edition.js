// SP-16 edition values for EditTrax Sampler: no server storage, no vocal-folder tag, the generic VOX and LIBRARY words.
// NEXT_PUBLIC_SP16_SCN_EXPORT = '1' turns the .scn scene export on (off until a blank scene template ships).
// Next inlines NEXT_PUBLIC_ variables at build time, so the flag is read as a literal `process.env.NAME` below, once, at module load.
// Pure and browser-safe (no node imports). `makeEdition(env)` exists for tests.

export function makeEdition(env = {}) {
  return Object.freeze({
    edition: 'public',
    /** Label of the vocal-folder tag / filter chip. */
    vocalTagLabel: 'VOX',
    /** Whether the folder-name classifier tag (row tag, group tag, filter chip) shows at all. */
    showVocalFolderTag: false,
    /** Word for the shared storage in every user-visible text. */
    libraryWord: 'LIBRARY',
    /** Whether the .scn export is reachable (menus, buttons, keys). */
    scnExport: env.NEXT_PUBLIC_SP16_SCN_EXPORT === '1',
  });
}

const current = makeEdition({
  NEXT_PUBLIC_SP16_SCN_EXPORT: process.env.NEXT_PUBLIC_SP16_SCN_EXPORT,
});

export const edition = current.edition;
export const vocalTagLabel = current.vocalTagLabel;
export const showVocalFolderTag = current.showVocalFolderTag;
export const libraryWord = current.libraryWord;
export const scnExport = current.scnExport;
