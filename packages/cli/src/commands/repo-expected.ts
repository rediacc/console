import { type RepoLineageRecord, repoLineageOf } from '@rediacc/shared/policy';
import { t } from '../i18n/index.js';
import type { ExecuteResult } from '../services/executor/types.js';
import { askConfirm } from '../utils/prompt.js';
import { isPersonAtTerminal } from './repo-policy-lineage.js';

/**
 * What this config believes a repository to be, sent with everything that cannot be undone (renet `CheckExpected`). A
 * config can be older than a promote that another one has ordered: the GUID it knows as a fork holds the old data of the
 * app since then. An unproven lineage says nothing.
 */
export function expectedOf(name: string, record: RepoLineageRecord, confirmed = false): string {
  const lineage = repoLineageOf(record);
  return JSON.stringify({
    name,
    ...(lineage === 'unproven' ? {} : { lineage }),
    ...(lineage === 'fork' && record.grandGuid ? { grand: record.grandGuid } : {}),
    ...(confirmed ? { by: 'person' } : {}),
  });
}

interface OtherName {
  code: string;
  app: string;
  kept_as: string;
  at?: string;
}

function otherNameIn(
  result: Pick<ExecuteResult, 'stdout' | 'stderr' | 'error'>
): OtherName | undefined {
  const text = [result.stderr, result.stdout, result.error].filter(Boolean).join('\n');
  const line = text.split('\n').find((one) => one.includes('"kept_as_another_name"'));
  if (!line) return undefined;
  try {
    return JSON.parse(line.slice(line.indexOf('{'), line.lastIndexOf('}') + 1)) as OtherName;
  } catch {
    return undefined;
  }
}

/**
 * The machine keeps the data under another name: this config is older than the promote that has replaced them, or somebody
 * has renamed the entry since. Only a person knows which, so a yes at a terminal is the only way on.
 */
export async function isSameDataByOtherName(
  result: Pick<ExecuteResult, 'success' | 'stdout' | 'stderr' | 'error'>,
  name: string,
  nameOf: (guid: string) => string | undefined
): Promise<boolean> {
  if (result.success || !isPersonAtTerminal()) return false;
  const other = otherNameIn(result);
  if (!other) return false;
  const vars = { name, app: nameOf(other.app) ?? other.app, keptAs: other.kept_as };
  return await askConfirm(t('commands.repo.expected.otherName', { ...vars, at: other.at ?? '-' }));
}
