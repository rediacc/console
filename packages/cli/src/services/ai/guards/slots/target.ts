/** The `target` slot of the guard pipeline, a pass-through until GR3 (guards/target.ts) registers its guard in ../registry.ts. */

import { passThrough } from './pass-through.js';

export const targetSlot = passThrough('target');
