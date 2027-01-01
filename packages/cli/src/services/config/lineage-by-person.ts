import type { RdcConfig } from '@rediacc/shared/config-schema';
import { repoLineageOf } from '@rediacc/shared/policy';
import { t } from '../../i18n/index.js';
import { isAgentEnvironment } from '../../utils/agent-guard.js';
import { personOnlyValue } from '../../utils/person-only.js';
import { currentRequestContext } from '../core/request-context.js';
import { carriesOtherLineage } from './grand-tag.js';

/**
 * What a config says of each repository beyond the plain original, by GUID: that it is a fork, that it may be one, or
 * that a person called it an original. The archived ones are included, because a restore brings a record back as it lies
 * there. The GUID is the key, so a fork's record that is pointed at another repository counts as a new statement. So does
 * the lineage of another app that a plain original gets: its backups would be looked for there.
 */
function statements(config: RdcConfig): Set<string> {
  const families = Object.values(config.resources?.repositories ?? {});
  const live = families.flatMap((family) =>
    Object.entries(family?.tags ?? {}).map(([tag, record]) => record && { ...record, tag })
  );
  const records = [...live, ...Object.values(config.resources?.deletedRepositories ?? {})].filter(
    Boolean
  );
  return new Set(
    records
      .filter((r) => carriesOtherLineage(r) || r.lineage === 'original')
      .map((r) => `${r.repositoryGuid} ${repoLineageOf(r)} ${r.lineage ?? ''}`)
  );
}

/**
 * Refuse an edit that says of a repository that it is a fork, may be one, or is an original after all, unless a person
 * makes it. An agent may change and delete a fork freely, so it must not be the one to say what a fork is; `repo fork`
 * makes the ones it may have. This compares the whole config before and after, because an edit can be aimed at the field
 * or at anything above it.
 */
export function assertLineageByPerson(before: RdcConfig, after: RdcConfig, pointer: string): void {
  if (!isAgentEnvironment() && !currentRequestContext()) return;
  const known = statements(before);
  for (const statement of statements(after)) {
    if (!known.has(statement)) {
      throw personOnlyValue(t('errors.agent.lineageField', { pointer }));
    }
  }
}
