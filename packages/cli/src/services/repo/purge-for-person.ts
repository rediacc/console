/** The cloud backups of an app end only at the word of a person. */

import { t } from '../../i18n/index.js';
import { isAgentEnvironment } from '../../utils/agent-guard.js';
import type { CliExitError } from '../../utils/cli-exit-error.js';
import { personOnly } from '../../utils/person-only.js';

export const purgeIsForPerson = (repository: string): CliExitError =>
  personOnly(t('commands.repo.delete.purgeAgentRefused', { repository }), {
    details: ['AGENT_BLOCKED'],
  });

/**
 * Refuse it here for an agent at this terminal, before the config is cut for a run at an executor: the part for this option holds the
 * keys of the deleted apps, and it does not leave for a run that is refused there.
 */
export function assertPurgeMayLeave(
  pathKey: string,
  params: Readonly<Record<string, unknown>>,
  positionals: Readonly<Record<string, unknown>>
): void {
  const asked = params['purge-backups'] ?? params.purgeBackups;
  if (pathKey !== 'repo delete' || !asked || !isAgentEnvironment()) return;
  throw purgeIsForPerson(typeof positionals.ref === 'string' ? positionals.ref : '');
}
