import { type RepoLineageRecord, repoLineageOf } from '@rediacc/shared/policy';
import { t } from '../i18n/index.js';
import { configService } from '../services/config/config-resources.js';
import { isKnownFork } from '../services/config/grand-tag.js';
import { outputService } from '../services/core/output.js';
import { currentRequestContext } from '../services/core/request-context.js';
import { getExecutor } from '../services/executor/executor-factory.js';
import { bindStepHandler } from '../services/jobs/steps.js';
import type { RepositoryConfig } from '../types/index.js';
import { isAgentEnvironment } from '../utils/agent-guard.js';
import { getOutputFormat, ValidationError } from '../utils/errors.js';
import { isOpsVmMachine } from '../utils/ops-vm.js';
import { personOnlyValue } from '../utils/person-only.js';
import { askChoice } from '../utils/prompt.js';
import { recordedDatastoreMount } from '../utils/repo-executor.js';
import { resolveRepoRef } from '../utils/repo-target.js';
import { parseRepositoryListOutput } from './repo-list-parser.js';
import { isPersonAtTerminal, whoSays } from './repo-policy-lineage.js';

/** What `--lineage` of a restore says: the word of whoever orders it, and nothing is looked for then. */
export type RestoredAs = 'fork' | 'original';

/** Where the app of a backup is now. */
type Whereabouts = 'there' | 'gone' | 'unknown';

/**
 * Whether what is restored is a copy, which starts without its mailers, schedules and workers, or the app itself. The copy
 * of a fork is one. A backup of an app looks the same in both cases, so its machine is asked whether the app is still
 * there:
 *
 * | the app is             | a person at a terminal | a script                | the web console        | an AI agent |
 * | ---------------------- | ---------------------- | ----------------------- | ---------------------- | ----------- |
 * | still on its machine   | asked, Enter: a copy   | a copy, and it is said  | the same               | the same    |
 * | gone from it           | asked, Enter: the app  | the app, and it is said | the same               | the same    |
 * | on a machine without   | asked, Enter: the app  | the app, with a warning | refused, until the     | refused     |
 * | answer                 |                        |                         | choice is made         |             |
 * | `--lineage original`   | the app                | the app                 | the app                | refused     |
 *
 * Two of one app send every mail twice, and one that lost its mail is noticed too late. A machine that does not answer can
 * be dead or only out of reach, and that is for a person to judge, who may have nothing but the web console then.
 */
export async function isRestoredCopy(args: {
  source: Pick<RepositoryConfig, 'repositoryGuid' | 'grandGuid' | 'parentGuid' | 'lineage' | 'tag'>;
  /** The name it gets, and the machine it goes to. */
  name: string;
  machine: string;
  sourceKey: string;
  as?: RestoredAs;
}): Promise<boolean> {
  const { source, name, sourceKey } = args;
  const vars = { name, source: sourceKey };
  const caller = await callerOf(args.machine);
  if (args.as === 'original' && caller === 'agent') {
    throw personOnlyValue(t('errors.agent.restoreAsApp', vars));
  }
  if (args.as) return args.as === 'fork';
  if (isKnownFork(source)) return true;
  outputService.info(t('commands.backup.restore.lookingForApp', { name: sourceKey }));
  const found = await whereabouts(sourceKey, source.repositoryGuid);
  if (isPersonAtTerminal() && getOutputFormat() === 'table') return askCopy(found, vars);
  return takenAs(found, caller, vars);
}

/**
 * What the machine is told of it: a fork, an app of its own, or nothing. "false" outweighs what the snapshot says, so the network
 * is open and the mailers run. It takes a record that somebody has called an original, and that no fork was made from. That no fork
 * is known, or that the app is gone from its machine, is no such word: then nothing is said, and the snapshot counts.
 */
export function forkParam(source: RepoLineageRecord, isCopy: boolean): { fork?: 'true' | 'false' } {
  if (isCopy) return { fork: 'true' };
  return source.lineage === 'original' && repoLineageOf(source) === 'original'
    ? { fork: 'false' }
    : {};
}

/** What is taken when nobody is asked, and it is said. */
function takenAs(
  found: Whereabouts,
  caller: 'terminal' | 'web' | 'agent',
  vars: { name: string; source: string }
): boolean {
  switch (found) {
    case 'there':
      outputService.warn(t('commands.backup.restore.takenAsCopy', vars));
      return true;
    case 'gone':
      outputService.info(t('commands.backup.restore.takenAsApp', vars));
      return false;
    case 'unknown':
      if (caller === 'agent') throw personOnlyValue(t('errors.agent.restoreUnseen', vars));
      if (caller === 'web')
        throw new ValidationError(t('commands.backup.restore.chooseUnseen', vars));
      outputService.warn(t('commands.backup.restore.takenAsAppUnseen', vars));
      return false;
  }
}

/**
 * Who orders the restore. A served request that nobody has called a person's counts as an agent. On a throwaway VM an
 * agent may do what a script may.
 */
async function callerOf(machine: string): Promise<'terminal' | 'web' | 'agent'> {
  const request = currentRequestContext();
  if (request?.agent === false) return 'web';
  if (!request && !isAgentEnvironment()) return 'terminal';
  return (await isOpsVmMachine(machine)) ? 'terminal' : 'agent';
}

const QUESTIONS: Readonly<Record<Whereabouts, (vars: { name: string; source: string }) => string>> =
  {
    there: (vars) => t('commands.backup.restore.askCopyBeside', vars),
    gone: (vars) => t('commands.backup.restore.askCopyGone', vars),
    unknown: (vars) => t('commands.backup.restore.askCopyUnseen', vars),
  };

async function askCopy(
  found: Whereabouts,
  vars: { name: string; source: string }
): Promise<boolean> {
  const answer = await askChoice(
    QUESTIONS[found](vars),
    [
      { name: t('commands.backup.restore.isApp'), value: 'original' },
      { name: t('commands.backup.restore.isCopy'), value: 'fork' },
    ],
    found === 'there' ? 'fork' : 'original'
  );
  return answer === 'fork';
}

/** Ask the machine of a repository whether it has it. Whatever goes wrong here means that nobody knows. */
async function whereabouts(sourceKey: string, guid: string): Promise<Whereabouts> {
  try {
    const { machineName } = await resolveRepoRef(sourceKey, { readOnly: true });
    const listed = await getExecutor().execute({
      functionName: 'repository_list',
      machineName,
      datastore: await recordedDatastoreMount(sourceKey),
      params: {},
      captureOutput: true,
      quietSpinners: true,
      probe: true,
    });
    if (!listed.success || !listed.stdout) return 'unknown';
    const repos = parseRepositoryListOutput(listed.stdout);
    if (repos.some((repo) => repo.name === guid)) return 'there';
    // A datastore that is not mounted lists nothing either.
    return repos.length > 0 ? 'gone' : 'unknown';
  } catch {
    return 'unknown';
  }
}

/**
 * Mark what a pull has brought as a copy of this lineage: a pull says nothing about it. It throws when the machine did not
 * take it, so that nothing of it starts like a real app.
 */
export async function markRestoredCopy(
  name: string,
  machine: string,
  copyOf: string,
  datastore: string | undefined
): Promise<void> {
  const repo = await configService.getRepository(name);
  const result = await getExecutor().execute({
    functionName: 'repository_policy_set',
    machineName: machine,
    datastore,
    params: { name: repo?.repositoryGuid, grand: copyOf, lineage_by: 'proven', ...whoSays() },
    captureOutput: true,
    quietSpinners: true,
    probe: true,
  });
  if (result.success) return;
  const error = result.error ?? '-';
  throw new Error(t('commands.backup.restore.copyNotMarked', { name, error }));
}

bindStepHandler('markRestoredCopy', ({ machine, params }) =>
  markRestoredCopy(
    String(params.repo),
    machine,
    String(params.copyOf),
    typeof params.datastore === 'string' ? params.datastore : undefined
  )
);
