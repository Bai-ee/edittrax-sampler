// SP-16 exported sample file names, role first: `kick_My-Song-1SC-06363b17.wav`.
// Pure module (no DOM, no fs, no writer imports). NAMING ONLY: output routing keeps using `roleOfName` / `roleOfPad`
// in sp16-routing.js, which read the sound names (never these file names), so nothing here can change routing.
//
// Role meta (every key optional) - what the exporter already knows about one sound:
//   role           an explicit role from SP16_SAMPLE_ROLES (wins over everything, e.g. the returns stem is 'fx')
//   rowRole        SEQ pattern row role: kick | snare | clap | chh | ohh | rim | tom | perc | cowbell | shaker | ride | crash
//   generated      generated-source kind: 'chords' | 'atmos' | 'drum' | 'midi'   (+ generatedVoice: the drum voice, a rowRole)
//   stem           stem part type: drums | bass | vocals | other | guitar | piano | mix
//   fullMix        true when the sound is a whole-song loop
//   trackRole      ARRANGE track role (arranger-mix.js trackRole): kick | bass | vocal | drums | hats | pads | other | atmos
//   names          name candidates in priority order (source name, then track name)
// Order: role, rowRole, generated, stem, fullMix, trackRole (names refine a coarse track role), then names, then 'smp'.

export const SP16_SAMPLE_ROLES = Object.freeze([
  'kick', 'snare', 'clap', 'hat', 'ohat', 'rim', 'perc', 'tom', 'ride', 'crash', 'shaker', 'bass', 'sub', 'pad', 'stab',
  'chord', 'keys', 'lead', 'vox', 'fx', 'atmos', 'loop', 'drums', 'full',
]);
export const SP16_SAMPLE_ROLE_FALLBACK = 'smp';
/** Cap on the song/base part of a name: the same 40 characters the writer already applies to song names. No device limit is known. */
export const SP16_SAMPLE_BASE_MAX = 40;

const ROW_ROLE = Object.freeze({
  kick: 'kick', snare: 'snare', clap: 'clap', chh: 'hat', ohh: 'ohat', rim: 'rim', tom: 'tom', perc: 'perc', cowbell: 'perc', shaker: 'shaker', ride: 'ride', crash: 'crash',
});
const STEM_ROLE = Object.freeze({ drums: 'drums', bass: 'bass', vocals: 'vox', vocal: 'vox', other: 'loop', guitar: 'loop', piano: 'keys', mix: 'full' });
const TRACK_ROLE = Object.freeze({ kick: 'kick', bass: 'bass', vocal: 'vox', drums: 'drums', hats: 'hat', pads: 'pad', atmos: 'atmos' });
const COARSE = new Set(['drums', 'hat', 'pad']); // track roles a name can sharpen (snare, stab, ...)
const DRUM_FAMILY = new Set(['kick', 'snare', 'clap', 'hat', 'ohat', 'rim', 'perc', 'tom', 'ride', 'crash', 'shaker', 'drums']);

const NAME_TOKEN = new Map(Object.entries({
  kick: ['kick', 'bd', 'kik', 'bassdrum'], snare: ['snare', 'snr', 'sd'], clap: ['clap', 'clp'],
  hat: ['hat', 'hats', 'hh', 'chh', 'hihat', 'hihats', 'closedhat'], ohat: ['ohh', 'ohat', 'openhat', 'openhats'],
  rim: ['rim', 'rimshot'], tom: ['tom', 'toms'], ride: ['ride'], crash: ['crash', 'cym', 'cymbal'],
  shaker: ['shaker', 'shk', 'tamb', 'tambourine'], perc: ['perc', 'percussion', 'conga', 'bongo', 'cowbell'],
  bass: ['bass', 'bassline'], sub: ['sub'], pad: ['pad', 'pads'], stab: ['stab', 'stabs'], chord: ['chord', 'chords'],
  keys: ['keys', 'piano', 'rhodes', 'organ'], lead: ['lead', 'synth'], vox: ['vox', 'vocal', 'vocals', 'voc', 'acapella', 'acap'],
  fx: ['fx', 'riser', 'sweep', 'impact', 'whoosh'], atmos: ['atmos', 'ambient', 'ambience', 'texture'],
  drums: ['drums', 'drum', 'beat', 'break', 'breaks'], full: ['fullmix'], loop: ['loop'],
}).flatMap(([role, list]) => list.map((t) => [t, role])));

/** Lowercase word tokens; camelCase and letter-digit boundaries split ("OpenHat2" -> open, hat). */
function wordTokens(name) {
  return String(name ?? '').replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean)
    .flatMap((t) => (/^\d+$/.test(t) ? [t] : t.split(/(?<=[a-z])(?=\d)/)));
}

const SPECIFIC_DRUM = new Set(['kick', 'snare', 'clap', 'hat', 'ohat', 'rim', 'tom', 'ride', 'crash', 'shaker', 'perc']);
const WEAK_TOKEN = new Set(['synth']); // "synth bass" is a bass; a bare "synth" is still a lead

/**
 * Role from one name, or null. Whole tokens, anywhere in the name; priority: "open"+hat word -> ohat, "bass drum" -> kick,
 * then specific drum words (kick, snare, clap, ...), then generic "drums", then tonal words (bass beats the rest), then "loop".
 */
export function sp16RoleFromName(name) {
  const tokens = wordTokens(name);
  for (let i = 0; i < tokens.length - 1; i += 1) {
    if (tokens[i] === 'open' && ['hat', 'hats', 'hh', 'hihat', 'hihats'].includes(tokens[i + 1])) return 'ohat';
    if (tokens[i] === 'bass' && (tokens[i + 1] === 'drum' || tokens[i + 1] === 'drums')) return 'kick';
  }
  const roles = tokens.map((t) => ({ t, role: NAME_TOKEN.get(t) })).filter((x) => x.role);
  const specific = roles.find((x) => SPECIFIC_DRUM.has(x.role));
  if (specific) return specific.role;
  const generic = roles.find((x) => x.role === 'drums');
  if (generic) return 'drums';
  const tonal = roles.filter((x) => x.role !== 'loop');
  if (tonal.some((x) => x.role === 'bass')) return 'bass';
  const strong = tonal.find((x) => !WEAK_TOKEN.has(x.t));
  if (strong) return strong.role;
  return tonal[0]?.role || roles[0]?.role || null;
}

const roleFromNames = (names) => {
  for (const n of names || []) { const r = sp16RoleFromName(n); if (r) return r; }
  return null;
};

/** Role of one sound (see the meta shape above). Always one of SP16_SAMPLE_ROLES, or 'smp' when nothing says. */
export function sp16SampleRole(meta) {
  const m = meta || {};
  if (SP16_SAMPLE_ROLES.includes(m.role)) return m.role;
  const explicit = ROW_ROLE[m.rowRole]
    || (m.generated === 'chords' ? 'chord' : m.generated === 'atmos' ? 'atmos' : m.generated === 'drum' ? ROW_ROLE[m.generatedVoice] : null)
    || STEM_ROLE[m.stem]
    || (m.fullMix ? 'full' : null);
  if (explicit) return explicit;
  const track = TRACK_ROLE[m.trackRole] || null;
  if (track && !COARSE.has(track)) return track;
  return roleFromNames(m.names) || track || SP16_SAMPLE_ROLE_FALLBACK;
}

/** Role of a pad that holds several sounds (slice pads). Members that disagree: all drum-family -> 'drums', else 'smp'. */
export function sp16PadSampleRole(metas) {
  const roles = (metas || []).map(sp16SampleRole);
  if (!roles.length) return SP16_SAMPLE_ROLE_FALLBACK;
  if (roles.every((r) => r === roles[0])) return roles[0];
  return roles.every((r) => DRUM_FAMILY.has(r)) ? 'drums' : SP16_SAMPLE_ROLE_FALLBACK;
}

/** ASCII-safe base: anything outside [A-Za-z0-9_-] becomes '-', runs collapse, capped at SP16_SAMPLE_BASE_MAX. */
export function sp16SampleBase(name, max = SP16_SAMPLE_BASE_MAX) {
  const cleaned = String(name ?? '').normalize('NFKD').replace(/[^A-Za-z0-9_-]+/g, '-').replace(/-+/g, '-').replace(/^-+|-+$/g, '');
  return cleaned.slice(0, max).replace(/-+$/, '') || 'sample';
}

/**
 * `<role>_<base>[-<sha8>][<suffix>].wav`. `role` outside SP16_SAMPLE_ROLES becomes 'smp'. `sha8` (when given) is the first 8 hex of the
 * sample's SHA-256, which keeps the name content-addressed; `suffix` is the writer's existing disambiguator (e.g. '-16st'). `maxBase` raises the 40-char cap for callers whose base already ends in a unique pad/loop tag (scene export).
 */
export function sp16SampleFileName({ role, base, sha8, suffix = '', maxBase = SP16_SAMPLE_BASE_MAX }) {
  const r = SP16_SAMPLE_ROLES.includes(role) ? role : SP16_SAMPLE_ROLE_FALLBACK;
  const hash = sha8 ? `-${String(sha8).toLowerCase().replace(/[^0-9a-f]/g, '').slice(0, 8)}` : '';
  return `${r}_${sp16SampleBase(base, maxBase)}${hash}${String(suffix).replace(/[^A-Za-z0-9_-]/g, '')}.wav`;
}
