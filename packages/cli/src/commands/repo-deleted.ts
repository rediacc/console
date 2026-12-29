/** `repo deleted list`: the deleted repositories that machines still keep, until when, and how large they are. */

import type { Command } from 'commander';
import { t } from '../i18n/index.js';
import { configService } from '../services/config/config-resources.js';
import { outputService } from '../services/core/output.js';
import { setExitCode } from '../services/core/request-context.js';
import type { DeletedEntry } from '../services/repo/deleted-contract.js';
import { nowCommand } from '../services/repo/deleted-refusal.js';
import { listDeleted } from '../services/repo/deleted-week.js';
import { deleteCommand, keyRef } from '../services/repo/exact-ref.js';
import { configMachines, leftOn, recordDeletedList } from '../services/repo/kept-disks.js';
import { lastWrites, oldDiskCommand, untilWhen } from '../services/repo/two-disks.js';
import { isAiAsking } from '../utils/ai-asking.js';
import { getOutputFormat, handleError } from '../utils/errors.js';
import { formatBytes } from '../utils/format.js';
import { utcMinute, utcTime } from '../utils/utc-time.js';
import { assertMachineExists } from './_validate.js';
import { answerFor } from './repo-delete-week.js';

interface MachineList {
  machine: string;
  deleted: DeletedEntry[];
  error: string | null;
}

async function ask(machine: string, debug: boolean | undefined): Promise<MachineList> {
  try {
    const list = await listDeleted(machine, { debug });
    await recordDeletedList(machine, list);
    const { deleted, error } = list;
    return { machine, deleted: [...deleted, ...(await leftOn(machine))], error };
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    return { machine, deleted: await leftOn(machine), error: reason };
  }
}

/** An entry, and whether this config has its record, live or in the archive. */
type ListedEntry = DeletedEntry & { machine: string; inConfig: boolean };

/**
 * A person sees all that a machine keeps, and which of it another config deleted. An AI sees only what this config has a
 * record of, without the reason of the delete and without the words of the machine.
 */
async function visible(lists: readonly MachineList[]): Promise<ListedEntry[]> {
  const live = (await configService.listRepositories()).map((r) => r.config.repositoryGuid);
  const archived = (await configService.listArchivedRepositories()).map((r) => r.repositoryGuid);
  const known = new Set([...live, ...archived].map((guid) => guid.toLowerCase()));
  const all = lists.flatMap(({ machine, deleted }) =>
    deleted.map((entry) => ({ machine, ...entry, inConfig: known.has(entry.guid.toLowerCase()) }))
  );
  if (!isAiAsking()) return all;
  return all.filter((entry) => entry.inConfig).map((entry) => answerFor(entry) as ListedEntry);
}

const orDash = <T>(value: T | null, show: (value: T) => string): string =>
  value === null ? '-' : show(value);

/** One row. The GUID is short: it only tells two of one name apart, and the whole one is in the JSON. */
function toRow({ machine, ...entry }: ListedEntry): Record<string, string> {
  const name = entry.name ?? '-';
  return {
    machine,
    name: entry.inConfig ? name : t('commands.repo.deleted.list.otherConfig', { name }),
    guid: entry.guid.slice(0, 8),
    size: orDash(entry.size, formatBytes),
    ends: orDash(entry.earliestEnd ?? entry.until, utcMinute),
  };
}

/** The table. Its end is whole on a narrow terminal too, and a problem is said below it, with what a person can do. */
export const deletedTable = (deleted: readonly ListedEntry[]): string =>
  outputService.formatTable(deleted.map(toRow), undefined, ['ends']);

/** In the words of the machine: they name ports alone, so an AI hears them too. */
function sayReservedPorts(deleted: readonly ListedEntry[]): void {
  for (const { guid, name, machine, reservedPortsText: ports } of deleted) {
    if (!ports) continue;
    const about = { name: name ?? guid, machine, ports };
    outputService.info(t('commands.repo.deleted.list.ports', about));
  }
}

function wayOut({ guid, machine, inConfig, livesHere }: ListedEntry): string {
  if (isAiAsking()) return t('commands.repo.deleted.list.problemPerson');
  const command = livesHere
    ? oldDiskCommand(keyRef(guid), machine)
    : nowCommand(keyRef(guid), machine);
  return inConfig
    ? t('commands.repo.deleted.list.problemEnd', { command })
    : t('commands.repo.deleted.list.problemNoRecord');
}

/** The one problem with which an entry still ends by itself. */
const STILL_ENDS = 'note_not_written';

/** An entry with another problem never ends by itself, so it is said loudly, with what a person can do. */
function warnOfProblems(deleted: readonly ListedEntry[]): void {
  const broken = deleted.filter((entry) => entry.problem !== null);
  for (const entry of broken) {
    const { guid, name, machine, problem, problemText } = entry;
    if (problem === STILL_ENDS) {
      const when = orDash(entry.earliestEnd ?? entry.until, utcTime);
      const about = { name: name ?? guid, guid, machine, when };
      outputService.warn(t('commands.repo.deleted.list.notNoted', about));
      continue;
    }
    if (problem === 'not_set_aside') {
      const command = deleteCommand(keyRef(guid), machine);
      outputService.warn(
        t('commands.repo.deleted.list.neverAside', { name: name ?? guid, machine, command })
      );
      continue;
    }
    const about = { name: name ?? guid, guid, machine, problem: problemText ?? problem };
    outputService.warn(`${t('commands.repo.deleted.list.problem', about)} ${wayOut(entry)}`);
  }
}

/** An app in use with an older disk beside it: neither a delete nor a move goes on until a person has ended the older one. */
function sayOlderDisks(deleted: readonly ListedEntry[]): void {
  // One with a problem is said with that.
  const older = deleted.filter(
    ({ livesHere, problem }) => livesHere && (problem === null || problem === STILL_ENDS)
  );
  for (const entry of older) {
    const about = { repository: entry.name ?? entry.guid, machine: entry.machine };
    const said = t('services.twoDisks.refused', { ...about, until: untilWhen(entry) });
    outputService.info(`${said} ${lastWrites(entry)} ${wayOut(entry)}`);
  }
}

/** Why a list is not whole. The words of a machine are for persons. */
const incomplete = (machine: string, reason: string): string =>
  isAiAsking()
    ? t('commands.repo.deleted.list.incompleteForAi', { machine })
    : t('commands.repo.deleted.list.incomplete', { machine, reason });

function render(deleted: readonly ListedEntry[], failed: string[]): void {
  const format = getOutputFormat();
  if (format !== 'table') {
    outputService.print({ deleted, error: failed.length > 0 ? failed.join(' ') : null }, format);
    return;
  }
  if (deleted.length > 0) outputService.print(deletedTable(deleted));
  else if (failed.length === 0) outputService.info(t('commands.repo.deleted.list.none'));
}

async function handleDeletedList(options: { machine?: string; debug?: boolean }): Promise<void> {
  if (options.machine) await assertMachineExists(options.machine);
  const machines = options.machine ? [options.machine] : await configMachines();
  const lists: MachineList[] = [];
  // One after the other: each list is written into the config before the next one is read.
  for (const machine of machines) lists.push(await ask(machine, options.debug));

  const deleted = await visible(lists);
  const failed = lists.flatMap(({ machine, error }) =>
    error === null ? [] : [incomplete(machine, error)]
  );
  render(deleted, failed);
  sayReservedPorts(deleted);
  sayOlderDisks(deleted);
  warnOfProblems(deleted);
  for (const line of failed) outputService.warn(line);
  if (failed.length > 0) setExitCode(1);
}

export function registerRepoDeletedCommands(repo: Command): void {
  const deleted = repo.command('deleted').description(t('commands.repo.deleted.description'));
  deleted
    .command('list')
    .summary(t('commands.repo.deleted.list.descriptionShort'))
    .description(t('commands.repo.deleted.list.description'))
    .option('-m, --machine <name>', t('commands.repo.deleted.list.machineOption'))
    .option('--debug', t('options.debug'))
    .action(async (options: { machine?: string; debug?: boolean }) => {
      try {
        await handleDeletedList(options);
      } catch (error) {
        handleError(error);
      }
    });
}
