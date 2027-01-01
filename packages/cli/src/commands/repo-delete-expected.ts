/**
 * A delete says what this config takes the repository for (`expect`), and the machine refuses when it knows better. A config
 * can be older than a promote that was ordered from another computer: the name `shop` stands for another disk since then.
 *
 * Every delete by a ref of the config sends it. An older renet does not read the parameter, and deletes as before.
 */

import type { RepoLineageRecord } from '@rediacc/shared/policy';
import { configService } from '../services/config/config-resources.js';
import type { ExecuteResult } from '../services/executor/types.js';
import { askWhetherItMay } from '../services/repo/can-keep-deleted.js';
import {
  KEPT_AS_ANOTHER_NAME,
  NOT_AS_EXPECTED,
  readRefusal,
} from '../services/repo/deleted-week.js';
import { expectedOf, isSameDataByOtherName } from './repo-expected.js';

export interface Meant {
  /** The name in this config, with or without the tag `latest`. */
  name: string;
  record: RepoLineageRecord;
  machine: string;
  /** The mount where it lies; undefined for the default one. */
  datastore?: string;
}

/** The end of a week takes none: only a deleted repository lies there, under its GUID. */
export const expectFor = (
  functionName: string,
  { name, record }: Pick<Meant, 'name' | 'record'>,
  confirmed = false
): { expect?: string } =>
  functionName === 'repository_delete_end' ? {} : { expect: expectedOf(name, record, confirmed) };

const wordsOf = ({ stderr, stdout, error }: ExecuteResult): string =>
  [stderr, stdout, error].join('\n');

/** The machine has these data under another name since a promote. True when a person at a terminal says that they are meant. */
export async function saysTheyAreMeant(result: ExecuteResult, { name }: Meant): Promise<boolean> {
  if (result.success || !wordsOf(result).includes(KEPT_AS_ANOTHER_NAME)) return false;
  const all = await configService.listRepositories();
  const nameOf = (guid: string) => all.find((one) => one.config.repositoryGuid === guid)?.name;
  return await isSameDataByOtherName(result, name, nameOf);
}

/**
 * `repository_delete` says in words alone that it is not what the config expects. The question whether it may be deleted has
 * the code, and changes nothing. Any other failure is returned as it is.
 */
export async function withCode(result: ExecuteResult, meant: Meant): Promise<ExecuteResult> {
  const { name, record, machine, datastore } = meant;
  const repository = record.repositoryGuid;
  if (result.success || readRefusal(result)) return result;
  // The refusal names the GUID, and a machine that was not reached does not.
  if (!wordsOf(result).includes(repository)) return result;
  const { expect } = expectFor('repository_delete_check', { name, record });
  const asked = await askWhetherItMay(machine, { repository, datastore, expect }).catch(
    () => undefined
  );
  return asked && readRefusal(asked)?.code === NOT_AS_EXPECTED ? asked : result;
}

/** One delete by a ref, asked again after a person's yes, with the code of a refusal. */
export async function deleteAsMeant(
  meant: Meant,
  functionName: string,
  run: (expect: { expect?: string }) => Promise<ExecuteResult>
): Promise<ExecuteResult> {
  let result = await run(expectFor(functionName, meant));
  if (await saysTheyAreMeant(result, meant)) {
    result = await run(expectFor(functionName, meant, true));
  }
  return functionName === 'repository_delete' ? await withCode(result, meant) : result;
}
