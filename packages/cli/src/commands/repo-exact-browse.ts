/**
 * `rdc repo exact-browse enable|disable|status` (PLAN-backup-toc-exact-opt-in X2): the per-repository opt-in that makes
 * `backup browse --at` list exactly the files a restore of that snapshot gives. The choice lives on the machine alone;
 * nothing is written to the rdc config, and a copy of the repository on another machine starts with it off.
 */
import type { Command } from 'commander';
import { t } from '../i18n/index.js';
import { outputService } from '../services/core/output.js';
import { parseCapturedJson } from '../services/executor/renet-output.js';
import { runCommandJob } from '../services/jobs/command-job.js';
import { requireStepOutput } from '../services/jobs/step-output.js';
import { bindStepHandler, planStep } from '../services/jobs/steps.js';
import { oneOf, rulesOn } from '../utils/command-rules.js';
import { getOutputFormat, handleError, ValidationError } from '../utils/errors.js';
import { createGuidResolver, loadGuidMap } from '../utils/guid-resolver.js';
import { askConfirm } from '../utils/prompt.js';
import { executeRepoFunction, type RepoFunctionMessages } from '../utils/repo-executor.js';
import { resolveRepoRef } from '../utils/repo-target.js';
import { assertMachineExists } from './_validate.js';
import { settleRepoJob } from './repo-job-outcome.js';

type Action = 'enable' | 'disable' | 'status';

/** renet's exactBrowseStatus: one repository's opt-in, keyed by GUID. */
interface ExactBrowseRecord {
  name: string;
  enabled: boolean;
  enabledAt?: string;
  keyActive: boolean;
  cryptsetupVersion?: string;
  cryptsetupOk: boolean;
  listingSource?: string;
  takesEffect?: string;
  error?: string;
}

interface ExactBrowseOptions {
  machine?: string;
  yes?: boolean;
  debug?: boolean;
  skipRouterRestart?: boolean;
}

/** The verb's messages for a repository or a machine (`target`). */
function messagesOf(action: Action, target: string): RepoFunctionMessages {
  switch (action) {
    case 'enable':
      return {
        starting: t('commands.repo.exactBrowse.enable.starting', { target }),
        completed: t('commands.repo.exactBrowse.enable.completed'),
        failed: t('commands.repo.exactBrowse.enable.failed'),
      };
    case 'disable':
      return {
        starting: t('commands.repo.exactBrowse.disable.starting', { target }),
        completed: t('commands.repo.exactBrowse.disable.completed'),
        failed: t('commands.repo.exactBrowse.disable.failed'),
      };
    case 'status':
      return {
        starting: t('commands.repo.exactBrowse.status.starting', { target }),
        completed: t('commands.repo.exactBrowse.status.completed'),
        failed: t('commands.repo.exactBrowse.status.failed'),
      };
  }
}

/** The ref form: one job for the repository. A cluster-placed repository is refused with the reason, as `repo admin autostart` does. */
async function runForRef(action: Action, ref: string, options: ExactBrowseOptions): Promise<void> {
  const { repoKey, machineName, kubeCluster } = await resolveRepoRef(ref);
  if (kubeCluster) {
    throw new ValidationError(t('errors.cluster.dockerOnlyVerb', { verb: 'exact-browse' }));
  }
  if (action === 'enable' && !(await consentGiven(ref, options))) return;
  await executeRepoFunction(
    `repository_exact_browse_${action}`,
    repoKey,
    machineName,
    {},
    {
      debug: options.debug,
      skipRouterRestart: options.skipRouterRestart,
      captureOutput: true,
      job: {
        verb: `repo exact-browse ${action}`,
        steps: [planStep('renderExactBrowse', { action, target: ref })],
      },
    },
    messagesOf(action, ref)
  );
}

/** The `-m` form: `disable` turns it off for every repository on the machine, `status` reads every opted-in one. */
async function runForMachine(
  action: 'disable' | 'status',
  options: ExactBrowseOptions
): Promise<void> {
  const machine = options.machine;
  if (!machine) throw new ValidationError(t('errors.machineRequiredLocal'));
  await assertMachineExists(machine);
  const messages = messagesOf(action, machine);
  outputService.info(messages.starting);
  const verb = `repo exact-browse ${action}`;
  const outcome = await runCommandJob(
    verb,
    {
      functionName:
        action === 'disable'
          ? 'repository_exact_browse_disable_all'
          : 'repository_exact_browse_status',
      machineName: machine,
      params: {},
      debug: options.debug,
      skipRouterRestart: options.skipRouterRestart,
      captureOutput: true,
    },
    [planStep('renderExactBrowse', { action, target: machine })]
  );
  if (settleRepoJob(verb, outcome, outcome.result.error ?? messages.failed)) {
    outputService.success(messages.completed);
  }
}

/** Print what opting in accepts, always, then ask; without a terminal only `--yes` answers. */
async function consentGiven(ref: string, options: ExactBrowseOptions): Promise<boolean> {
  outputService.warn(t('commands.repo.exactBrowse.enable.tradeOff'));
  outputService.warn(t('commands.repo.exactBrowse.enable.lockdown'));
  if (options.yes) return true;
  if (await askConfirm(t('commands.repo.exactBrowse.enable.confirm', { repository: ref }))) {
    return true;
  }
  outputService.info(t('prompts.cancelled'));
  return false;
}

/** renet answers one object for a repository, an array for `status` of a machine and `{repositories}` for `disable-all`. */
function recordsOf(text: string): { records: ExactBrowseRecord[]; single: boolean } {
  const payload = parseCapturedJson<
    ExactBrowseRecord | ExactBrowseRecord[] | { repositories: ExactBrowseRecord[] }
  >(text);
  if (Array.isArray(payload)) return { records: payload, single: false };
  if ('repositories' in payload) return { records: payload.repositories, single: false };
  return { records: [payload], single: true };
}

const yesNo = (value: boolean): string => (value ? 'yes' : 'no');

type NamedRecord = Omit<ExactBrowseRecord, 'name'> & { repository: string; guid: string };

function printTable(records: NamedRecord[]): void {
  outputService.print(
    records.map((r) => ({
      repository: r.repository,
      guid: r.guid,
      enabled: yesNo(r.enabled),
      keyActive: yesNo(r.keyActive),
      cryptsetupOk: yesNo(r.cryptsetupOk),
      listingSource: r.listingSource ?? '-',
    })),
    'table'
  );
  for (const r of records) if (r.error) outputService.warn(`${r.repository}: ${r.error}`);
}

/** The text form: `enable` and `disable` of one repository say what happened to its key, everything else is the table. */
function renderText(action: string, target: string, records: NamedRecord[], single: boolean): void {
  if (action === 'enable') {
    if (records.some((r) => !r.keyActive)) {
      outputService.info(t('commands.repo.exactBrowse.enable.nextMount', { repository: target }));
    }
  } else if (action === 'disable' && single) {
    outputService.info(t('commands.repo.exactBrowse.disable.keyGone'));
  } else if (records.length === 0) {
    outputService.info(t('commands.repo.exactBrowse.empty', { machine: target }));
  } else {
    printTable(records);
  }
}

/** The `renderExactBrowse` step: print the record the job answered with. */
bindStepHandler('renderExactBrowse', async ({ output, params }) => {
  const text = requireStepOutput(output, 'repo exact-browse');
  if (text === undefined) return;
  const { records, single } = recordsOf(text);
  const resolve = createGuidResolver(await loadGuidMap());
  const named = records.map(({ name, ...rest }) => ({
    repository: resolve(name),
    guid: name,
    ...rest,
  }));
  const format = getOutputFormat();
  if (format === 'table') {
    renderText(String(params.action), String(params.target), named, single);
  } else {
    outputService.print(single ? named[0] : named, format);
  }
});

/** Run one verb and hand any failure to the shared handler. */
async function act(run: () => Promise<void>): Promise<void> {
  try {
    await run();
  } catch (error) {
    handleError(error);
  }
}

/** Register `repo exact-browse`. */
export function registerRepoExactBrowseCommand(repo: Command): void {
  const exactBrowse = repo
    .command('exact-browse')
    .summary(t('commands.repo.exactBrowse.descriptionShort'))
    .description(t('commands.repo.exactBrowse.description'));

  exactBrowse
    .command('enable')
    .summary(t('commands.repo.exactBrowse.enable.descriptionShort'))
    .description(t('commands.repo.exactBrowse.enable.description'))
    .argument('<ref>', t('options.repoRef'))
    .option('-y, --yes', t('options.yes'))
    .option('--debug', t('options.debug'))
    .option('--skip-router-restart', t('options.skipRouterRestart'))
    .action((ref: string, options: ExactBrowseOptions) =>
      act(() => runForRef('enable', ref, options))
    );

  exactBrowse
    .command('disable')
    .summary(t('commands.repo.exactBrowse.disable.descriptionShort'))
    .description(t('commands.repo.exactBrowse.disable.description'))
    .argument('[ref]', t('options.repoRef'))
    .option('-m, --machine <name>', t('commands.repo.machineOption'))
    .option('--debug', t('options.debug'))
    .option('--skip-router-restart', t('options.skipRouterRestart'))
    .action((ref: string | undefined, options: ExactBrowseOptions) =>
      act(() => (ref ? runForRef('disable', ref, options) : runForMachine('disable', options)))
    );

  exactBrowse
    .command('status')
    .summary(t('commands.repo.exactBrowse.status.descriptionShort'))
    .description(t('commands.repo.exactBrowse.status.description'))
    .argument('[ref]', t('options.repoRef'))
    .option('-m, --machine <name>', t('commands.repo.machineOption'))
    .option('--debug', t('options.debug'))
    .option('--skip-router-restart', t('options.skipRouterRestart'))
    .action((ref: string | undefined, options: ExactBrowseOptions) =>
      act(() => (ref ? runForRef('status', ref, options) : runForMachine('status', options)))
    );

  for (const verb of ['disable', 'status']) {
    rulesOn(exactBrowse, verb, [oneOf(['ref', 'machine'], { required: true })]);
  }
}
