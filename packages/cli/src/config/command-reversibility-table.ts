/**
 * COMMAND_REVERSIBILITY, assembled from its three slices in key order (command-reversibility-rows-*.ts).
 * The header, the signature and the functions that read the table are in command-reversibility.ts,
 * which re-exports it.
 */

import type { ReversibilityRow } from './command-reversibility-builders.js';
import { ROWS_A_C } from './command-reversibility-rows-a-c.js';
import { ROWS_D_P } from './command-reversibility-rows-d-p.js';
import { ROWS_R_V } from './command-reversibility-rows-r-v.js';

export const COMMAND_REVERSIBILITY: Readonly<Record<string, ReversibilityRow>> = {
  ...ROWS_A_C,
  ...ROWS_D_P,
  ...ROWS_R_V,
};
