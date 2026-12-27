/**
 * The real machine, config and engine behind an install.
 *
 * Every call goes through the services the repository commands use. Two things differ from those commands: a call waits for the end of its job, since the next step needs it, and neither the output of a job nor the words of a service reach a person or a model, because a program may print a password.
 */

import { setTimeout as sleep } from 'node:timers/promises';
import { isRenetFunction } from '@rediacc/shared/renet-contract';
import type { ListResult } from '@rediacc/shared/renet-contract/data/list-types.generated';
import { type ContainerInfo, getMachineContainers } from '@rediacc/shared/services/machine';
import { PLAN_LIMITS } from '@rediacc/shared/subscription';
import { z } from 'zod';
import { assertResourceName } from '../../utils/config-schema.js';
import { shellQuote } from '../../utils/shell-quote.js';
import { generateSSHKeyPair } from '../../utils/ssh-keygen.js';
import { settleDeletedRepoLicense } from '../account/license-retire.js';
import { defaultRpoDeps } from '../backup/backup-rpo-plan.js';
import { reconcileBackupSchedules } from '../backup/repo-change-hook.js';
import { configService } from '../config/config-resources.js';
import { outputService } from '../core/output.js';
import { currentRequestContext } from '../core/request-context.js';
import { getExecutor, requestNetworkIdAuto } from '../executor/executor-factory.js';
import { parseCapturedJson } from '../executor/renet-output.js';
import { machineConnections } from '../machine/machine-connection.js';
import { fetchMachineStatus } from '../machine/machine-status.js';
import { REMOTE_RENET_PATH } from '../renet/renet-provisioner.js';
import { repoDatastorePath } from '../repo/repo-location.js';
import { probeRepoPresent } from '../repo/repo-mount-check.js';
import { assertNoSlugCollision } from '../repo/repo-slug-collision.js';
import { SETTINGS_SCRIPT } from './env-file.js';
import type {
  BlueprintEngine,
  InstallDeps,
  InstallMachine,
  MachineFacts,
  ProgramState,
  RepoTarget,
} from './install-types.js';

/** Longer than the hour an up() may take, so no call comes back as a ticket. */
const WAIT_MS = 65 * 60_000;

/** The names the two calls of the engine have in its contract. */
const ROUTE_HOLD = 'repository_route_hold';
const REPO_WRITES = 'repository_writes';

/** A call that did not do its work. It names the function and a code, never what was printed. */
class MachineCallError extends Error {
  override name = 'MachineCallError';
  constructor(
    what: string,
    readonly errorCode?: string
  ) {
    super(`The call did not succeed: ${what}`);
  }
}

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

/**
 * One job on the machine, followed to its end. `isRead` marks a call that no change of the config stands behind: such a call never becomes the result a served command answers with, so the output of an app stays here.
 */
async function call(
  functionName: string,
  machineName: string,
  params: Record<string, unknown>,
  isRead: boolean
): Promise<string> {
  const result = await getExecutor().execute({
    functionName,
    machineName,
    params,
    captureOutput: true,
    quietSpinners: true,
    attachWindowMs: WAIT_MS,
    ...(isRead ? { probe: true } : {}),
  });
  if (!result.success || result.state === 'running') {
    throw new MachineCallError(functionName, result.errorCode);
  }
  return result.stdout ?? '';
}

const AS_ROOT = 'if [ "$(id -u)" = 0 ]; then S=""; else S="sudo -n"; fi; $S sh -c';

/** Runs a fixed script as root. Its arguments are quoted, and `stdin` is the only way for a value that nobody may see. */
async function script(
  machineName: string,
  text: string,
  args: string[],
  stdin?: string
): Promise<string> {
  const lease = await machineConnections.acquire(machineName);
  try {
    const chunks: Buffer[] = [];
    const command = [AS_ROOT, ...[text, 'sh', ...args].map(shellQuote)].join(' ');
    const code = await lease.sftp.execStreaming(command, {
      ...(stdin === undefined ? {} : { stdin }),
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

const mountOf = async ({ repo, machine, guid }: RepoTarget): Promise<string> =>
  `${await datastoreOf(repo, machine)}/mounts/${guid}`;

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

function stateOf({ state, status, health }: ContainerInfo): ProgramState['state'] {
  if (state === 'exited' || state === 'created' || state === 'dead') return 'stopped';
  if (state !== 'running') return 'starting';
  const verdict = health?.status ?? /\((?:health: )?(\w+)\)/.exec(status)?.[1];
  return verdict === 'healthy' || verdict === 'starting' || verdict === 'unhealthy'
    ? verdict
    : 'running';
}

async function programs({ machine, repo }: RepoTarget): Promise<ProgramState[]> {
  const list = await fetchMachineStatus(machine, { sections: ['containers'] });
  return containersOf(machine, list)
    .filter((container) => container.labels?.['rediacc.repo_name'] === repo)
    .map((container) => ({
      service: container.labels?.['com.docker.compose.service'] ?? '',
      state: stateOf(container),
    }));
}

const KEPT_SCRIPT = `cd "$1" || exit 1
shift
printf 'settings\\t%s\\n' "$([ -f .env ] && sha256sum < .env | cut -d ' ' -f 1)"
for folder in "$@"; do
  printf 'folder\\t%s\\t%s\\n' "$folder" "$(find "data/$folder" -type f -printf x | wc -c)"
done
echo end`;

const MARK_SCRIPT = `cd "$1" && : > "$2" && chown --reference=docker-compose.yml "$2"`;

/** Which machine calls change the config just before them, so the change is saved before the machine is touched. */
const CHANGES_CONFIG = false;
const ONLY_THE_MACHINE = true;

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

const create: InstallMachine['create'] = async ({ machine, repo, sizeGb }, onMade) => {
  const { registerNewRepo } = await import('../../commands/repo-create-delete.js');
  const size = `${sizeGb}G`;
  const { privateKey: sshPrivateKey, publicKey: sshPublicKey } = generateSSHKeyPair();
  const { repositoryGuid: guid, reattached } = await registerNewRepo(
    repo,
    { machine },
    { sshPrivateKey, sshPublicKey },
    { machine },
    true,
    size
  );
  // The record of an earlier attempt of the same request, which may still be at work: nothing here may undo it.
  if (reattached) throw new MachineCallError('repository_create');
  onMade({ machine, repo, guid });
  requestNetworkIdAuto({
    machine,
    aliases: [repo, `${repo}:latest`, guid],
    repoGuid: guid,
    repoName: repo,
    recordAs: `${repo}:latest`,
  });
  await call('repository_create', machine, { repository: repo, size, guid }, CHANGES_CONFIG);
};

/** The same image a backup would upload, taken while the app runs. No store is needed and nothing leaves the machine. */
const copy: InstallMachine['copy'] = async ({ machine, repo, guid }, tag, onMade) => {
  const { registerFork } = await import('../../commands/repo-fork-registration.js');
  const parent = await configService.getRepository(repo);
  if (parent?.repositoryGuid !== guid) throw new MachineCallError('repository_fork');
  const key = `${repo}:${tag}`;
  const made = await registerFork(repo, key, tag, machine, parent, false, []);
  if (made.reattached) throw new MachineCallError('repository_fork');
  const target: RepoTarget = { machine, repo: key, guid: made.repositoryGuid, grand: guid };
  onMade(target);
  const params = { repository: repo, tag: made.repositoryGuid, network_id: made.networkId };
  await call('repository_fork', machine, params, CHANGES_CONFIG);
  return target;
};

/** The machine first and the record last: the record has the only key of the data. */
async function remove({ machine, repo, guid }: RepoTarget): Promise<void> {
  const entry = await configService.getRepository(repo);
  if (entry?.repositoryGuid !== guid) throw new MachineCallError('repository_delete');
  try {
    await call('repository_delete', machine, { repository: repo }, CHANGES_CONFIG);
  } catch (error) {
    // A create that failed early left no data, and then there is nothing to delete.
    if ((await probeRepoPresent(guid, machine)) !== false) throw error;
  }
  await settleDeletedRepoLicense(repo, guid);
  await configService.removeRepository(repo);
}

const CAT_MARKER = 'RDC_CAT_B64:';

async function readFile({ machine, repo }: RepoTarget, name: string): Promise<string> {
  const params = { repository: repo, path: name };
  const output = await call('repository_cat', machine, params, ONLY_THE_MACHINE);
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
    call(functionName, machine, { repository: repo, ...params }, ONLY_THE_MACHINE);

const machine: InstallMachine = {
  machineState,
  nameState,
  planSizeGb,
  facts,
  create,
  copy,
  remove,
  find,
  readFile,
  programs,
  applyFiles: async (target, files) => {
    const tmpl = Buffer.from(JSON.stringify({ version: '2', files })).toString('base64');
    await onTarget('repository_template_apply', { tmpl })(target);
  },
  writeSettings: async (target, text) => {
    await script(target.machine, SETTINGS_SCRIPT, [await mountOf(target)], text);
  },
  start: async (target) => {
    const params = target.grand ? { mount: true, grand: target.grand } : {};
    await onTarget('repository_up', params)(target);
  },
  stop: async (target) => {
    await onTarget('repository_down')(target);
  },
  health: async (target) => {
    const output = await onTarget('repository_health', { strict: true })(target);
    return parseCapturedJson<{ state?: unknown }>(output).state === 'healthy' ? 'green' : 'wait';
  },
  kept: async (target, folders) => {
    const lines = records(
      await script(target.machine, KEPT_SCRIPT, [await mountOf(target), ...folders])
    );
    return {
      settings: lines.find(([type]) => type === 'settings')?.[1] ?? '',
      folders: Object.fromEntries(
        lines.filter(([type]) => type === 'folder').map(([, name, count]) => [name, Number(count)])
      ),
    };
  },
  leaveMark: async (target, mark) => {
    await script(target.machine, MARK_SCRIPT, [await mountOf(target), mark]);
  },
  settle: ({ machine: name }) => reconcileBackupSchedules(name),
  baseDomain: async (name) => (await configService.getLocalMachine(name)).infra?.baseDomain,
  makeDns: async (target) => {
    const { ensureDns } = await import('../../commands/repo-batch-utils.js');
    await ensureDns(target.repo, target.machine);
  },
};

/** `create` can lead a person through a sign-in for the licence, and that has to be seen on a terminal. */
const mayTalk = (name: string): boolean =>
  name === 'create' && currentRequestContext() === undefined;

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

const holdAnswer = z.object({ held: z.boolean(), reason: z.string().optional() });
const writesAnswer = z.object({
  complete: z.literal(true),
  writes: z.array(
    z.object({
      service: z.string(),
      path: z.string(),
      change: z.enum(['added', 'changed', 'deleted']),
    })
  ),
});

const CALLS = [ROUTE_HOLD, REPO_WRITES];
const engineFunctions = z.object({ functions: z.array(z.string()) });

const engine: BlueprintEngine = {
  ready: async (name) => {
    if (!CALLS.every(isRenetFunction)) return false;
    // Brings the engine of this rdc to the machine where rdc may do that; an executor may not, and an older engine stays.
    await call('repository_put_aside_list', name, {}, ONLY_THE_MACHINE);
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
  writesOutside: async (target, kept) => {
    const output = await onTarget(REPO_WRITES, { kept: JSON.stringify(kept) })(target);
    return writesAnswer.parse(parseCapturedJson(output)).writes;
  },
};

export const liveInstallDeps = (): InstallDeps => ({
  machine: quiet(machine),
  engine,
  // The mail server brings the first ones.
  installerSteps: {},
  clock: { now: Date.now, sleep: async (ms) => void (await sleep(ms)) },
});
