// Typed failures and argument checks shared by the SP-16 edit and export modules.
/** `code`: BAD_EDIT | EDIT_NOT_SUPPORTED | PATTERN_MISSING | SCENE_MISSING | UNSUPPORTED | BAD_SOURCE. */
export class Sp16PatternEditError extends Error {
  constructor(code, message) { super(message); this.name = 'Sp16PatternEditError'; this.code = code; }
}

/** BAD_EDIT failure with `message`. */
export const bad = (message) => new Sp16PatternEditError('BAD_EDIT', message);

/** Integer within `lo..hi` inclusive. */
export const isInt = (n, lo, hi) => Number.isInteger(n) && n >= lo && n <= hi;

/** `Sp16BpmEditError` and `Sp16CapacityError` are thrown by the tempo/zip rewriters and the writers; named so callers can match on `name`. */
export class Sp16BpmEditError extends Error {
  /** `code`: BAD_EDIT | BAD_SOURCE | UNSUPPORTED | SCENE_MISSING. */
  constructor(code, message) { super(message); this.name = 'Sp16BpmEditError'; this.code = code; }
}

/**
 * Capacity or unsupported-song failure. The multitrack compiler passes `needed` and `limits`; the song writer passes a single `detail`.
 * Each set is only defined when given.
 */
export class Sp16CapacityError extends Error {
  constructor(message, needed, limits, detail) {
    super(message);
    this.name = 'Sp16CapacityError';
    if (needed !== undefined) this.needed = needed;
    if (limits !== undefined) this.limits = limits;
    if (detail !== undefined) this.detail = detail;
  }
}
