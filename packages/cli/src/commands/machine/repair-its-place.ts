/** Which fixes of `machine repair` go by what the config has of an app, and why such a fix leaves an app as it is. */

import type { FixAction, HealthFinding } from '@rediacc/shared/services/machine/findings';
import { t } from '../../i18n/index.js';
import { configService } from '../../services/config/config-resources.js';
import { isPlacedOn } from '../../services/repo/machine-of.js';

const BY_RECORD: ReadonlySet<FixAction> = new Set(['restart-container', 'repo-repair']);

/** Whether the fix goes by the record of the repository, or takes a snapshot first. */
export const goesByRecord = ({ fix }: HealthFinding): boolean =>
  fix !== undefined && (BY_RECORD.has(fix.action) || fix.class === 'auto-with-backup');

/**
 * A repository can lie on a machine that is not the place that the config has for it. Its record says nothing about that disk, so a fix
 * that goes by the record leaves it as it is. Undefined when the fix may run.
 */
export async function whyLeft(
  repository: string | undefined,
  machine: string
): Promise<string | undefined> {
  const record = repository && (await configService.getRepository(repository));
  if (!record || (await isPlacedOn(record, machine))) return undefined;
  return t('commands.machine.repair.reasonNotItsPlace', { repository, machine });
}
