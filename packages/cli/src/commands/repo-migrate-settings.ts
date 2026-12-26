import { t } from '../i18n/index.js';
import { configService } from '../services/config/config-resources.js';
import { isKnownFork } from '../services/config/grand-tag.js';
import { outputService } from '../services/core/output.js';
import { getExecutor } from '../services/executor/executor-factory.js';
import { parseCapturedJson } from '../services/executor/renet-output.js';
import { VERSION } from '../version.js';
import { forkWarnings } from './repo-policy-egress.js';

/** The answers of renet's `policy get` and `policy set` that a migrate reads. */
interface PolicyAnswer extends Record<string, unknown> {
  allowed?: { error?: string } & Record<string, unknown>;
  carried?: string[];
}

/**
 * Take what a fork may do along to its new machine: its network policy and whether its workers run lie beside its record
 * and not in its data. It has to happen after the push and before the first start there. `person` says that somebody at a
 * terminal ordered the migrate: only then the machine lets workers run that a person had let run before.
 *
 * It never ends the migrate. A fork without its settings starts limited, and that is said with the command to look.
 */
export async function carryForkSettings(args: {
  repoKey: string;
  from: string;
  to: string;
  sourceDatastore: string | undefined;
  person: boolean;
}): Promise<void> {
  const { repoKey, from, to } = args;
  const repo = await configService.getRepository(repoKey);
  if (from === to || !repo || !isKnownFork(repo)) return;
  try {
    const name = repo.repositoryGuid;
    const read = await ask('repository_policy_get', from, { name }, args.sourceDatastore);
    if (read.allowed?.error) throw new Error(read.allowed.error);
    if (!read.allowed) return;
    const answer = await ask('repository_policy_set', to, {
      name,
      grand: repo.grandGuid,
      lineage_by: 'proven', // the machine judges it by that, and a word that a person gave there stays
      allowed: JSON.stringify(read.allowed),
      ...(args.person && { by: 'person' }),
      through: `rdc ${VERSION}`,
    });
    sayCarried(repoKey, answer);
  } catch (err) {
    const error = err instanceof Error ? err.message : String(err);
    outputService.warn(
      t('commands.repo.migrate.settingsNotCarried', { name: repoKey, machine: from, error })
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
  if (!result.success || !result.stdout) throw new Error(result.error ?? functionName);
  return parseCapturedJson<PolicyAnswer>(result.stdout);
}
