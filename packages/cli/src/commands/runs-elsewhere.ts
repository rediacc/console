/**
 * What `repo list` and `machine status` say when an app runs on another machine than the one where the config has it.
 *
 * Two machines can both start one app: a move that broke off, a pushed copy that somebody started, or a family that was brought back
 * in part. A command by the name goes to the machine of the config, so whoever does not know this works on the wrong copy.
 * A copy that only lies there is no reason for a warning: every backup by `repo push` is one.
 */

import { t } from '../i18n/index.js';
import { configService } from '../services/config/config-resources.js';
import { outputService } from '../services/core/output.js';
import { areNamesHidden } from '../services/core/request-context.js';
import type { DeletedListAnswer } from '../services/repo/deleted-contract.js';
import { entryOf, listDeleted, sameGuid } from '../services/repo/deleted-week.js';
import { deleteCommand, exactRef } from '../services/repo/exact-ref.js';
import { machineOf } from '../services/repo/machine-of.js';
import { notWhereExpected } from '../services/repo/not-where-expected.js';
import type { NextAction } from '../types/errors.js';
import type { RepositoryConfig } from '../types/index.js';
import { isAiAsking } from '../utils/ai-asking.js';
import { utcTime } from '../utils/utc-time.js';

/** A repository of the listing of a machine. A copy that waits for its name, or lies aside, is not in that listing. */
export interface ListedRepository {
  name: string;
  containers_running?: boolean;
  is_fork?: boolean;
  last_start?: string;
}

interface Misplaced {
  listed: ListedRepository;
  name: string;
  /** Where the listing is from, and where the config has it. */
  machine: string;
  home: string;
}

type Options = NonNullable<NextAction['options']>;

interface Said {
  message: string;
  options: Options;
}

async function misplacedOn(
  machine: string,
  onMachine: readonly ListedRepository[]
): Promise<Misplaced[]> {
  const known = await configService.listRepositories();
  const found: Misplaced[] = [];
  for (const listed of onMachine) {
    // A stopped fork can be the half of a family that stayed behind. The other stopped ones are pushed copies.
    if (listed.containers_running !== true && listed.is_fork !== true) continue;
    const entry = known.find(({ config }) => sameGuid(config.repositoryGuid, listed.name));
    const home = entry && (await machineOf((entry.config as RepositoryConfig).placement));
    if (entry && home !== undefined && home !== machine) {
      found.push({ listed, name: entry.name, machine, home });
    }
  }
  return found;
}

/** What the machine of the config says, or undefined when it does not answer. An older renet there keeps no deleted app. */
const askHome = (home: string, repository?: string): Promise<DeletedListAnswer | undefined> =>
  listDeleted(home, { repository, asIs: true, olderHasNone: true }).catch(() => undefined);

const lookAgain = (): Options[number] => ({
  description: t('commands.repo.list.elsewhere.look'),
  run: 'rdc config reconcile --dry-run',
});

/** Which of the two goes on is a decision of a person, so both are named and neither is called the right one. */
async function withoutNote(
  { listed, name, machine, home }: Misplaced,
  isReached: boolean
): Promise<Said> {
  const about = { name, machine, home };
  const lives = isReached ? (await askHome(home, listed.name))?.lives : undefined;
  if (lives === true) {
    const endThisOne = {
      description: t('commands.repo.list.elsewhere.endThisOne', about),
      run: deleteCommand(await exactRef(name), machine),
    };
    return {
      message: t('commands.repo.list.elsewhere.onBoth', about),
      options: [
        {
          description: t('commands.repo.list.elsewhere.seeOther', about),
          run: `rdc repo list -m ${home}`,
        },
        // A person decides which of two goes: an AI gets no command that ends one.
        ...(isAiAsking() ? [] : [endThisOne]),
      ],
    };
  }
  const accept = {
    description: t('commands.repo.list.elsewhere.accept', about),
    run: 'rdc config reconcile --accept-observed',
  };
  return {
    message:
      lives === false
        ? t('commands.repo.list.elsewhere.onlyHere', about)
        : t('commands.repo.list.elsewhere.unknown', about),
    options: [lookAgain(), accept],
  };
}

const firstSentence = ({ listed, name, machine, home }: Misplaced): string => {
  const about = { name, machine, home };
  if (listed.containers_running !== true) return t('commands.repo.list.elsewhere.lies', about);
  if (!listed.last_start) return t('commands.repo.list.elsewhere.runs', about);
  const when = utcTime(listed.last_start);
  return t('commands.repo.list.elsewhere.runsSince', { ...about, when });
};

/** What a note on the machine of the config says of it: a move that is not complete, or a delete. */
async function byNote(
  { listed, home }: Misplaced,
  list: DeletedListAnswer | undefined
): Promise<Said | undefined> {
  const entry = list && entryOf(list, listed.name);
  if (!entry || entry.livesHere === true) return undefined;
  if (listed.containers_running !== true && !entry.move) return undefined;
  const refusal = await notWhereExpected({ guid: listed.name, machine: home });
  return refusal && { message: refusal.message, options: refusal.next?.options ?? [] };
}

/** The sentences for one of them. Undefined for a stopped fork with no open move: that one is a pushed copy. */
async function sentencesFor(
  one: Misplaced,
  list: DeletedListAnswer | undefined
): Promise<string | undefined> {
  const noted = await byNote(one, list);
  if (!noted && one.listed.containers_running !== true) return undefined;
  const { message, options } = noted ?? (await withoutNote(one, list !== undefined));
  const ways = options.map(({ description, run }) => `  ${description}: ${run}`);
  return [`${firstSentence(one)} ${message}`, ...ways].join('\n');
}

/** Say which apps run on `machine` although the config has them on another one. It never fails the listing. */
export async function reportRunsElsewhere(
  machine: string,
  onMachine: readonly ListedRepository[]
): Promise<void> {
  const misplaced = await misplacedOn(machine, onMachine).catch(() => []);
  // This connection sees a part of the config alone. The other machine is no part of it, so it is neither asked nor named.
  if (areNamesHidden()) {
    for (const { listed } of misplaced.filter((one) => one.listed.containers_running === true)) {
      const about = { guid: listed.name, machine };
      outputService.warn(t('commands.repo.list.elsewhere.runsOutside', about));
    }
    return;
  }
  // Each machine is asked once for all of its apps, since one that is gone costs a timeout.
  const lists = new Map<string, DeletedListAnswer | undefined>();
  for (const one of misplaced) {
    if (!lists.has(one.home)) lists.set(one.home, await askHome(one.home));
    const text = await sentencesFor(one, lists.get(one.home));
    if (text !== undefined) outputService.warn(text);
  }
}
