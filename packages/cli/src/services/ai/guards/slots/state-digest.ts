/** The `state-digest` slot of the guard pipeline, a pass-through until GR25 (guards/state.ts) registers its guard in ../registry.ts. */

import { passThrough } from './pass-through.js';

export const stateDigestSlot = passThrough('state-digest');
