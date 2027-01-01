/**
 * The `result-envelope` slot of the guard pipeline, a pass-through until GR5 registers its envelope
 * in ../registry.ts: it stops no call and hands the run's result on unchanged.
 */

import type { GuardModule } from '../pipeline.js';
import { passThrough } from './pass-through.js';

export const resultEnvelopeSlot: GuardModule = {
  ...passThrough('result-envelope'),
  shape: (_call, result) => result,
};
