/** The `offsite-copy` slot of the guard pipeline, a pass-through until GR26 (guards/offsite.ts) registers its guard in ../registry.ts. */

import { passThrough } from './pass-through.js';

export const offsiteCopySlot = passThrough('offsite-copy');
