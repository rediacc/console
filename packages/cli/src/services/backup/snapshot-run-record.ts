/** The record of a `backup snapshot` that ended well, as a step behind its job. */

import { readSnapshotEnd } from '../../commands/backup-storage-parser.js';
import { type StepContext, str } from '../jobs/steps-support.js';
import { recordBackupRun } from './backup-runs-state.js';

/** The word for a run of which the machine said nothing that can be read. */
const NOT_KNOWN = 'unknown';

/** What the machine answered is recorded. A skipped run stored nothing, so the record of the run before it stays. Without an answer the word is `unknown`. */
export async function recordSnapshotRun(ctx: StepContext): Promise<void> {
  const end = readSnapshotEnd(ctx.output);
  if (end?.status === 'skipped') return;
  await recordBackupRun(
    str(ctx.params, 'repo'),
    {
      kind: 'snapshot',
      status: end?.status ?? NOT_KNOWN,
      snapshotId: end?.snapshotId,
      lastRunAt: ctx.finishedAt,
    },
    !ctx.own
  );
}
