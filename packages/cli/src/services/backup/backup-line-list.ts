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
}

const download = (repo: string): string =>
  `rdc backup download ${repo} --store --to <directory> --at <id>`;
/** Without an id: the newest of that machine, tonight and every other night. */
const nightly = (repo: string, { machineName, machineId }: BackupLine): string =>
  `rdc backup download ${repo}@${machineName ?? shortCode(String(machineId))} --store --to <directory>`;
const browse = (repo: string): string => `rdc backup browse ${repo} --at <id>`;
const restore = ({ key, machine = '<machine>' }: NamedRepository): string =>
  `rdc backup restore ${withoutLatest(key)}@${machine} -m <machine> --as <name> --at <id>`;

function waysOfRestore({ named, own, others }: Offer): string[] {
  const name = withoutLatest(named.key);
  const places = own.flatMap(({ machineName }) => (machineName ? [machineName] : []));
  const elsewhere = [...new Set(places)].filter((place) => place !== named.machine);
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
function waysOfReading({ named, own, others, forks }: Offer): string[] {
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
          `For a script, name the machine once, and it goes on by itself: ${[...new Set(own.map((line) => nightly(name, line)))].join(', or ')}`,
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
  if (isAgentEnvironment()) {
    return 'Which one is meant is a question for the person: show them this list and ask.';
  }
  const lines = choices.map(({ line }) => line);
  const others = lines.filter((line) => line.repositoryGuid !== named.guid);
  const offer: Offer = {
    ...{ named, others, own: lines.filter((line) => line.repositoryGuid === named.guid) },
    forks: [...new Set(others.flatMap(({ key }) => (key ? [withoutLatest(key)] : [])))],
  };
  return (named.command === 'restore' ? waysOfRestore : waysOfReading)(offer).join('. ');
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
