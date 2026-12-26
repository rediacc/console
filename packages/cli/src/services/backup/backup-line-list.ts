/**
 * The words for a choice between backups: whose each one is, why the command does not take one by itself, and what to type next. A
 * person at the terminal is asked, a script gets the list with the commands, an agent is told to ask.
 */

import { isAgentEnvironment } from '../../utils/agent-guard.js';
import { ValidationError } from '../../utils/errors.js';
import { personIsHere } from '../../utils/person-here.js';
import { shortCode } from '../account/machine-view.js';
import type { BackupLine, Choice, NamedRepository } from './backup-lines.js';
import { HOME_STORE } from './backup-store-pick.js';

export const withoutLatest = (key: string): string => key.replace(/:latest$/, '');

export const whyInDoubt = ({ key, machine }: NamedRepository): string =>
  `"${withoutLatest(key)}" has newer backups from a machine that this config does not know. ${machine ? `"${machine}"` : 'Its machine'} may have been installed anew since, or it is a copy somewhere else`;

export function why(
  { key, machine }: NamedRepository,
  own: BackupLine[],
  anyLine: boolean,
  fits: number
): string {
  if (anyLine) return `More than one backup fits "${key}"`;
  if (own.length === 0) return `"${key}" has no backup of its own`;
  if (fits === 1) return `"${key}" has no backup that early${machine ? ` from "${machine}"` : ''}`;
  if (machine && fits === 0) return `"${key}" has no backup from "${machine}"`;
  if (fits === 0) return `"${key}" has no backup from the machine it is on`;
  return `"${key}" has backups from more than one machine`;
}

export const EARLIER = 'earlier backups, stored with those of the app it was restored from';

/** "nextcloud:pre-cve (a fork) on m1". */
export function ownerText({
  repository,
  machine,
  isFork,
  isOldPlace,
  isReplaced,
}: BackupLine): string {
  const old = isOldPlace ? ', which is not its place in the config' : '';
  const earlier = isReplaced ? `, ${EARLIER}` : '';
  return `${repository} (${isFork ? 'a fork' : 'the app'}) on ${machine}${old}${earlier}`;
}

/** What the list has, for the sentence below it. */
interface Offer {
  named: NamedRepository;
  /** Lines of the named repository, and of the others, are in the list. */
  own: BackupLine[];
  others: BackupLine[];
  /** The others by their names in the config. */
  forks: string[];
  /**
   * Machines that a command can name and be understood: not where one that nobody knows has a newer backup, because then the name of
   * a machine is in doubt every time. Its code never is.
   */
  certain: Set<string>;
}

/** The machines whose name settles it, although the list has lines of unknown ones. */
function certainMachines(own: Choice[]): Set<string> {
  const isNewer = (a: Choice, b: Choice) =>
    Date.parse(a.snapshot.createdAt) > Date.parse(b.snapshot.createdAt);
  const strangers = own.filter(({ line }) => line.isUnknownMachine);
  return new Set(
    own.flatMap((choice) => {
      const name = choice.line.machineName;
      return name && !strangers.some((other) => isNewer(other, choice)) ? [name] : [];
    })
  );
}

const download = (repo: string): string =>
  `rdc backup download ${repo} --store --to <directory> --at <id>`;
/** Without an id: the newest of that machine, tonight and every other night. */
const nightly = (
  repo: string,
  { machineName = '', machineId }: BackupLine,
  certain: Set<string>
): string =>
  `rdc backup download ${repo}@${certain.has(machineName) ? machineName : shortCode(String(machineId))} --store --to <directory>`;
const browse = (repo: string): string => `rdc backup browse ${repo} --at <id>`;
const restore = ({ key, machine = '<machine>' }: NamedRepository): string =>
  `rdc backup restore ${withoutLatest(key)}@${machine} -m <machine> --as <name> --at <id>`;

function waysOfRestore({ named, own, others, certain }: Offer): string[] {
  const name = withoutLatest(named.key);
  const elsewhere = [...certain].filter((place) => place !== named.machine);
  return [
    ...(own.length > 0 ? [`One of "${name}": repeat the command with --at <id>`] : []),
    ...(others.length > 0
      ? ['One of another repository: repeat the command with --at <id> --any-stream']
      : []),
    ...(elsewhere.length > 0
      ? [`Or name the machine: ${elsewhere.map((m) => `${name}@${m}`).join(', ')}`]
      : []),
  ];
}

/** Neither needs the licence of the app on its machine: a restore gets one for the lineage it reads. */
export const waysToEarlier = (named: NamedRepository, id: string): string =>
  `${restore(named)}, or ${download(withoutLatest(named.key))}`.replaceAll('<id>', id);

/** `browse`, `check` and `download` name the repository itself. The first two read on its machine, which may be the one that has died. */
function waysOfReading({ named, own, others, forks, certain }: Offer): string[] {
  const name = withoutLatest(named.key);
  const command = named.command === 'download' ? download : browse;
  const repositories = [...(own.length > 0 ? [name] : []), ...forks];
  const onMachine = named.command !== 'download' && repositories.length > 0;
  const earlier = onMachine && own.some(({ isReplaced }) => isReplaced);
  return [
    ...repositories.map((repo) => `One of "${repo}": ${command(repo)}`),
    ...(earlier ? [`One of its earlier backups: ${waysToEarlier(named, '<id>')}`] : []),
    ...(named.command === 'download' && own.length > 0
      ? [
          `For a script, name the machine once, and it goes on by itself: ${[...new Set(own.map((line) => nightly(name, line, certain)))].join(', or ')}`,
        ]
      : []),
    ...(onMachine
      ? [`If "${named.machine}" does not run any more: ${repositories.map(download).join(', or ')}`]
      : []),
    ...(others.some(({ key }) => key === undefined)
      ? [`One that has no name in this config: ${restore(named)} --any-stream`]
      : []),
  ];
}

/**
 * What to type next, for whoever reads the list: only what works for this command and for a line that is in it.
 * backup-ways-on.test.ts runs every one of them.
 */
function waysOn(named: NamedRepository, choices: Choice[]): string {
  const lines = choices.map(({ line }) => line);
  const others = lines.filter((line) => line.repositoryGuid !== named.guid);
  const offer: Offer = {
    ...{ named, others, own: lines.filter((line) => line.repositoryGuid === named.guid) },
    forks: [...new Set(others.flatMap(({ key }) => (key ? [withoutLatest(key)] : [])))],
    certain: certainMachines(choices.filter(({ line }) => line.repositoryGuid === named.guid)),
  };
  if (!isAgentEnvironment()) {
    return (named.command === 'restore' ? waysOfRestore : waysOfReading)(offer).join('. ');
  }
  const ask = 'Which one is meant is a question for the person: show them this list and ask';
  if (named.command === 'restore') {
    return `${ask}. ${FOR_THE_PERSON}: ${restoresOf(offer).join('. ')}`;
  }
  const ways = waysOfReading(offer);
  // A restore reads what it is told for good, so there an agent's id does not do.
  const andRestore = ways.some((way) => way.includes('rdc backup restore'))
    ? '. A restore by its id is for them to run, in a terminal of their own'
    : '';
  return `${ask}. With their answer: ${ways.join('. ')}${andRestore}`;
}

export const FOR_THE_PERSON =
  'An id from you is refused, so give them the command, to run in a terminal of their own';

/** Whole commands, for somebody who has not typed the first one. That of a path has more in it than is known here. */
function restoresOf({ named, own, others }: Offer): string[] {
  const line = named.withItsLicence ? 'the same command with --at <id>' : restore(named);
  return [
    ...(own.length > 0 ? [`One of "${withoutLatest(named.key)}": ${line}`] : []),
    ...(others.length > 0 ? [`One of another repository: ${line} --any-stream`] : []),
  ];
}

/** An agent has typed the id of a backup that is not known to be meant: what the person runs, when it is. */
export function runByThePerson(
  named: NamedRepository,
  line: BackupLine | undefined,
  id: string
): string {
  const isOwn = line?.repositoryGuid === named.guid;
  const key = isOwn ? named.key : line?.key;
  const read = named.command === 'download' ? download : browse;
  const whole = named.withItsLicence ? 'the same command' : restore(named);
  const way =
    named.command === 'restore' || key === undefined
      ? `${whole}${isOwn ? '' : ' --any-stream'}`
      : read(withoutLatest(key));
  return `Which one is meant is a question for the person: ask them. ${FOR_THE_PERSON}: ${way}`.replaceAll(
    '<id>',
    id
  );
}

const NONE_CHOSEN = 'No snapshot was chosen';

export async function ask(
  reason: string,
  named: NamedRepository,
  choices: Choice[]
): Promise<Choice> {
  if (choices.length === 0)
    throw new ValidationError(`${reason}, and no relative of it has one at that time.`);
  const rows = choices.map(({ line, snapshot, stores }) => {
    // The home store is where everybody looks first.
    const where = stores[0] === HOME_STORE ? '' : `, in the store ${stores[0]}`;
    return `  ${snapshot.snapshotId}  ${snapshot.createdAt}  ${ownerText(line)}${where}`;
  });
  // The trap of such a list: a machine that has died stores nothing any more, and an old copy elsewhere goes on every night.
  const own = choices.filter(({ line }) => line.repositoryGuid === named.guid);
  const caution =
    new Set(own.map(({ line }) => line.machineId)).size > 1
      ? '\nThe latest of them is not always the right one: a copy that was kept on another machine is backed up too.'
      : '';
  const list = `${reason}. These are the newest at that time:\n${rows.join('\n')}${caution}`;
  if (!personIsHere()) {
    throw new ValidationError(`${list}\nNothing was read. ${waysOn(named, choices)}`);
  }
  const { askChoice } = await import('../../utils/prompt.js');
  const id = await askChoice(`${reason}.${caution} Which one do you mean?`, [
    ...choices.map(({ snapshot }, i) => ({ name: rows[i].trim(), value: snapshot.snapshotId })),
    { name: 'None of them', value: '' },
  ]);
  const chosen = choices.find(({ snapshot }) => snapshot.snapshotId === id);
  if (!chosen) throw new ValidationError(`${NONE_CHOSEN}. Nothing was read.`);
  return chosen;
}
