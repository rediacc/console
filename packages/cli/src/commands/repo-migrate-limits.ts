/**
 * The limits of a repository on its memory, processor, disk and processes. They belong to its network on one machine, so its disk
 * does not carry them. A move reads them before the stop and sets them at the new home before the first start, so that the app never
 * runs without them. An older machine takes them only for a network that has a daemon there, and the first start makes it: there they
 * are set right after it.
 */

import { t } from '../i18n/index.js';
import { configService } from '../services/config/config-resources.js';
import { outputService } from '../services/core/output.js';
import { callFailed } from '../services/executor/busy.js';
import { getExecutor } from '../services/executor/executor-factory.js';
import { parseCapturedJson } from '../services/executor/renet-output.js';
import type { Moving } from '../services/repo/move.js';
import type { GrantLimits } from './repo-policy.js';
import { whoOrders } from './repo-policy-lineage.js';

/** What `repository_limits_show` answers. The rest of it are rights, which a person gives. */
type Grant = GrantLimits & Record<string, unknown>;

/** What a move takes along of them, as text that a step can keep. */
interface Kept {
  /** The params of `repository_limits_set`. */
  set?: Record<string, string>;
  /** It had rights beside the limits. */
  hasRights?: boolean;
  error?: string;
}

const NO_RIGHTS: ReadonlySet<string> = new Set([
  'version',
  'repo_mount_path',
  'limits',
  'ram_volume',
]);

const wordsOfError = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

/** The limits of a grant as the machine takes them. A limit that is 0 or absent is none. */
export function limitsToSet({ limits = {}, ram_volume }: GrantLimits): Record<string, string> {
  const [quota, period] = (limits.cpu_max ?? '').split(' ').map(Number);
  const io = Object.entries(limits.io_max ?? {}).filter(([, value]) => value);
  const all: Record<string, string | number | undefined> = {
    memory_max: limits.memory_max,
    memory_high: limits.memory_high,
    cpu_max: quota > 0 && period > 0 ? quota / period : undefined,
    io_max: io.map(([name, value]) => `${name}=${value}`).join(','),
    pids_max: limits.pids_max,
    ram_volume: ram_volume?.size,
  };
  const given = Object.entries(all).filter(([, value]) => value);
  return Object.fromEntries(given.map(([name, value]) => [name, String(value)]));
}

/** Read before the move, since the machine drops them with the network. Undefined when there is nothing to say. */
export async function readLimits(member: Moving): Promise<string | undefined> {
  let kept: Kept;
  try {
    const grant = await ask('repository_limits_show', member.from, member, {});
    const set = limitsToSet(grant);
    kept = {
      ...(Object.keys(set).length > 0 && { set }),
      hasRights: Object.keys(grant).some((name) => !NO_RIGHTS.has(name)),
    };
  } catch (error) {
    kept = { error: wordsOfError(error) };
  }
  return JSON.stringify(kept);
}

const networkOf = async (name: string): Promise<number | undefined> =>
  (await configService.getRepository(name))?.networkId;

const setThere = (member: Moving, set: Record<string, string>): Promise<Grant> =>
  ask(
    'repository_limits_set',
    member.to,
    { ...member, datastore: undefined },
    { ...set, by: whoOrders() }
  );

/**
 * Set them before the first start. Answers the network that has them now, and undefined when there is none: nothing was to be set, or
 * the machine refused, as an older one does. That is no failure, since `applyLimits` sets them after the start then.
 */
export async function limitsFirst(
  member: Moving,
  limits: string | undefined
): Promise<number | undefined> {
  const { set } = JSON.parse(limits ?? '{}') as Kept;
  if (!set) return undefined;
  try {
    const network = await networkOf(member.name);
    await setThere(member, set);
    return network;
  } catch {
    return undefined;
  }
}

/**
 * Where the app has just started: say that it has its limits, or set them now. What cannot be set is said with its command.
 * `first`: the network that had them before the start. The start can have taken another one, and that one has none.
 */
export async function applyLimits(
  member: Moving,
  limits: string | undefined,
  first?: number
): Promise<void> {
  if (limits === undefined) return;
  const { name, from, to } = member;
  const { set, error } = JSON.parse(limits) as Kept;
  if (error !== undefined) {
    outputService.warn(t('commands.repo.migrate.limitsUnread', { name, from, to, error }));
    return;
  }
  if (!set) return;
  const options = Object.entries(set).map(([key, value]) => `--${key.replace('_', '-')} ${value}`);
  const vars = { name, to, limits: options.join(' ') };
  try {
    const isSet = first !== undefined && (await networkOf(name)) === first;
    if (!isSet) await setThere(member, set);
    outputService.info(`  ${t('commands.repo.migrate.limitsCarried', vars)}`);
  } catch (thrown) {
    const words = { ...vars, error: wordsOfError(thrown) };
    outputService.warn(t('commands.repo.migrate.limitsNotCarried', words));
  }
}

/** Whether it had only limits, so that there is no right to speak of. */
export function hadOnlyLimits(limits: string | undefined): boolean {
  if (limits === undefined) return false;
  const { set, hasRights } = JSON.parse(limits) as Kept;
  return set !== undefined && hasRights === false;
}

async function ask(
  functionName: 'repository_limits_show' | 'repository_limits_set',
  machineName: string,
  { name, datastore }: Pick<Moving, 'name' | 'datastore'>,
  params: Record<string, string>
): Promise<Grant> {
  const result = await getExecutor().execute({
    functionName,
    machineName,
    datastore,
    params: { repository: name, ...params },
    captureOutput: true,
    quietSpinners: true,
    probe: true,
  });
  if (!result.success || !result.stdout) throw callFailed(result, result.error ?? functionName);
  return parseCapturedJson<Grant>(result.stdout);
}
