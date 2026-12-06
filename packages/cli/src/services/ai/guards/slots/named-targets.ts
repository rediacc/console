/** The `named-targets` slot of the guard pipeline, a pass-through until GR4 (guards/provenance.ts) registers its guard in ../registry.ts. */

import { passThrough } from './pass-through.js';

export const namedTargetsSlot = passThrough('named-targets');
