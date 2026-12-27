import { t } from '../i18n/index.js';
import { configService } from '../services/config/config-resources.js';
import { isKnownFork } from '../services/config/grand-tag.js';
import { outputService } from '../services/core/output.js';
import { callFailed } from '../services/executor/busy.js';
import { getExecutor } from '../services/executor/executor-factory.js';
import { parseCapturedJson } from '../services/executor/renet-output.js';
import type { Moving } from '../services/repo/move.js';
import { VERSION } from '../version.js';
import { forkWarnings } from './repo-policy-egress.js';

/** The answers of renet's `policy get` and `policy set` that a migrate reads. */
interface PolicyAnswer extends Record<string, unknown> {
  allowed?: { error?: string } & Record<string, unknown>;
  carried?: string[];
}

/** What a fork may do on the machine that it leaves, as `repository_policy_set` takes it, or why nobody could read it. */
interface Carried {
  allowed?: Record<string, unknown>;
  error?: string;
}

/**
 * What a fork may do lies beside its record and not in its data: its network policy, and whether its workers run. Read before the
 * move, since its disk is aside after it. Undefined for an app of its own, which has none to take along.
 */
export async function readForkSettings(member: Moving): Promise<string | undefined> {
  const repo = await configService.getRepository(member.name);
  if (!repo || !isKnownFork(repo)) return undefined;
  let carried: Carried;
  try {
    const params = { name: repo.repositoryGuid };
    const { allowed } = await ask('repository_policy_get', member.from, params, member.datastore);
    if (allowed?.error) throw new Error(allowed.error);
    if (!allowed) return undefined;
    carried = { allowed };
  } catch (error) {
    carried = { error: error instanceof Error ? error.message : String(error) };
  }
  return JSON.stringify(carried);
}

/**
 * Give a fork the settings of {@link readForkSettings} on its new machine, before its first start there. `person` says that
 * somebody at a terminal ordered the migrate: only then the machine lets workers run that a person had let run before.
 *
 * It never ends the migrate. A fork without its settings starts limited, and that is said with the command to look.
 */
export async function applyForkSettings(arrival: {
  member: Moving;
  person: boolean;
  settings?: string;
}): Promise<void> {
  const { name, from, to } = arrival.member;
  if (arrival.settings === undefined) return;
  try {
    const { allowed, error } = JSON.parse(arrival.settings) as Carried;
    if (!allowed) throw new Error(error);
    const repo = await configService.getRepository(name);
    const answer = await ask('repository_policy_set', to, {
      name: arrival.member.guid,
      grand: repo?.grandGuid,
      lineage_by: 'proven', // the machine judges it by that, and a word that a person gave there stays
      allowed: JSON.stringify(allowed),
      ...(arrival.person && { by: 'person' }),
      through: `rdc ${VERSION}`,
    });
    sayCarried(name, answer);
  } catch (err) {
    const error = err instanceof Error ? err.message : String(err);
    outputService.warn(
      t('commands.repo.migrate.settingsNotCarried', { name, machine: from, error })
    );
  }
}

function sayCarried(name: string, answer: PolicyAnswer): void {
  const settings = (answer.carried ?? []).map(settingName).join(', ');
  if (settings) {
    outputService.info(`  ${t('commands.repo.migrate.settingsCarried', { name, settings })}`);
  }
  for (const line of forkWarnings(answer)) outputService.warn(line);
}

const settingName = (key: string) =>
  key === 'workers'
    ? t('commands.repo.migrate.settingWorkers')
    : t('commands.repo.migrate.settingNetwork');

async function ask(
  functionName: 'repository_policy_get' | 'repository_policy_set',
  machineName: string,
  params: Record<string, unknown>,
  datastore?: string
): Promise<PolicyAnswer> {
  const result = await getExecutor().execute({
    functionName,
    machineName,
    datastore,
    params,
    captureOutput: true,
    quietSpinners: true,
    // Its answer decides what comes next, so `--background` must not hand back a ticket here.
    probe: true,
  });
  if (!result.success || !result.stdout) throw callFailed(result, result.error ?? functionName);
  return parseCapturedJson<PolicyAnswer>(result.stdout);
}
