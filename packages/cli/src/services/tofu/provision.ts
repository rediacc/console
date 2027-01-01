/**
 * Cloud Machine Provisioning
 *
 * Orchestrates the full create/destroy lifecycle for cloud-provisioned machines.
 * Uses OpenTofu for VM provisioning, then chains into the existing machine
 * bootstrap pipeline (add-machine → scan-keys → setup-machine → push-infra).
 */

import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { DEFAULTS, NETWORK_DEFAULTS } from '@rediacc/shared/config';
import { getConfigDir } from '@rediacc/shared/paths';
import { t } from '../../i18n/index.js';
import { ERROR_CODES } from '../../types/errors.js';
import { CliExitError, stateMismatch } from '../../utils/cli-exit-error.js';
import { askConfirm } from '../../utils/prompt.js';
import { readRemoteMachineId } from '../account/license-machine.js';
import { removeMachineAndPlace } from '../account/licensed-machines.js';
import { recordTrustedIdentityReported } from '../account/machine-identity.js';
import { getSubscriptionTokenState } from '../account/subscription-auth.js';
import { configService } from '../config/config-resources.js';
import { outputService } from '../core/output.js';
import { setExitCode } from '../core/request-context.js';
import { pendingExitCode, runCommandJob } from '../jobs/command-job.js';
import { outstandingSteps } from '../jobs/run-job.js';
import { type PlannedStep, planStep } from '../jobs/steps.js';
import { machineConnections } from '../machine/machine-connection.js';
import { removeMachineDnsRecords } from '../provision/infra-provision.js';
import { scanHostKeys, waitForSSH } from '../renet/machine-bootstrap.js';
import { acquireRemoteRenet, readSSHKey } from '../renet/renet-execution.js';
import { assertImagesNamed } from '../repo/orphan-repos.js';
import { TofuExecutor } from './executor.js';
import { assertPlanKeepsServers } from './plan-judge.js';
import { resolveProviderMapping } from './provider-resolver.js';
import { assertStateFolderOwn, recordStateOwner } from './state-owner.js';
import { generateTfJson } from './tf-generator.js';

const TOFU_BASE_DIR = join(getConfigDir(), 'tofu');

interface CreateOptions {
  region?: string;
  instanceType?: string;
  image?: string;
  sshUser?: string;
  baseDomain?: string;
  /** Full infra config to inherit (from source machine during backup push auto-provision). Overrides baseDomain. */
  inheritInfra?: import('../../types/index.js').InfraConfig;
  /** Skip infra configuration entirely. */
  noInfra?: boolean;
  debug?: boolean;
}

interface DestroyOptions {
  force?: boolean;
  debug?: boolean;
  /** Asked with the names of the repositories on the machine, when nothing speaks against the destroy. */
  mayGoOn?: (holds: readonly string[]) => Promise<boolean>;
}

function getTofuDir(machineName: string): string {
  return join(TOFU_BASE_DIR, machineName);
}

/**
 * Resolve infrastructure source from options or sibling machines.
 */
async function resolveInfraSource(
  machineName: string,
  options: CreateOptions
): Promise<Partial<import('../../types/index.js').InfraConfig> | undefined> {
  if (options.inheritInfra) return options.inheritInfra;
  if (options.baseDomain) return { baseDomain: options.baseDomain };

  const latestConfig = await configService.getLocalConfig();
  const sibling = Object.entries(latestConfig.machines).find(
    ([name, m]) => name !== machineName && m?.infra?.baseDomain
  );
  if (sibling?.[1]?.infra?.baseDomain) {
    outputService.info(t('commands.machine.provision.infraInherited', { source: sibling[0] }));
    return { baseDomain: sibling[1].infra.baseDomain };
  }
  return undefined;
}

/**
 * Load the SSH public key from config, reading from file if needed.
 */
async function loadSSHPublicKey(): Promise<{
  localConfig: Awaited<ReturnType<typeof configService.getLocalConfig>>;
  sshPublicKey: string;
}> {
  const localConfig = await configService.getLocalConfig();
  let sshPublicKey = localConfig.sshPublicKey;
  if (!sshPublicKey && localConfig.ssh.publicKeyPath) {
    const { readFile } = await import('node:fs/promises');
    sshPublicKey = (await readFile(localConfig.ssh.publicKeyPath, 'utf-8')).trim();
  }
  if (!sshPublicKey) {
    throw new Error(
      'SSH public key required for cloud provisioning. Set with: rdc config init <name> --ssh-key <path>'
    );
  }
  return { localConfig, sshPublicKey };
}

/**
 * The ticket steps of a provision's setup job: record the infra source, then push it. Both run when the job is seen
 * to succeed (the push is the recorded successor, J0b finding 2), so a ticket handed back early never pushes infra to
 * a machine whose setup has not finished. No infra source plans no step.
 */
async function provisionTailSteps(
  machineName: string,
  options: CreateOptions,
  address: { ipv4: string; ipv6: string | undefined }
): Promise<PlannedStep[]> {
  if (options.noInfra) return [];
  const infraSource = await resolveInfraSource(machineName, options);
  if (!infraSource?.baseDomain) {
    outputService.info(t('commands.machine.provision.noInfraHint'));
    return [];
  }
  outputService.info(t('commands.machine.provision.configuringInfra', { name: machineName }));
  const infra = { ...infraSource, publicIPv4: address.ipv4, publicIPv6: address.ipv6 };
  return [
    planStep('setMachineInfra', { machine: machineName, infra: JSON.stringify(infra) }),
    planStep('pushProvisionedInfra', { machine: machineName, debug: options.debug === true }),
  ];
}

/** The message of a failed setup job. A failure that carries no exit code (a failed step after a clean exit) is named for what it is, not as "code 0". */
export function setupFailureMessage(result: { exitCode: number; error?: string }): string {
  return result.exitCode === 0
    ? `Machine setup failed${result.error ? `: ${result.error}` : ''}`
    : `Machine setup exited with code ${result.exitCode}`;
}

/** The bootstrap upload stays outside the job (renet must be on the machine first), then one `setup` job. */
async function runProvisionSetupJob(
  machineName: string,
  options: CreateOptions,
  steps: PlannedStep[]
) {
  const localConfig = await configService.getLocalConfig();
  const machine = await configService.getLocalMachine(machineName);
  const sshPrivateKey =
    localConfig.sshPrivateKey ?? (await readSSHKey(localConfig.ssh.privateKeyPath));
  await acquireRemoteRenet('provision', localConfig, machine, sshPrivateKey, {
    debug: options.debug,
    explicitSetup: true,
    machineName,
  });
  return runCommandJob(
    'machine provision',
    {
      functionName: 'setup',
      machineName,
      commandKind: {
        name: 'setup',
        args: {
          datastore: machine.datastore ?? NETWORK_DEFAULTS.DATASTORE_PATH,
          'datastore-size': localConfig.datastoreSize ?? NETWORK_DEFAULTS.DATASTORE_SIZE,
        },
      },
      debug: options.debug,
    },
    steps
  );
}

/**
 * Create a cloud machine via OpenTofu and bootstrap it.
 *
 * Flow: tofu apply → wait SSH → add-machine → scan-keys → setup-machine → [push-infra]
 */
export async function createCloudMachine(
  machineName: string,
  providerName: string,
  options: CreateOptions = {}
): Promise<void> {
  const config = await configService.getCurrent();
  if (!config) throw new Error('No active config');

  const providerConfig = config.resources?.cloudProviders?.[providerName];
  if (!providerConfig) {
    throw new Error(t('commands.machine.provision.providerRequired', { name: providerName }));
  }

  const tofuDir = getTofuDir(machineName);
  const known = config.resources?.machines?.[machineName];
  await assertStateFolderOwn(
    tofuDir,
    { configId: config.id, addresses: known ? [known.ip] : [] },
    (found) =>
      t('commands.machine.provision.foreignState', { name: machineName, found, folder: tofuDir })
  );

  const mapping = resolveProviderMapping(providerConfig);
  const { sshPublicKey } = await loadSSHPublicKey();

  await TofuExecutor.resolveBinary();

  const tfConfig = generateTfJson({
    machineName,
    mapping,
    apiToken: providerConfig.apiToken,
    sshPublicKey,
    overrides: { region: options.region, instanceType: options.instanceType, image: options.image },
  });

  const executor = new TofuExecutor(tofuDir);
  await executor.writeConfig(tfConfig);
  await recordStateOwner(tofuDir, config.id);

  const providerLabel =
    providerConfig.provider ?? providerConfig.source ?? DEFAULTS.CLOUD.UNKNOWN_PROVIDER;
  const regionLabel = options.region ?? mapping.defaults?.[mapping.regionAttr] ?? '';
  outputService.info(
    t('commands.machine.provision.provisioning', {
      name: machineName,
      provider: providerLabel,
      region: regionLabel,
    })
  );

  await executor.init({ debug: options.debug });
  await executor.apply(
    (changes) =>
      assertPlanKeepsServers(changes, {
        mapping,
        lost: (resources) =>
          t('commands.machine.provision.wouldReplace', { name: machineName, resources }),
        unknown: (resources) =>
          t('services.planGuard.unknownProvider', { provider: mapping.source, resources }),
        ask: (resources) => askConfirm(t('services.planGuard.confirm', { resources })),
        declined: t('services.planGuard.declined'),
      }),
    { debug: options.debug }
  );

  const outputs: Partial<Record<string, { value: unknown }>> = await executor.getOutputs();
  const ipv4 = String(outputs.ipv4?.value ?? '');
  const ipv6Raw = outputs.ipv6?.value ? String(outputs.ipv6.value) : undefined;
  const ipv6 = ipv6Raw?.split('/')[0];

  if (!ipv4) throw new Error('OpenTofu apply succeeded but no IPv4 address in outputs');

  outputService.info(t('commands.machine.provision.waitingSSH'));
  const sshUser = options.sshUser ?? providerConfig.sshUser ?? DEFAULTS.CLOUD.SSH_USER;
  const sshPort = DEFAULTS.SSH.PORT;
  await waitForSSH(ipv4, sshPort);
  outputService.info(t('commands.machine.provision.sshReady'));

  await configService.addMachine(machineName, { ip: ipv4, user: sshUser, port: sshPort });
  try {
    const keyscan = await scanHostKeys(ipv4, sshPort);
    await configService.updateMachine(machineName, { knownHosts: keyscan });
    // rdc created this VM and read its key on first contact: a trusted path, so the console needs no admin confirmation (PLAN-config-unlock-security Design F3).
    await recordTrustedIdentityReported(machineName, keyscan, 'rdc-provision', (message) =>
      outputService.warn(message)
    );
  } catch (error) {
    outputService.warn(
      `${t('commands.machine.scanKeys.noKeys', { name: machineName })}: ${error instanceof Error ? error.message : String(error)}`
    );
  }

  outputService.info(t('commands.machine.provision.settingUp'));
  const steps = await provisionTailSteps(machineName, options, { ipv4, ipv6 });
  const outcome = await runProvisionSetupJob(machineName, options, steps);
  if (outcome.kind === 'pending') {
    const code = pendingExitCode(outcome);
    if (code !== undefined) setExitCode(code);
    return;
  }
  if (!outcome.result.success) {
    const exitCode = outcome.result.exitCode > 0 ? outcome.result.exitCode : 1;
    const message = setupFailureMessage(outcome.result);
    outputService.warn(message);
    throw new CliExitError(ERROR_CODES.INFRA_FAILED, message, { exitCode });
  }

  const unfinished = outstandingSteps(outcome.steps);
  if (unfinished.length > 0) {
    outputService.warn(
      t('commands.job.stepsUnfinished', { verb: 'machine provision', steps: unfinished.join(', ') })
    );
    setExitCode(1);
    return;
  }

  outputService.success(t('commands.machine.provision.completed', { name: machineName, ip: ipv4 }));
}

/**
 * Clean up DNS records and remove machine from config.
 * Best-effort: failures don't block the deprovision flow.
 */
async function cleanupMachineResources(
  machineName: string,
  activatedMachineId?: string
): Promise<void> {
  try {
    const localConfig = await configService.getLocalConfig();
    const machine = localConfig.machines[machineName];
    if (machine?.infra) {
      const deleted = await removeMachineDnsRecords(machineName, machine.infra, localConfig);
      if (deleted > 0) {
        outputService.info(t('commands.machine.deprovision.dnsCleanedUp', { count: deleted }));
      }
    }
  } catch (error) {
    // Best-effort, and said: the records may still be there.
    const message = error instanceof Error ? error.message : String(error);
    outputService.warn(t('commands.machine.deprovision.dnsCleanupFailed', { message }));
  }

  try {
    await removeMachineAndPlace(machineName, activatedMachineId);
  } catch {
    // Machine may not exist in config if only partially created
  }
}

/**
 * Read the machine code the plan counts, while the machine still answers over SSH. Undefined when there is no login or
 * the code cannot be read; the codes in the settings are used then.
 */
async function readActivatedMachineId(machineName: string): Promise<string | undefined> {
  if (getSubscriptionTokenState().kind !== 'ready') return undefined;
  try {
    const localConfig = await configService.getLocalConfig();
    const machine = localConfig.machines[machineName];
    if (!machine) return undefined;
    const sshPrivateKey =
      localConfig.sshPrivateKey ?? (await readSSHKey(localConfig.ssh.privateKeyPath));
    const lease = await machineConnections.acquireFor(machine, sshPrivateKey);
    try {
      return await readRemoteMachineId(lease.sftp);
    } finally {
      lease.release();
    }
  } catch {
    return undefined;
  }
}

/**
 * Refuse a destroy that could take a repository of another config. The state folder is found by the machine's name
 * alone, so the server it destroys must be the one this config has under that name, and each image there must be one
 * this config names. `--force` changes nothing here.
 *
 * @returns the names of the repositories on it, by the machine's own list.
 */
async function assertDestroysOwnMachine(
  name: string,
  executor: TofuExecutor,
  debug: boolean | undefined
): Promise<string[]> {
  const unlisted = (error: string): string =>
    t('commands.machine.deprovision.imagesUnlisted', { name, error });
  const machine = (await configService.getLocalConfig()).machines[name];
  if (!machine) throw stateMismatch(t('commands.machine.deprovision.notInConfig', { name }));
  const { ip } = machine;
  let outputs: Partial<Record<string, { value: unknown }>>;
  try {
    outputs = await executor.getOutputs();
  } catch (error) {
    throw stateMismatch(unlisted(error instanceof Error ? error.message : String(error)));
  }
  const addresses = [outputs.ipv4, outputs.ipv6]
    .filter((output) => output?.value)
    .map((output) => String(output?.value).split('/')[0]);
  if (!addresses.includes(ip)) {
    const found = addresses.join(', ') || '-';
    throw stateMismatch(t('commands.machine.deprovision.otherServer', { name, ip, found }));
  }
  const { holds } = await assertImagesNamed(
    name,
    {
      unnamed: (count, images) =>
        t('commands.machine.deprovision.unnamedImages', { name, count, images }),
      deleted: (count, apps) =>
        t('commands.machine.deprovision.deletedApps', { name, count, apps }),
      unnamedKube: (count, apps) =>
        t('commands.machine.deprovision.unnamedKube', { name, count, apps }),
      putAside: (count, copies, command) =>
        t('commands.machine.deprovision.putAside', { name, count, copies, command }),
      unlisted,
    },
    { debug }
  );
  return holds;
}

/**
 * Destroy a cloud-provisioned machine via OpenTofu and remove from config. False when `mayGoOn` says no, and nothing has
 * happened then.
 */
export async function destroyCloudMachine(
  machineName: string,
  options: DestroyOptions = {}
): Promise<boolean> {
  const tofuDir = getTofuDir(machineName);

  if (!existsSync(tofuDir)) {
    throw new Error(t('commands.machine.deprovision.noState', { name: machineName }));
  }

  const executor = new TofuExecutor(tofuDir);
  const holds = await assertDestroysOwnMachine(machineName, executor, options.debug);
  if (options.mayGoOn && !(await options.mayGoOn(holds))) return false;

  outputService.info(t('commands.machine.deprovision.destroying', { name: machineName }));
  const activatedMachineId = await readActivatedMachineId(machineName);

  try {
    await executor.destroy({ debug: options.debug });
  } catch (error) {
    if (!options.force) throw error;
    // --force: warn but continue with config removal and cleanup
    outputService.warn(
      t('commands.machine.deprovision.destroyFailed', {
        name: machineName,
        error: error instanceof Error ? error.message : String(error),
      })
    );
  }

  await cleanupMachineResources(machineName, activatedMachineId);

  // Clean up tofu state
  await executor.cleanup();

  outputService.success(t('commands.machine.deprovision.completed', { name: machineName }));
  return true;
}
