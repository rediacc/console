/** The `shell` slot of the guard pipeline, a pass-through until GR16 registers its guard in ../registry.ts. */

import { passThrough } from './pass-through.js';

export const shellSlot = passThrough('shell');
