/**
 * Whether a machine can keep an original for seven days when it is deleted now. The question changes nothing: it takes the
 * renet that the machine has, brings none and starts no job, so it can be asked before a person is asked for an approval.
 */

import { expectedOf } from '../../commands/repo-expected.js';
import { t } from '../../i18n/index.js';
import { recordedDatastoreMount } from '../../utils/repo-executor.js';
import { configService } from '../config/config-resources.js';
import { getExecutor } from '../executor/executor-factory.js';
import type { ExecuteResult } from '../executor/types.js';
import { refusalSentence } from './deleted-refusal.js';
import { readRefusal, saysWeekUnknown } from './deleted-week.js';

export type CanKeepDeleted =
  | { ok: true }
  | {
      ok: false;
      /** `machine_too_old`, `machine_unreachable`, or the code of the refusal that a delete would get now. */
      code: string;
      /** A sentence of rdc. It names no way to delete at once. */
      message: string;
    };

/** The question itself. `expect`: what this config takes the repository for; an older renet does not read it. */
export const askWhetherItMay = (
  machineName: string,
  {
    repository,
    datastore,
    expect,
  }: { repository: string; datastore?: string; expect: string | undefined }
): Promise<ExecuteResult> =>
  getExecutor().execute({
    functionName: 'repository_delete_check',
    machineName,
    ...(datastore !== undefined && { datastore }),
    params: { repository, ...(expect !== undefined && { expect }) },
    asIs: true,
    captureOutput: true,
    probe: true,
    quietSpinners: true,
  });

/** `repository`: its key in the config. */
export async function canKeepDeleted(
  machineName: string,
  repository: string
): Promise<CanKeepDeleted> {
  const about = { machine: machineName, repository };
  const unreachable: CanKeepDeleted = {
    ok: false,
    code: 'machine_unreachable',
    message: t('services.deletedWeek.check.unreachable', about),
  };
  try {
    const datastore = await recordedDatastoreMount(repository);
    const record = await configService.getRepository(repository);
    const expect = record && expectedOf(repository, record);
    const result = await askWhetherItMay(machineName, { repository, datastore, expect });
    if (result.success) return { ok: true };
    if (saysWeekUnknown(result.error, result.stderr, result.stdout)) {
      const message = t('services.deletedWeek.check.tooOld', about);
      return { ok: false, code: 'machine_too_old', message };
    }
    const refusal = readRefusal(result);
    if (!refusal) return unreachable;
    const { code } = refusal;
    const message =
      refusalSentence(refusal, repository, machineName) ??
      t('services.deletedWeek.check.refused', { ...about, code });
    return { ok: false, code, message };
  } catch {
    return unreachable;
  }
}
