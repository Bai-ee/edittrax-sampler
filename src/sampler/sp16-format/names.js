// SP-16 sample reference patterns. Leaf module.
import { SAMPLE_NS_INTERNAL, SAMPLE_NS_EXTERNAL } from './constants.js';

/** Any `$<Name><n>/%<Name>/<rest>` reference: group 1 is the namespace, group 2 the relative path. */
export const SAMPLE_REF_RE = /^(\$[A-Za-z]+\d*\/%[A-Za-z]+)\/(.*)$/;
/** A library sample reference (`$Int0/%Smp/<rel>` or `$Ext0/%Smp/<rel>`): group 1 is the relative path. */
export const LIBRARY_SAMPLE_REF_RE = /^\$(?:Int0|Ext0)\/%Smp\/(.+)$/;

/** True when `namespace` is one of the two library namespaces. */
export const isLibraryNamespace = (namespace) => namespace === SAMPLE_NS_INTERNAL || namespace === SAMPLE_NS_EXTERNAL;
