import type { RdcConfig } from '@rediacc/shared/config-schema';
import { t } from '../../i18n/index.js';
import { isAgentEnvironment } from '../../utils/agent-guard.js';
import { ValidationError } from '../../utils/errors.js';
import { currentRequestContext } from '../core/request-context.js';
import { isForkConfig } from './grand-tag.js';

/**
 * The repositories that count as forks in a config, by GUID, the archived ones included: a restore brings a record back
 * as it lies there. The GUID is the key, so a fork's record that is pointed at
 * another repository counts as a new statement.
 */
function forksOf(config: RdcConfig): Set<string> {
  const families = Object.values(config.resources?.repositories ?? {});
  const live = families.flatMap((family) => Object.values(family?.tags ?? {}));
  const records = [...live, ...Object.values(config.resources?.deletedRepositories ?? {})].filter(
    Boolean
  );
  return new Set(records.filter((r) => isForkConfig(r)).map((r) => r.repositoryGuid));
}

/**
 * Refuse an edit that makes a repository count as a fork, unless a person makes it. An agent may change and delete a
 * fork freely, so it must not be the one to say what a fork is; `repo fork` makes the ones it may have. This compares
 * the whole config before and after, because an edit can be aimed at the field or at anything above it.
 */
export function assertLineageByPerson(before: RdcConfig, after: RdcConfig, pointer: string): void {
  if (!isAgentEnvironment() && !currentRequestContext()) return;
  const known = forksOf(before);
  for (const guid of forksOf(after)) {
    if (!known.has(guid)) {
      throw new ValidationError(t('errors.agent.lineageField', { pointer }));
    }
  }
}
