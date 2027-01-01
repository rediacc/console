import { DEFAULTS, NETWORK_DEFAULTS } from '@rediacc/shared/config';
import { WK_DATASTORE_PATH } from '@rediacc/shared/config/well-known.generated';
import { type Command, Option } from 'commander';
import { t } from '../../i18n/index.js';
import { confirmLicenseContact } from '../../services/account/license-contact.js';
import { removalNoteFor, removeMachineAndPlace } from '../../services/account/licensed-machines.js';
import { configService } from '../../services/config/config-resources.js';
import { outputService } from '../../services/core/output.js';
import { setExitCode } from '../../services/core/request-context.js';
import { pendingExitCode, runCommandJob } from '../../services/jobs/command-job.js';
import { bindStepHandler, planStep } from '../../services/jobs/steps.js';
import { machineConnections } from '../../services/machine/machine-connection.js';
import { guardMachineRemoval } from '../../services/machine/machine-remove-guard.js';
import { pushInfraConfig } from '../../services/provision/infra-provision.js';
import { infraPushFailed } from '../../services/provision/infra-push-failed.js';
import { acquireRemoteRenet, readSSHKey } from '../../services/renet/renet-execution.js';
import { REMOTE_RENET_PATH } from '../../services/renet/renet-provisioner.js';
import { deployAllRepoKeys } from '../../services/repo/repo-key-deployment.js';
import { warnWithoutApps } from '../../services/serve/apps-at-hand.js';
import { ERROR_CODES } from '../../types/errors.js';
import { EXIT_CODES, type OutputFormat } from '../../types/index.js';
import { CliExitError } from '../../utils/cli-exit-error.js';
import { handleError } from '../../utils/errors.js';
import {
  classifyKeyChange,
  fingerprint,
  identityFingerprint,
  scanHostKeys,
  shortFingerprint,
} from '../../utils/host-keys.js';
import { registerAdd } from './add.js';
import { convergeAfterSetup, endSetup } from './converge.js';
import { registerFingerprint } from './fingerprint.js';
import { reposOn, settleMachineRepos } from './provision.js';

/** Exported for tests: re-deploy repo keys, re-apply access keys, and push infra after a successful setup. */
export async function postSetupMachineTasks(name: string, debug?: boolean): Promise<void> {
  warnWithoutApps('machineSetup', name);
  // Deploy all per-repo SSH keys to the newly set up machine
  try {
    const deployed = await deployAllRepoKeys(name);
    if (deployed > 0) {
      outputService.info(`Deployed ${deployed} repo SSH keys to ${name}`);
    }
  } catch (error) {
    // non-fatal, but visible: a repo whose key was not re-deployed keeps a line without --guid
    outputService.warn(
      `Repo SSH key deployment to ${name} failed: ${error instanceof Error ? error.message : String(error)}`
    );
  }

  // Re-apply the config's access keys (PLAN-ssh-key-source-ranges Design 4): non-fatal, but visible, since a machine left without its access lines refuses the hosted executor.
  try {
    const { pushAccess } = await import('../../services/machine/access-push.js');
    const report = await pushAccess(name);
    if (report.written) {
      outputService.info(t('commands.machine.access.push.success', { name, path: report.path }));
    }
  } catch (error) {
    outputService.warn(
      t('commands.machine.access.push.setupFailed', {
        name,
        error: error instanceof Error ? error.message : String(error),
      })
    );
  }

  // Auto push-infra if machine has infra configured
  try {
    const postSetupConfig = await configService.getLocalConfig();
    const postSetupMachine = postSetupConfig.machines[name];
    if (postSetupMachine?.infra?.baseDomain) {
      outputService.info(t('commands.machine.provision.configuringInfra', { name }));
      await pushInfraConfig(name, { debug, onRefusal: 'warn' });
    }
  } catch (error) {
    // non-fatal, but visible: without its proxy the apps of the machine are not reachable
    outputService.warn(infraPushFailed(name, error));
  }
}

/**
 * Report what a scan did to each pinned algorithm.
 *
 * Replacing an existing pin and pinning a key for the first time are very
 * different acts, and printing one line for both hides the security-relevant
 * case. Only prints per-key detail when something was actually replaced, so the
 * ordinary re-scan stays quiet.
 */
function reportKeyChanges(machineName: string, previous: string, scanned: string): void {
  const changes = classifyKeyChange(previous, scanned);
  const replaced = changes.filter((c) => c.kind === 'replaced');

  if (replaced.length === 0) {
    outputService.success(t('commands.machine.scanKeys.keysScanned', { name: machineName }));
    return;
  }

  outputService.warn(
    t('commands.machine.scanKeys.replaced', { name: machineName, count: replaced.length })
  );
  for (const c of changes) {
    if (c.kind === 'replaced' && c.oldKey) {
      outputService.print(
        `  ${c.type.padEnd(22)} REPLACED  ${shortFingerprint(c.oldKey)} -> ${shortFingerprint(c.newKey)}`
      );
    } else {
      outputService.print(
        `  ${c.type.padEnd(22)} ${c.kind === 'pinned' ? 'pinned (new)' : 'unchanged'}`
      );
    }
  }
}

async function scanSingleMachine(machineName: string): Promise<void> {
  const machine = await configService.getLocalMachine(machineName);
  const previous = machine.knownHosts ?? '';
  let keyscan: string;
  try {
    keyscan = await scanHostKeys(machine.ip, machine.port ?? DEFAULTS.SSH.PORT);
  } catch (error) {
    // The scan is this command's whole purpose: a failed one exits nonzero (NETWORK_ERROR), so a script or CI step can see it.
    throw new CliExitError(ERROR_CODES.NETWORK_ERROR, scanFailure(machineName, error), {
      retryable: true,
    });
  }
  await configService.updateMachine(machineName, { knownHosts: keyscan });
  reportKeyChanges(machineName, previous, keyscan);
}

/**
 * What a `--dry-run` scan read from one machine, written nowhere. `fingerprint` is the identity
 * fingerprint the account server records (identityFingerprint); `knownHosts` the lines a confirming
 * admin writes into the config; each key carries what a real scan would do to its pin.
 */
export interface HostKeyReport {
  name: string;
  fingerprint: string;
  knownHosts: string;
  keys: { type: string; fingerprint: string; change: 'pinned' | 'unchanged' | 'replaced' }[];
}

function hostKeyReport(name: string, previous: string, keyscan: string): HostKeyReport {
  return {
    name,
    fingerprint: identityFingerprint(keyscan) ?? '',
    knownHosts: keyscan,
    keys: classifyKeyChange(previous, keyscan).map((c) => ({
      type: c.type,
      fingerprint: fingerprint(c.newKey),
      change: c.kind,
    })),
  };
}

function printReportTable(report: HostKeyReport): void {
  for (const key of report.keys) {
    outputService.print(`${report.name}  ${key.type.padEnd(22)} ${key.fingerprint}  ${key.change}`);
  }
}

/**
 * `scan-keys <name> --dry-run`: read the host keys and print them with their fingerprints, leaving
 * the config alone. The web console runs this through the executor (Design F3): the scan is a
 * report a member sends to the account server, and an admin confirms the fingerprint before the
 * lines are written.
 */
async function dryRunSingleMachine(machineName: string, format: OutputFormat): Promise<void> {
  const machine = await configService.getLocalMachine(machineName);
  let keyscan: string;
  try {
    keyscan = await scanHostKeys(machine.ip, machine.port ?? DEFAULTS.SSH.PORT);
  } catch (error) {
    throw new CliExitError(ERROR_CODES.NETWORK_ERROR, scanFailure(machineName, error), {
      retryable: true,
    });
  }
  const report = hostKeyReport(machineName, machine.knownHosts ?? '', keyscan);
  if (format === 'table') printReportTable(report);
  else outputService.print(report, format);
}

async function dryRunAllMachines(format: OutputFormat): Promise<void> {
  const machines = await configService.listMachines();
  const rows: (HostKeyReport | ScanKeysRow)[] = [];
  const failed: string[] = [];
  for (const m of machines) {
    try {
      const keyscan = await scanHostKeys(m.config.ip, m.config.port ?? DEFAULTS.SSH.PORT);
      const report = hostKeyReport(m.name, m.config.knownHosts ?? '', keyscan);
      if (format === 'table') printReportTable(report);
      rows.push(report);
    } catch (error) {
      outputService.warn(scanFailure(m.name, error));
      failed.push(scanFailure(m.name, error));
      rows.push({
        name: m.name,
        ok: false,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }
  if (failed.length > 0) outputService.fail(EXIT_CODES.NETWORK_ERROR, failed.join('; '));
  if (format !== 'table') outputService.print(rows, format);
}

/** The "could not scan" line with the scan's own reason appended. */
function scanFailure(name: string, error: unknown): string {
  const reason = error instanceof Error ? error.message : String(error);
  return `${t('commands.machine.scanKeys.noKeys', { name })}: ${reason}`;
}

/** One machine's outcome in the all-machines scan; `-o json` prints these rows. */
interface ScanKeysRow {
  name: string;
  ok: boolean;
  error?: string;
}

async function scanAllMachines(format: OutputFormat): Promise<void> {
  const machines = await configService.listMachines();
  const rows: ScanKeysRow[] = [];
  for (const m of machines) {
    try {
      const previous = m.config.knownHosts ?? '';
      const keyscan = await scanHostKeys(m.config.ip, m.config.port ?? DEFAULTS.SSH.PORT);
      await configService.updateMachine(m.name, { knownHosts: keyscan });
      // Stay one line per machine in the bulk case unless a pin was actually replaced, which is worth interrupting the summary for.
      if (classifyKeyChange(previous, keyscan).some((c) => c.kind === 'replaced')) {
        reportKeyChanges(m.name, previous, keyscan);
      } else {
        outputService.info(t('commands.machine.scanKeys.keysScanned', { name: m.name }));
      }
      rows.push({ name: m.name, ok: true });
    } catch (error) {
      outputService.warn(scanFailure(m.name, error));
      rows.push({
        name: m.name,
        ok: false,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }
  const scanned = rows.filter((r) => r.ok).length;
  // Any machine that failed makes the run fail, after every machine was tried. Recorded before the summary line or the JSON rows print (the rows only print in json/yaml formats; the table prints the summary and the per-machine warnings), so the JSON envelope says success:false and names each failed machine beside the rows.
  const failed = rows.filter((r) => !r.ok);
  if (failed.length > 0) {
    outputService.fail(
      EXIT_CODES.NETWORK_ERROR,
      failed.map((r) => scanFailure(r.name, r.error)).join('; ')
    );
  }
  if (format === 'table') {
    outputService.success(
      t('commands.machine.scanKeys.completed', { count: scanned, total: machines.length })
    );
  } else {
    outputService.print(rows, format);
  }
}

/** Say which deleted apps the machine still keeps: without it in the config nobody can bring them back from here, or end them. */
async function nameKeptDisks(machine: string): Promise<void> {
  const kept = (await configService.listArchivedRepositories()).filter(
    (r) => r.asideOn === machine
  );
  if (kept.length === 0) return;
  const disks = kept.map((r) => `${r.name} (${r.repositoryGuid})`).join(', ');
  outputService.warn(t('commands.machine.remove.keptDisks', { machine, disks }));
}

/** `machine remove <name>`, deregister a machine from the config. */
function registerRemove(machine: Command): void {
  machine
    .command('remove')
    .argument('<name>', t('options.name'))
    .summary(t('commands.machine.remove.descriptionShort'))
    .description(t('commands.machine.remove.description'))
    .option('-y, --yes', t('options.yes'))
    .option('--force', t('commands.machine.remove.forceOption'))
    .option('--archive-repos', t('commands.machine.deprovision.optionArchiveRepos'))
    .action(
      async (name: string, options: { yes?: boolean; force?: boolean; archiveRepos?: boolean }) => {
        try {
          // Read before the machine leaves the config: afterwards its repos still name it, and nothing else can (#f9759988).
          const repoKeys = await reposOn(name);
          // Refuse (exit 12) if repositories are still placed on this machine, unless --force or --archive-repos. Runs before the confirm so we fail fast and teaching.
          await guardMachineRemoval(name, options.force, options.archiveRepos === true);
          await nameKeptDisks(name);
          if (!options.yes) {
            const { askConfirm } = await import('../../utils/prompt.js');
            const confirmed = await askConfirm(
              `${t('commands.machine.remove.confirm', { name })} ${await removalNoteFor(name)}`
            );
            if (!confirmed) {
              outputService.info(t('status.cancelled'));
              return;
            }
          }
          await removeMachineAndPlace(name);
          outputService.success(t('commands.machine.remove.success', { name }));
          if (options.archiveRepos === true) {
            await settleMachineRepos(name, repoKeys, true);
          } else if (repoKeys.length > 0) {
            // --force: the guard already named the repos; add how to archive them.
            outputService.info(t('commands.machine.deprovision.reposLeftHint'));
          }
        } catch (error) {
          handleError(error);
        }
      }
    );
}

/** `machine list`, list registered machines. */
function registerList(machine: Command, program: Command): void {
  machine
    .command('list')
    .summary(t('commands.machine.list.descriptionShort'))
    .description(t('commands.machine.list.description'))
    .option('--search <text>', t('options.searchInName'))
    // Closed set: --sort keys are exactly the columns of the output rows below.
    .addOption(
      new Option('--sort <field>', t('options.sortByField')).choices([
        'name',
        'ip',
        'user',
        'port',
        'datastore',
      ])
    )
    .option('--desc', t('options.sortDescending'))
    .action(async (options: { search?: string; sort?: string; desc?: boolean }) => {
      try {
        const machines = await configService.listMachines();
        const format = program.opts().output as OutputFormat;

        // The hint is a table-mode courtesy. Every machine-readable format falls
        // through to print() so a consumer gets {"success":true,"data":[]} rather
        // than zero bytes on stdout.
        if (machines.length === 0 && format === 'table') {
          outputService.info(t('commands.machine.list.noMachines'));
          return;
        }

        let rows = machines.map((m) => ({
          name: m.name,
          ip: m.config.ip,
          user: m.config.user,
          port: m.config.port ?? DEFAULTS.SSH.PORT,
          datastore: m.config.datastore ?? NETWORK_DEFAULTS.DATASTORE_PATH,
        }));

        if (options.search) {
          const term = options.search.toLowerCase();
          rows = rows.filter((r) => r.name.toLowerCase().includes(term));
        }
        if (options.sort) {
          const key = options.sort as keyof (typeof rows)[number];
          rows.sort((a, b) => String(a[key]).localeCompare(String(b[key])));
          if (options.desc) rows.reverse();
        }

        outputService.print(rows, format);
      } catch (error) {
        handleError(error);
      }
    });
}

/** `machine scan-keys [name]`, pin SSH host keys for one or all machines. */
function registerScanKeys(machine: Command, program: Command): void {
  machine
    .command('scan-keys')
    .argument('[name]', t('options.name'))
    .summary(t('commands.machine.scanKeys.descriptionShort'))
    .description(t('commands.machine.scanKeys.description'))
    .option('--dry-run', t('options.dryRun'))
    .action(async (name: string | undefined, options: { dryRun?: boolean }) => {
      try {
        const format = program.opts().output as OutputFormat;
        if (options.dryRun) {
          await (name ? dryRunSingleMachine(name, format) : dryRunAllMachines(format));
        } else if (name) {
          await scanSingleMachine(name);
        } else {
          await scanAllMachines(format);
        }
      } catch (error) {
        handleError(error);
      }
    });
}

/** The converge session of a setup that ran as a job: its own lease, since the bootstrap one is long gone. */
async function withSetupSession<T>(
  machine: string,
  params: { datastore?: string; routerRefreshDue: boolean },
  run: (session: Parameters<typeof convergeAfterSetup>[1]) => Promise<T>
): Promise<T> {
  const lease = await machineConnections.acquire(machine);
  try {
    return await run({
      sftp: lease.sftp,
      remoteRenetPath: REMOTE_RENET_PATH,
      datastore: params.datastore,
      routerRefreshDue: params.routerRefreshDue,
      host: `${lease.machine.ip}:${lease.machine.port ?? DEFAULTS.SSH.PORT}`,
    });
  } finally {
    lease.release();
  }
}

function setupSessionParams(params: Record<string, unknown>): {
  datastore?: string;
  routerRefreshDue: boolean;
} {
  return {
    datastore: typeof params.datastore === 'string' ? params.datastore : undefined,
    routerRefreshDue: params.routerRefreshDue === true,
  };
}

bindStepHandler('postSetupMachineTasks', ({ machine, params }) => {
  outputService.success(t('commands.machine.setup.completed', { machine }));
  return postSetupMachineTasks(machine, params.debug === true);
});

bindStepHandler('convergeAfterSetup', async ({ machine, params, own }) => {
  const ending = await withSetupSession(machine, setupSessionParams(params), (session) =>
    convergeAfterSetup(machine, session, {
      converge: params.converge !== false,
      debug: params.debug === true,
    })
  );
  if (ending) endSetup(machine, ending, own === true);
});

bindStepHandler('settleSetupFailed', async ({ machine, params, exitCode }) => {
  // No converge on a failed setup, but the router still follows the installed binary.
  await withSetupSession(machine, setupSessionParams(params), (session) =>
    convergeAfterSetup(machine, session, { converge: false })
  );
  outputService.error(
    t('commands.machine.setup.failed', { machine, error: `exit code ${exitCode ?? 1}` })
  );
  setExitCode(exitCode !== undefined && exitCode > 0 ? exitCode : 1);
});

/** `machine setup <name>`, install renet and prepare the machine. */
function registerSetup(machine: Command): void {
  machine
    .command('setup')
    .argument('<name>', t('options.name'))
    .summary(t('commands.machine.setup.descriptionShort'))
    .description(t('commands.machine.setup.description'))
    .option(
      '--datastore-path <path>',
      t('commands.machine.setup.datastoreOption'),
      WK_DATASTORE_PATH
    )
    .option('--datastore-size <size>', t('commands.machine.setup.datastoreSizeOption'), '95%')
    .option('--no-converge', t('commands.machine.setup.noConvergeOption'))
    .option('--offline', t('commands.machine.setup.offlineOption'))
    .option('--debug', t('options.debug'))
    .action(async (name: string, options) => {
      try {
        const localConfig = await configService.getLocalConfig();
        const machineObj = await configService.getLocalMachine(name);
        await confirmLicenseContact();
        const sshPrivateKey =
          localConfig.sshPrivateKey ?? (await readSSHKey(localConfig.ssh.privateKeyPath));

        outputService.info(t('commands.machine.setup.starting', { machine: name }));

        // The bootstrap upload stays outside the job (PLAN-detached-jobs section 14): the job is renet's own `setup`, so
        // renet must already be on the machine. The router refresh waits for the converge pass (convergeAfterSetup).
        const { routerRefreshDue } = await acquireRemoteRenet(
          'provision',
          localConfig,
          machineObj,
          sshPrivateKey,
          {
            debug: options.debug,
            deferRouterRefresh: true,
            explicitSetup: true,
            machineName: name,
          }
        );

        const datastoreSize =
          options.datastoreSize === NETWORK_DEFAULTS.DATASTORE_SIZE
            ? (localConfig.datastoreSize ?? NETWORK_DEFAULTS.DATASTORE_SIZE)
            : options.datastoreSize;
        const session = {
          machine: name,
          datastore: options.datastorePath,
          routerRefreshDue: routerRefreshDue === true,
        };

        // One `setup` job. Its tails are ticket steps: the post-setup tasks and the converge pass on success, the router
        // refresh on failure, so a ticket handed back before setup ended never runs them early.
        const outcome = await runCommandJob(
          'machine setup',
          {
            functionName: 'setup',
            machineName: name,
            commandKind: {
              name: 'setup',
              args: {
                datastore: options.datastorePath,
                'datastore-size': datastoreSize,
                ...(options.offline === true ? { offline: true } : {}),
              },
            },
            debug: options.debug,
          },
          [
            planStep('postSetupMachineTasks', { machine: name, debug: options.debug === true }),
            planStep('convergeAfterSetup', {
              ...session,
              converge: options.converge !== false,
              debug: options.debug === true,
            }),
            planStep('settleSetupFailed', session),
          ]
        );
        if (outcome.kind === 'pending') {
          const code = pendingExitCode(outcome);
          if (code !== undefined) setExitCode(code);
        }
      } catch (error) {
        handleError(error);
      }
    });
}

/** Register `machine add/fingerprint/remove/list/scan-keys/setup` on the machine noun. */
export function registerMachineRegistrationCommands(machine: Command, program: Command): void {
  registerAdd(machine, program);
  registerFingerprint(machine, program);
  registerRemove(machine);
  registerList(machine, program);
  registerScanKeys(machine, program);
  registerSetup(machine);
}
