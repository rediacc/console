/**
 * What ran on the source before a move that broke off runs there again.
 *
 * When only the job was killed, the engine puts the app back as it was. After a restart of the machine it does not, and an app
 * without autostart stays off, a fork that was never stopped too. rdc knows what ran, and gives the engine the time to be first.
 */

import { t } from '../i18n/index.js';
import { outputService } from '../services/core/output.js';
import { getExecutor } from '../services/executor/executor-factory.js';
import { readRefusal } from '../services/repo/deleted-week.js';
import {
  clockNow,
  passing,
  type Try,
  tryUntilFound,
  type Waited,
} from '../services/repo/machine-again.js';
import { faultOf, machineWords } from '../services/repo/machine-words.js';
import { type Moving, wordsOf } from '../services/repo/move.js';
import { parseRepositoryListOutput } from './repo-list-parser.js';
import type { MoveOf } from './repo-migrate-said.js';

/** The engine waits up to two minutes before it starts a killed app, and a machine starts its own two minutes after a boot. */
const ENGINE_FIRST_MS = 3 * 60_000;

/** The GUIDs that run on `from`, in lower case. Throws when the machine does not say it. */
async function running({
  from,
  datastore,
}: Pick<Moving, 'from' | 'datastore'>): Promise<Set<string>> {
  const result = await getExecutor().execute({
    functionName: 'repository_list',
    machineName: from,
    ...(datastore !== undefined && { datastore }),
    params: {},
    captureOutput: true,
    probe: true,
  });
  if (!result.success) throw new Error(wordsOf(result));
  const listed = parseRepositoryListOutput(result.stdout ?? '') as {
    name: string;
    containers_running?: boolean;
  }[];
  return new Set(listed.filter((r) => r.containers_running).map((r) => r.name.toLowerCase()));
}

/** What runs before the move begins, or undefined when the machine does not say it. */
export async function runningThere({
  from,
  members: [app],
}: MoveOf): Promise<ReadonlySet<string> | undefined> {
  return await running({ from, datastore: app.datastore }).catch(() => undefined);
}

/** Start it. An engine that is at work with it is not disturbed. */
async function start({ name, from, datastore, debug }: Moving): Promise<Try<string | undefined>> {
  const result = await getExecutor().execute({
    functionName: 'repository_up',
    machineName: from,
    ...(datastore !== undefined && { datastore }),
    params: { repository: name },
    debug,
    quietSpinners: true,
  });
  if (result.success) return { found: undefined };
  const reason = wordsOf(result);
  const fault = faultOf(result, readRefusal(result)?.code);
  const isAtWork = fault.kind === 'refused' && fault.code === 'busy';
  return isAtWork || fault.kind === 'notReached'
    ? { silent: name, reason }
    : { found: machineWords(reason, fault) };
}

/** How to see to a start: `command` starts it later, and `isLeftToEngine` gives the engine the time to be first. */
interface Again {
  command?: string;
  isLeftToEngine: boolean;
}

/** Until it runs, undefined, or the reason why it does not. `wasOff`: a look has found it off. */
async function untilRuns(
  member: Moving,
  since: number,
  isLeftToEngine: boolean
): Promise<{ waited: Waited<string | undefined>; wasOff: boolean }> {
  const enough = isLeftToEngine ? 2 : 1;
  const startAt = since + (isLeftToEngine ? ENGINE_FIRST_MS : 0);
  let looks = 0;
  let wasOff = false;
  const look = async (): Promise<Try<string | undefined>> => {
    try {
      const runs = (await running(member)).has(member.guid.toLowerCase());
      looks = runs ? looks + 1 : 0;
      wasOff ||= !runs;
      // Right after a kill the containers of the app can still be there for a moment, so one look is no proof.
      if (looks >= enough) return { found: undefined };
      if (!runs && clockNow() >= startAt) return await start(member);
      return { silent: member.name, reason: t('commands.repo.migrate.lost.runsNot') };
    } catch (error) {
      return { silent: member.name, reason: passing(error) };
    }
  };
  const waited = await tryUntilFound(look, (name, reason) => {
    const about = { name, machine: member.from, reason: machineWords(reason) };
    outputService.info(t('commands.repo.migrate.lost.waitsForStart', about));
  });
  return { waited, wasOff };
}

interface Ended {
  reason?: string;
  wasOff: boolean;
  /** A person has ended the waiting. */
  isStopped?: boolean;
}

async function endOf(member: Moving, since: number, isLeftToEngine: boolean): Promise<Ended> {
  try {
    const { waited, wasOff } = await untilRuns(member, since, isLeftToEngine);
    if ('found' in waited) return { reason: waited.found, wasOff };
    const reason = machineWords(waited.reason);
    return { reason, wasOff, isStopped: waited.ended === 'person' };
  } catch (error) {
    const reason = machineWords(error instanceof Error ? error.message : String(error));
    return { reason, wasOff: true };
  }
}

/** See to it that each of `members` that ran on the source runs there again. Never throws: what does not run is said. */
export async function runAgain(
  members: readonly Moving[],
  ran: ReadonlySet<string> | undefined,
  { command, isLeftToEngine }: Again
): Promise<void> {
  const since = clockNow();
  const about = ({ name, from }: Moving) => ({
    ...{ name, from, command: command ?? `rdc repo up ${name}` },
  });
  if (!ran) {
    for (const member of members) {
      outputService.warn(t('commands.repo.migrate.lost.ranUnknown', about(member)));
    }
    return;
  }
  for (const member of members.filter(({ guid }) => ran.has(guid.toLowerCase()))) {
    const { reason, wasOff, isStopped } = await endOf(member, since, isLeftToEngine);
    if (reason !== undefined) {
      outputService.warn(
        t('commands.repo.migrate.lost.runsNotAgain', { ...about(member), reason })
      );
    } else if (wasOff) {
      outputService.info(t('commands.repo.migrate.lost.runsAgain', about(member)));
    }
    if (isStopped) return;
  }
}
