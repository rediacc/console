/** What `repo up --all` and `repo down --all` did with each repository. The engine ends with 0 also when some did not start or stop. */

import { t } from '../i18n/index.js';
import { configService } from '../services/config/config-resources.js';
import { isKnownFork } from '../services/config/grand-tag.js';
import { outputService } from '../services/core/output.js';
import { isMachineReadable } from '../services/core/output-format.js';
import { setExitCode } from '../services/core/request-context.js';
import { parseCapturedJson } from '../services/executor/renet-output.js';
import type { OrderNotNoted } from '../services/repo/deleted-contract.js';
import { machineOf } from '../services/repo/machine-of.js';
import { machineWords } from '../services/repo/machine-words.js';
import { startWayOf } from '../services/repo/never-started.js';
import { getOutputFormat } from '../utils/errors.js';
import { createGuidResolver, loadGuidMap } from '../utils/guid-resolver.js';
import { type OrderLost, warnOfOrderNotNoted } from './repo-down-said.js';

interface UpAllResult {
  name: string;
  status: string;
  error?: string;
  /** Of a stop: the machine could not write the order down beside a cut move. */
  order_not_noted?: OrderNotNoted;
  /** Starts one that is left to a person. The engine knows the GUID alone. */
  command?: string;
}

/** What a dry run would do. */
const WOULD_START = new Set(['would_start', 'would_restart_services']);

/** The batch also comes across files that are no repository, such as its lock files. */
const REPOSITORY = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/** The answer of the engine. Why one has failed is said as this caller may hear it, in the sentences and in the data alike. */
function resultsIn(stdout: string | undefined): UpAllResult[] | undefined {
  try {
    const { results } = parseCapturedJson<{ results?: UpAllResult[] }>(stdout ?? '');
    return results
      ?.filter(({ name }) => REPOSITORY.test(name))
      .map((one) => (one.error ? { ...one, error: machineWords(one.error) } : one));
  } catch {
    return undefined;
  }
}

/** Brought here and never started: it starts only by its name. */
const NEVER_STARTED = 'skipped_never_started_here';

/** A fork in a run without `--include-forks`. */
const FORK = 'skipped_fork';

/** Why the engine has left one alone. A reason that a newer engine gives is said in the engine's own words. */
async function leftAlone({ name, status }: UpAllResult, machine: string): Promise<string> {
  switch (status) {
    case FORK:
      return t('commands.repo.upAll.leftAlone.fork', { way: await startWayOf(name, machine) });
    case NEVER_STARTED:
      return t('commands.repo.upAll.leftAlone.neverStarted', {
        way: await startWayOf(name, machine),
      });
    case 'already_running':
      return t('commands.repo.upAll.leftAlone.alreadyMounted');
    case 'skipped_busy':
      return t('commands.repo.upAll.leftAlone.busy');
    default:
      return status.replace(/^skipped_/, '').replaceAll(/[_-]/g, ' ');
  }
}

type Outcome = 'started' | 'planned' | 'skipped' | 'failed';

function outcomeOf({ status, error }: UpAllResult): Outcome {
  if (status === 'failed' || error) return 'failed';
  if (status === 'started') return 'started';
  return WOULD_START.has(status) ? 'planned' : 'skipped';
}

async function sayOne(
  outcome: Outcome,
  name: string,
  machine: string,
  result: UpAllResult
): Promise<void> {
  const { status, error } = result;
  if (outcome === 'planned') outputService.info(t('commands.repo.upAll.wouldStart', { name }));
  if (outcome === 'skipped') {
    const reason = await leftAlone(result, machine);
    outputService.info(t('commands.repo.upAll.skipped', { name, reason }));
  }
  if (outcome === 'failed') {
    outputService.warn(t('commands.repo.upAll.notStarted', { name, reason: error ?? status }));
  }
}

/** The answer of the engine as data, with the names of this config. What starts one that was left alone stands beside it. */
async function printAnswer(
  machine: string,
  results: readonly UpAllResult[],
  nameOf: (guid: string) => string,
  lost: ReadonlyMap<string, OrderLost> = new Map()
): Promise<void> {
  const format = getOutputFormat();
  if (!isMachineReadable(format)) return;
  const rows = await Promise.all(
    results.map(async ({ name: guid, status, error, command }) => ({
      ...{ name: nameOf(guid), guid, status },
      ...(error && { error }),
      ...lost.get(guid),
      // The command of the engine has the GUID, which no command of rdc takes for a start.
      ...(command && { start: await startWayOf(guid, machine) }),
    }))
  );
  outputService.print({ machine, results: rows }, format);
}

/**
 * The apps of this machine that the engine was given no password for. It passes over them without a word, so they are added here as
 * not started. A fork counts in a run that starts forks.
 */
async function withoutPassword(
  machine: string,
  results: readonly UpAllResult[],
  isWithForks: boolean
): Promise<UpAllResult[]> {
  const answered = new Set(results.map(({ name }) => name.toLowerCase()));
  const apps = await configService.listRepositories();
  const left = apps.filter(
    ({ config }) =>
      !config.credential &&
      !answered.has(config.repositoryGuid.toLowerCase()) &&
      (isWithForks || !isKnownFork(config))
  );
  const homes = await Promise.all(left.map(({ config }) => machineOf(config.placement)));
  return left
    .filter((_app, at) => homes[at] === machine)
    .map(({ config }) => ({
      ...{ name: config.repositoryGuid, status: 'skipped_no_password' },
      error: t('commands.repo.upAll.leftAlone.noPassword'),
    }));
}

/** Says what became of the batch, and fails the command when a repository did not start. False when the engine did not say. */
export async function reportUpAll(
  stdout: string | undefined,
  machine: string,
  isWithForks = false
): Promise<boolean> {
  const answered = resultsIn(stdout);
  if (!answered) return false;
  const results = [...answered, ...(await withoutPassword(machine, answered, isWithForks))];
  const nameOf = createGuidResolver(await loadGuidMap());
  const count = { started: 0, planned: 0, skipped: 0, failed: 0 };
  for (const result of results) {
    const outcome = outcomeOf(result);
    count[outcome]++;
    await sayOne(outcome, nameOf(result.name), machine, result);
  }
  await printAnswer(machine, results, nameOf);
  const total =
    count.planned > 0
      ? t('commands.repo.upAll.dryRunTotal', count)
      : t('commands.repo.upAll.total', count);
  if (count.failed > 0) {
    outputService.error(total);
    setExitCode(1);
  } else {
    outputService.success(total);
  }
  return true;
}

/** How many of `guids` this config knows as forks. The engine stops them along with the originals and does not tell them apart. */
async function forksAmong(guids: readonly string[]): Promise<number> {
  const stopped = new Set(guids.map((guid) => guid.toLowerCase()));
  const known = await configService.listRepositories().catch(() => []);
  return known.filter(
    ({ config }) => stopped.has(config.repositoryGuid.toLowerCase()) && isKnownFork(config)
  ).length;
}

/** By the GUID of the app. */
async function warnOfLostOrders(
  results: readonly UpAllResult[],
  machine: string
): Promise<ReadonlyMap<string, OrderLost>> {
  const lost = new Map<string, OrderLost>();
  for (const { name, order_not_noted: said } of results) {
    lost.set(name, await warnOfOrderNotNoted(said, machine));
  }
  return lost;
}

/** Says what became of a stop of all, and fails the command when one did not stop. False when the engine did not say. */
export async function reportDownAll(stdout: string | undefined, machine: string): Promise<boolean> {
  const results = resultsIn(stdout);
  if (!results) return false;
  const nameOf = createGuidResolver(await loadGuidMap());
  const stopped = results.filter(({ status }) => status === 'stopped');
  const failed = results.filter(({ status, error }) => status === 'failed' || error);
  for (const { name, error, status } of failed) {
    const about = { name: nameOf(name), reason: error ?? status };
    outputService.warn(t('commands.repo.down.notStopped', about));
  }
  const forks = await forksAmong(stopped.map(({ name }) => name));
  if (forks > 0) {
    // A plain `up --all` starts the originals alone.
    const command = `rdc repo up --all -m ${machine} --include-forks`;
    outputService.warn(t('commands.repo.down.forksStopped', { count: forks, command }));
  }
  await printAnswer(machine, results, nameOf, await warnOfLostOrders(results, machine));
  const skipped = results.length - stopped.length - failed.length;
  const about = { stopped: stopped.length, skipped, failed: failed.length };
  const total = t('commands.repo.down.allTotal', about);
  if (failed.length === 0) {
    outputService.success(total);
  } else {
    outputService.error(total);
    setExitCode(1);
  }
  return true;
}
