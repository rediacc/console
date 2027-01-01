/** The `class-hold` slot of the guard pipeline, a pass-through until GR9 (guards/class-hold.ts) registers its guard in ../registry.ts. */

import { passThrough } from './pass-through.js';

export const classHoldSlot = passThrough('class-hold');
