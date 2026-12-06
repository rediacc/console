/** The `recovery-point` slot of the guard pipeline, a pass-through until GR12 (guards/recovery.ts) registers its guard in ../registry.ts. */

import { passThrough } from './pass-through.js';

export const recoveryPointSlot = passThrough('recovery-point');
