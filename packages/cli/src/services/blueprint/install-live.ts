/**
 * The real machine, config and engine behind an install.
 *
 * Every call goes through the services the repository commands use. The install itself is one job of the engine, whose steps give back what rdc made when it fails (install-settle.ts). Neither the output of a job nor the words of a service reach a person or a model, because a program may print a password.
 */

import { randomUUID } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';
import { isRenetFunction } from '@rediacc/shared/renet-contract';
import type { ListResult } from '@rediacc/shared/renet-contract/data/list-types.generated';
import { type ContainerInfo, getMachineContainers } from '@rediacc/shared/services/machine';
import { PLAN_LIMITS } from '@rediacc/shared/subscription';
import { z } from 'zod';
import { assertResourceName } from '../../utils/config-schema.js';
import { shellQuote } from '../../utils/shell-quote.js';
import { generateSSHKeyPair } from '../../utils/ssh-keygen.js';
import { defaultRpoDeps } from '../backup/backup-rpo-plan.js';
import { configService } from '../config/config-resources.js';
import { outputService } from '../core/output.js';
import { currentRequestContext, setExitCode } from '../core/request-context.js';
import { requestNetworkIdAuto } from '../executor/executor-factory.js';
import { parseCapturedJson } from '../executor/renet-output.js';
import type { ExecuteResult } from '../executor/types.js';
import {
  type CommandJobOutcome,
  JobDispatchedError,
  pendingExitCode,
  runCommandJob,
} from '../jobs/command-job.js';
import { type PlannedStep, planStep } from '../jobs/steps.js';
import { machineConnections } from '../machine/machine-connection.js';
import { fetchMachineStatus } from '../machine/machine-status.js';
import {
  RENET_LICENSE_REQUIRED_CODE,
  RENET_LICENSE_REQUIRED_EXIT_CODE,
} from '../renet/renet-license-contract.js';
import { REMOTE_RENET_PATH } from '../renet/renet-provisioner.js';
import { repoDatastorePath } from '../repo/repo-location.js';
import { assertNoSlugCollision } from '../repo/repo-slug-collision.js';
import {
  failureIn,
  INSTALL,
  INSTALL_STATUS,
  installedIn,
  installParams,
} from './install-engine.js';
import { giveBack, settleFailedInstall } from './install-settle.js';
import { causeCode } from './install-texts.js';
import {
  type BlueprintEngine,
  CUT_OFF,
  type InstallDeps,
  type InstallEnd,
  type InstallMachine,
  type MachineFacts,
  NO_ANSWER,
  NO_JOB,
  type RepoTarget,
} from './install-types.js';
import { call, MachineCallError } from './machine-call.js';

/** The name the hold has in the contract of the engine. */
const ROUTE_HOLD = 'repository_route_hold';

/** Runs services of other commands without their progress lines and warnings. */
async function quietly<T>(run: () => Promise<T>): Promise<T> {
  const wasQuiet = outputService.isQuiet();
  const warnings = outputService.getWarnings();
  const count = warnings.length;
  outputService.setQuiet(true);
  try {
    return await run();
  } finally {
    outputService.setQuiet(wasQuiet);
    warnings.length = count;
  }
}

const AS_ROOT = 'if [ "$(id -u)" = 0 ]; then S=""; else S="sudo -n"; fi; $S sh -c';

/** Runs a fixed script of the machine itself as root, with quoted arguments. None of them touches the folder of an app. */
async function script(machineName: string, text: string, args: string[]): Promise<string> {
  const lease = await machineConnections.acquire(machineName);
  try {
    const chunks: Buffer[] = [];
    const command = [AS_ROOT, ...[text, 'sh', ...args].map(shellQuote)].join(' ');
    const code = await lease.sftp.execStreaming(command, {
      onStdout: (chunk) => chunks.push(chunk),
    });
    if (code !== 0) throw new MachineCallError('script');
    return Buffer.concat(chunks).toString('utf8');
  } finally {
    lease.release();
  }
}

async function datastoreOf(repo: string, machineName: string): Promise<string> {
  const { machines } = await configService.getLocalConfig();
  return repoDatastorePath(repo, machines[machineName]?.datastore);
}

/** The records of a script, each a line of fields; a text without the last record was cut off. */
function records(text: string): string[][] {
  const lines = text.split('\n').map((line) => line.split('\t'));
  if (!lines.some(([type]) => type === 'end')) throw new MachineCallError('script');
  return lines;
}

const FACTS_SCRIPT = `printf 'memory\\t%s\\n' "$(awk '/^MemAvailable:/ {printf "%.0f", $2 * 1024}' /proc/meminfo)"
printf 'disk\\t%s\\n' "$(df -B1 --output=avail "$1" | tail -n 1 | tr -d ' ')"
if list=$(ss -Hlntup 2>/dev/null); then
  printf '%s\\n' "$list" | awk 'NF >= 6 {printf "listener\\t%s\\t%s\\t%s\\n", $1, $5, $7}'
else
  echo unread
fi
echo end`;

const numberOf = (field: string | undefined): number | undefined =>
  field && /^\d+$/.test(field) ? Number(field) : undefined;

type Listener = NonNullable<MachineFacts['listeners']>[number];

/** A socket that keeps an app from a public port. The router holds ports on behalf of the apps, and the loopback addresses belong to the repositories. */
function listenerOf([, protocol, address = '', holder = '']: string[]): Listener[] {
  const port = numberOf(address.slice(address.lastIndexOf(':') + 1));
  const isLocal = /^(?:127\.|\[?::1\]?:)/.test(address);
  if (port === undefined || isLocal || holder.includes('"traefik"')) return [];
  return protocol === 'tcp' || protocol === 'udp' ? [{ protocol, port }] : [];
}

const containersOf = (machineName: string, list: ListResult): ContainerInfo[] =>
  getMachineContainers({ machineName, vaultStatus: JSON.stringify(list) });

/** Public ports that the labels of another app ask for already. */
const claimedPorts = (containers: ContainerInfo[]): Listener[] =>
  (['tcp', 'udp'] as const).flatMap((protocol) =>
    containers.flatMap((container) =>
      (container.labels?.[`rediacc.${protocol}_ports`] ?? '')
        .split(',')
        .map((text) => numberOf(text.trim()))
        .filter((port) => port !== undefined)
        .map((port) => ({ protocol, port }))
    )
  );

async function facts(machineName: string): Promise<MachineFacts> {
  const lines = records(
    await script(machineName, FACTS_SCRIPT, [await datastoreOf('', machineName)])
  );
  const field = (type: string) => numberOf(lines.find(([name]) => name === type)?.[1]);
  const isRead = !lines.some(([type]) => type === 'unread');
  const containers = containersOf(
    machineName,
    await fetchMachineStatus(machineName, { sections: ['containers'] })
  );
  return {
    memoryBytes: field('memory'),
    diskBytes: field('disk'),
    listeners: isRead
      ? [
          ...lines.filter(([type]) => type === 'listener').flatMap(listenerOf),
          ...claimedPorts(containers),
        ]
      : undefined,
  };
}

async function machineState(name: string): Promise<'ready' | 'unknown' | 'cluster'> {
  const machines = (await configService.getCurrent())?.resources?.machines ?? {};
  if (!Object.hasOwn(machines, name)) return 'unknown';
  return machines[name].cluster ? 'cluster' : 'ready';
}

async function nameState(repo: string): Promise<'free' | 'taken' | 'invalid'> {
  try {
    assertResourceName(repo);
  } catch {
    return 'invalid';
  }
  if (await configService.getLiveGrand(repo)) return 'taken';
  const { knownRepoKeys } = await import('../../commands/repo-create-delete.js');
  try {
    const known = await knownRepoKeys();
    assertNoSlugCollision(repo, known);
    return known.includes(repo) ? 'taken' : 'free';
  } catch {
    return 'taken';
  }
}

async function planSizeGb(): Promise<number | undefined> {
  const plan = await defaultRpoDeps.planCode();
  return plan && Object.hasOwn(PLAN_LIMITS, plan)
    ? PLAN_LIMITS[plan as keyof typeof PLAN_LIMITS].maxRepositorySizeGb
    : undefined;
}

/** What the end of the job owes, on its ticket, so that it is done also when this command is gone by then. */
const stepsOf = (repo: string, guid: string, machineName: string, size: string): PlannedStep[] => [
  planStep('settleInstall', { repo, guid }),
  planStep('identityRefresh', { function: INSTALL, repository: repo, size }),
  planStep('reconcileBackupSchedules', { machine: machineName }),
];

function runningAt({ result, ticket }: CommandJobOutcome): InstallEnd {
  return { kind: 'running', job: result.jobId ?? ticket.jobId ?? ticket.requestId };
}

/** A start that failed. The entry and the license go only when it is certain that there is no job. */
async function startFailed(
  error: unknown,
  target: RepoTarget,
  isOwn: boolean
): Promise<InstallEnd> {
  if (error instanceof JobDispatchedError) {
    return { kind: 'running', job: error.jobId ?? error.requestId ?? target.repo };
  }
  const { rollbackRefusedStart } = await import('../../commands/repo-rollback.js');
  const isOver = isOwn && (await rollbackRefusedStart(error, giveBack, target.repo, target.guid));
  const cause = causeCode(error);
  return {
    kind: 'failed',
    code: isOver ? NO_JOB : NO_ANSWER,
    disk: isOver ? 'gone' : 'unknown',
    ...(cause ? { cause } : {}),
  };
}

async function jobFailed(
  { jobId, stdout, stderr, error, errorCode, exitCode }: ExecuteResult,
  { repo, guid }: RepoTarget
): Promise<InstallEnd> {
  if (jobId === undefined) {
    await giveBack(repo, guid);
    const cause = causeCode({ errorCode });
    return { kind: 'failed', code: NO_JOB, disk: 'gone', ...(cause ? { cause } : {}) };
  }
  const answer = failureIn(stdout, stderr, error);
  const code =
    exitCode === RENET_LICENSE_REQUIRED_EXIT_CODE ? RENET_LICENSE_REQUIRED_CODE : CUT_OFF;
  // The step of the job has mostly done it by now, and then this finds nothing to do.
  const disk = await settleFailedInstall(repo, guid, answer?.disk).catch(() => 'unknown' as const);
  return {
    kind: 'failed',
    code: answer?.code ?? code,
    disk,
    ...(answer?.output ? { output: answer.output } : {}),
  };
}

const install: InstallMachine['install'] = async ({ machine, repo, sizeGb, plan, settings }) => {
  const { registerNewRepo } = await import('../../commands/repo-create-delete.js');
  const size = `${sizeGb}G`;
  const { privateKey: sshPrivateKey, publicKey: sshPublicKey } = generateSSHKeyPair();
  // The entry comes first: it has the only key of the disk that the job makes.
  const { repositoryGuid: guid, reattached } = await registerNewRepo(
    repo,
    { machine },
    { sshPrivateKey, sshPublicKey },
    { machine },
    true,
    size
  );
  const target: RepoTarget = { machine, repo, guid };
  requestNetworkIdAuto({
    machine,
    aliases: [repo, `${repo}:latest`, guid],
    repoGuid: guid,
    repoName: repo,
    recordAs: `${repo}:latest`,
  });
  let outcome: CommandJobOutcome;
  try {
    outcome = await runCommandJob(
      'blueprint install',
      {
        functionName: INSTALL,
        machineName: machine,
        params: installParams({ repo, copyGuid: randomUUID(), sizeGb, plan, settings }),
        captureOutput: true,
        quietSpinners: true,
        deferIdentityRefresh: true,
      },
      stepsOf(repo, guid, machine, size)
    );
  } catch (error) {
    // The record of an earlier attempt of the same request may have a job of its own.
    return startFailed(error, target, !reattached);
  }
  if (outcome.kind === 'pending') {
    const code = pendingExitCode(outcome);
    if (code !== undefined) setExitCode(code);
    return runningAt(outcome);
  }
  if (!outcome.result.success) return jobFailed(outcome.result, target);
  const { held = false, unownedUnits = 0 } = installedIn(outcome.result.stdout) ?? {};
  return { kind: 'installed', target, held, unownedUnits };
};

const CAT_MARKER = 'RDC_CAT_B64:';

async function readFile({ machine, repo }: RepoTarget, name: string): Promise<string> {
  const params = { repository: repo, path: name };
  const output = await call('repository_cat', machine, params);
  const start = output.indexOf(CAT_MARKER);
  if (start === -1) throw new MachineCallError('repository_cat');
  const [encoded] = output.slice(start + CAT_MARKER.length).split('\n');
  return Buffer.from(encoded.trim(), 'base64').toString('utf8');
}

/** An app in a repository of its own on a single machine; a copy and a repository of a cluster have no address to publish. */
async function find(repo: string): Promise<RepoTarget | undefined> {
  if (repo.includes(':')) return undefined;
  const entry = await configService.getRepository(repo);
  const families = (await configService.getCurrent())?.resources?.repositories ?? {};
  const placement = Object.hasOwn(families, repo) ? families[repo].placement : undefined;
  return entry && placement && 'machine' in placement
    ? { machine: placement.machine, repo, guid: entry.repositoryGuid }
    : undefined;
}

const onTarget =
  (functionName: string, params: Record<string, unknown> = {}) =>
  async ({ machine, repo }: RepoTarget): Promise<string> =>
    call(functionName, machine, { repository: repo, ...params });

const machine: InstallMachine = {
  machineState,
  nameState,
  planSizeGb,
  facts,
  install,
  find,
  readFile,
  applyFiles: async (target, files) => {
    const tmpl = Buffer.from(JSON.stringify({ version: '2', files })).toString('base64');
    await onTarget('repository_template_apply', { tmpl })(target);
  },
  start: async (target) => {
    await onTarget('repository_up')(target);
  },
  health: async (target) => {
    const output = await onTarget('repository_health', { strict: true })(target);
    return parseCapturedJson<{ state?: unknown }>(output).state === 'healthy' ? 'green' : 'wait';
  },
  baseDomain: async (name) => (await configService.getLocalMachine(name)).infra?.baseDomain,
  makeDns: async (target) => {
    const { ensureDns } = await import('../../commands/repo-batch-utils.js');
    await ensureDns(target.repo, target.machine);
  },
};

/** `install` can lead a person through a sign-in for the licence, and that has to be seen on a terminal. */
const mayTalk = (name: string): boolean =>
  name === 'install' && currentRequestContext() === undefined;

function quiet(loud: InstallMachine): InstallMachine {
  const entries = Object.entries(loud).map(([name, method]) => [
    name,
    (...args: unknown[]) => {
      const run = () => (method as (...values: unknown[]) => Promise<unknown>)(...args);
      return mayTalk(name) ? run() : quietly(run);
    },
  ]);
  return Object.fromEntries(entries) as InstallMachine;
}

/** The answer of `repository_route_hold`, by the names and shapes of the engine (cmd/renet/repository_route_hold.go). */
export const holdAnswer = z.object({
  held: z.boolean(),
  reason: z.string().optional(),
  certificate: z.literal('unknown_authority').optional().catch(undefined),
  leads_elsewhere: z.array(z.string()).optional().catch(undefined),
  certificate_ends: z.iso.datetime().optional().catch(undefined),
});
/** The functions that the machine has to know. */
const CALLS = [ROUTE_HOLD, INSTALL, INSTALL_STATUS];
const engineFunctions = z.object({ functions: z.array(z.string()) });

const engine: BlueprintEngine = {
  ready: async (name) => {
    if (!isRenetFunction(ROUTE_HOLD)) return false;
    // Brings the engine of this rdc to the machine where rdc may do that; an executor may not, and an older engine stays.
    await call('repository_put_aside_list', name, {});
    const known = engineFunctions.parse(
      JSON.parse(await script(name, '"$1" functions list-functions', [REMOTE_RENET_PATH]))
    ).functions;
    return CALLS.every((one) => known.includes(one));
  },
  routeHold: async (target, action, hosts) => {
    // Without a reason a `lift` would open an app that a person has closed.
    const isChange = action === 'set' || action === 'lift';
    const params = {
      action,
      ...(isChange ? { reason: 'install' } : {}),
      ...(hosts ? { hosts: hosts.join(',') } : {}),
    };
    const output = await onTarget(ROUTE_HOLD, params)(target);
    return holdAnswer.parse(parseCapturedJson(output));
  },
};

export const liveInstallDeps = (): InstallDeps => ({
  machine: quiet(machine),
  engine,
  clock: { now: Date.now, sleep: async (ms) => void (await sleep(ms)) },
});
