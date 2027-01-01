/**
 * The two refusals a job start can end in: an overlap with other jobs on the
 * machine (exit 15) and a vault `expect` that no longer holds (exit 12).
 */

import type { JobOverlap } from '@rediacc/shared/cli-contract/wire';
import { ERROR_CODES } from '../../types/errors.js';
import { CliExitError } from '../../utils/cli-exit-error.js';
import { imageMissingText } from '../repo/image-missing.js';
import { busyMessage, busyOptions, busyWithJob } from './busy.js';
import { originLabel, type PreconditionRefusal } from './job-client.js';
import type { ExecuteOptions } from './types.js';

/** The overlap refusal (section 19): exit 15, the other jobs as structured data. */
export class JobOverlapRefusedError extends CliExitError {
  constructor(
    readonly overlaps: JobOverlap[],
    call: Pick<ExecuteOptions, 'machineName' | 'params'>
  ) {
    const first = overlaps.find((one) => one.action === 'refuse');
    const by = busyWithJob(first, call);
    super(ERROR_CODES.BUSY, busyMessage(by), {
      ...busyOptions(by),
      ...(first?.origin && { details: [originLabel(first.origin)] }),
    });
    this.name = 'JobOverlapRefusedError';
  }
}

/**
 * A start refused by its vault's `expect` (section 14): the machine's state is
 * not what the command was resolved against, and no unit was spawned. Exit 12,
 * the code the client-side presence probe this replaces refused with, and for
 * `repo_present` the same text, so the routing contradiction reads as before.
 */
export class JobPreconditionRefusedError extends CliExitError {
  constructor(
    readonly refusal: PreconditionRefusal,
    machineName: string
  ) {
    const machine = refusal.machine || machineName;
    super(
      ERROR_CODES.STATE_MISMATCH,
      refusal.expect === 'repo_present'
        ? imageMissingText(refusal.repository, machine)
        : refusal.message
    );
    this.name = 'JobPreconditionRefusedError';
  }
}
