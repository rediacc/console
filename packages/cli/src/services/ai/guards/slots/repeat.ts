/** The `repeat` slot of the guard pipeline, a pass-through until GR6 registers its guard in ../registry.ts. */

import { passThrough } from './pass-through.js';

export const repeatSlot = passThrough('repeat');
