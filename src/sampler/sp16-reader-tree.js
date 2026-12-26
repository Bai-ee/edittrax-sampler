// Loop Studio: the ValueTree node adapter and leaf helpers shared by the project reader modules.

import { platformInflate } from './ember/compression.js';
import { utf8OrLatin1 as decodeText } from './sp16-bytes.js';
import { SP16_PATTERN_TRACKS } from './sp16-pattern-codec.js';

export const inflateZlib = platformInflate;

// The parsed ProjectData comes from the vendored PAIR ValueTree codec; this adapter keeps the node shape the reader
// was written against ({ key, leafByKey, containerByKey, containers }, leaf `.value`), so the output is unchanged.
// Strings are UTF-8 (the ValueTree string var; FORMAT.md, value marker 5), decoded from the raw bytes. A span that is not valid UTF-8 falls
// back to one character per byte (latin-1), so no byte is ever replaced. ASCII reads the same either way.
function leafFromProp(prop) {
  const v = prop.var;
  let value = null;
  if (v.type === 'int' || v.type === 'double' || v.type === 'bool') value = v.value;
  else if (v.type === 'string') value = decodeText(v.raw.subarray(2 + (v.raw[0] & 0x7f), v.raw.length - 1));
  return { key: prop.name, type: v.type, value, var: v };
}

export function adaptNode(n) {
  const node = { key: n.type, leafByKey: new Map(), containerByKey: new Map(), containers: [] };
  for (const p of n.props) if (!node.leafByKey.has(p.name)) node.leafByKey.set(p.name, leafFromProp(p));
  for (const c of n.children) {
    const child = adaptNode(c);
    node.containers.push(child);
    if (!node.containerByKey.has(child.key)) node.containerByKey.set(child.key, child);
  }
  return node;
}

export const leafValue = (node, key) => (node ? node.leafByKey.get(key)?.value : undefined);
export const kid = (node, key) => (node ? node.containerByKey.get(key) : undefined);
export const asBool = (v) => (typeof v === 'boolean' ? v : undefined);
/** SliceData `grids`: an int array var -> number[]; undefined when the leaf is missing or not an int array. */
export const gridPoints = (node) => { const v = node?.leafByKey.get(
  'grids')?.var; return v?.type === 'array' && v.value.every((x) => x.type === 'int') ? v.value.map((x) => x.value) : undefined; };

/** A 16-entry bool array var -> boolean[16]; undefined when the leaf is missing. */
export function readFlags16(leaf) {
  if (!leaf) return undefined; // the file has no such leaf (consumers treat it as "no mutes/solos")
  const out = Array(SP16_PATTERN_TRACKS).fill(false);
  const v = leaf.var;
  if (v.type !== 'array' || v.value.length !== SP16_PATTERN_TRACKS) return out;
  for (let i = 0; i < SP16_PATTERN_TRACKS; i += 1) out[i] = v.value[i].type === 'bool' && v.value[i].value === true;
  return out;
}
