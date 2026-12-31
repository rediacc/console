/** What `machine health` says of the whole copies that pushes have left on a machine. */

import type { SentCopy } from '@rediacc/shared/renet-contract/data/list-types.generated';
import type { HealthFinding } from '@rediacc/shared/services/machine/findings';
import { withFix } from '@rediacc/shared/services/machine/findings';
import { andForPerson } from '../../utils/ai-asking.js';
import { formatBytes } from '../../utils/format.js';
import { utcTime } from '../../utils/utc-time.js';

const nextStep = (isInUse: boolean, machineName: string): string =>
  isInUse
    ? 'Something works on the repository or on this copy at the moment, so what becomes of it could not be looked at now'
    : andForPerson(
        'The next push of the repository to this machine takes its place.',
        `To delete it: rdc machine prune ${machineName}, which shows a list of everything that goes, other leftovers too, and asks first`
      );

/** A notice for each, since it waits without harm. The way out is the next push, or a prune that a person orders. */
export const sentFindings = (
  copies: readonly SentCopy[] | undefined,
  machineName: string
): HealthFinding[] =>
  (copies ?? []).map(({ name, datastore, allocated, since, in_use: isInUse = false }) =>
    withFix({
      code: 'transfer.copy.sent-whole',
      severity: 'info',
      subject: name,
      detail: `Repository ${name}: a push has sent a whole copy of it (${formatBytes(allocated)}) that could not be put in its place, and it has been waiting since ${utcTime(since)}. ${nextStep(isInUse, machineName)}`,
      target: { repository: name, datastore },
    })
  );
