/**
 * What `machine prune` says and asks before its first change: the leftovers and the disks that would go, by a look at the machine
 * made for the question. A yes covers these disks and no other one that turns up later.
 */

import {
  getRepositories,
  type ListResult,
  type RepositoryInfo,
} from '@rediacc/shared/renet-contract/data/list-types.generated';
import { t } from '../../i18n/index.js';
import { configService } from '../../services/config/config-resources.js';
import { outputService } from '../../services/core/output.js';
import { currentRequestContext, yesGiven } from '../../services/core/request-context.js';
import { callFailed } from '../../services/executor/busy.js';
import { getExecutor } from '../../services/executor/executor-factory.js';
import { fetchMachineStatus } from '../../services/machine/machine-status.js';
import { machineWords } from '../../services/repo/machine-words.js';
import { isRepoRunning } from '../../services/repo/orphan-repos.js';
import { type AnalyzeOptions, analyzePrune, machineClock } from '../../services/repo/prune.js';
import { classifyRepoType } from '../../utils/repo-classify.js';
import { buildPrunePreviewRows, parseDatastorePruneOutput } from '../datastore-prune-parser.js';

export interface PruneForms {
  dryRun?: boolean;
  orphanedRepos?: boolean;
  pruneUnknown?: boolean;
  /** Only the base copies of pushes (prune-push-bases.ts). */
  pushBases?: boolean;
  forceDeleteMounted?: boolean;
  force?: boolean;
  graceDays?: number;
  yes?: boolean;
  debug?: boolean;
}

/** What a yes covers. A disk that it does not name stays, also when the machine shows it a moment later. */
export interface Covered {
  /** By GUID. Undefined in a service, which deletes no disk. */
  disks?: ReadonlySet<string>;
  /** The machine did not say which disks it has, so none is covered. */
  isUnread?: boolean;
  /** Whether the question named archived records whose time is over. */
  records: boolean;
}

/** `covered` is undefined when nobody was to be asked: with --yes and --dry-run. */
export interface PruneAnswer {
  goOn: boolean;
  covered?: Covered;
}

interface GoingDisk {
  repo: RepositoryInfo;
  /** Deleted so lately that it stays without --force or --grace-days. */
  isEarly: boolean;
}

const messageOf = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

/** The two phase outputs of one `machine_prune` job, split at its `{"prune_phase": ...}` marker lines. */
export function splitPrunePhases(output: string | undefined): { datastore: string; units: string } {
  const phases: Record<string, string[]> = { datastore: [], units: [] };
  let current: string[] | undefined;
  for (const line of (output ?? '').split('\n')) {
    try {
      const marker = (JSON.parse(line) as { prune_phase?: string } | null)?.prune_phase;
      if (marker !== undefined) {
        // Only the two known phases own lines; `constructor` and the like are not phases.
        current = Object.hasOwn(phases, marker) ? phases[marker] : undefined;
        continue;
      }
    } catch {
      // Not a marker line.
    }
    current?.push(line);
  }
  return { datastore: phases.datastore.join('\n').trim(), units: phases.units.join('\n').trim() };
}

/** The indented lines of the units preview, one per thing that goes. A preview of another form is shown whole, not guessed at. */
function unitsIn(preview: string): string {
  const lines = preview.split('\n').map((line) => line.replace(/^\[[^\]]+\] ?/, ''));
  if (preview === '' || lines.some((line) => /^nothing to prune/i.test(line))) return '';
  const things = lines.filter((line) => /^ {2,}\S/.test(line));
  return (things.length > 0 ? things : lines).join('\n');
}

/** What the base run would remove, as sentences; none when there is nothing. Throws when the machine does not say. */
async function lookAtLeftovers(machine: string, debug: boolean | undefined): Promise<string[]> {
  const result = await getExecutor().execute({
    functionName: 'machine_prune',
    machineName: machine,
    params: { dry_run: true },
    debug,
    captureOutput: true,
    probe: true,
  });
  if (!result.success) throw callFailed(result, result.error ?? `exit ${result.exitCode}`);
  const { datastore, units } = splitPrunePhases(result.stdout);
  const kinds = new Map<string, number>();
  for (const { type } of buildPrunePreviewRows(parseDatastorePruneOutput(datastore))) {
    kinds.set(type, (kinds.get(type) ?? 0) + 1);
  }
  const said = [...kinds].map(([kind, count]) => `${kind} ${count}`).join(', ');
  const going = unitsIn(units);
  return [
    ...(said === '' ? [] : [t('commands.machine.prune.ask.leftovers', { kinds: said })]),
    ...(going === '' ? [] : [t('commands.machine.prune.ask.units', { units: going })]),
  ];
}

/** The images that the two forms look at. */
async function candidatesOf(status: ListResult, forms: PruneForms): Promise<RepositoryInfo[]> {
  const repos = getRepositories(status);
  if (forms.orphanedRepos) return repos;
  const records = new Map(
    (await configService.listRepositories()).map(({ config }) => [config.repositoryGuid, config])
  );
  return repos.filter(
    (repo) =>
      classifyRepoType({ is_fork: Boolean(repo.is_fork) }, records.get(repo.name)) === 'unknown'
  );
}

/** The disks that would go, by the same judgement as the run. */
async function lookAtDisks(
  machine: string,
  status: ListResult,
  forms: PruneForms
): Promise<GoingDisk[]> {
  const repos = await candidatesOf(status, forms);
  const guids = repos.map(({ name }) => name);
  const common: AnalyzeOptions = {
    machine,
    quietUnknown: true,
    machineNow: machineClock(status),
  };
  const { force, graceDays } = forms;
  const { orphaned } = await analyzePrune(guids, { ...common, force, graceDays });
  const isShortened = force === true || graceDays !== undefined;
  const plain = isShortened ? (await analyzePrune(guids, common)).orphaned : orphaned;
  const goes = new Set(orphaned.map(({ guid }) => guid));
  const goesAnyway = new Set(plain.map(({ guid }) => guid));
  return repos
    .filter(({ name }) => goes.has(name))
    .filter((repo) => forms.forceDeleteMounted === true || !isInUse(repo))
    .map((repo) => ({ repo, isEarly: !goesAnyway.has(repo.name) }));
}

const isInUse = (repo: RepositoryInfo): boolean => Boolean(repo.mounted) || isRepoRunning(repo);

function stateOf(repo: RepositoryInfo): string {
  if (isRepoRunning(repo)) return t('commands.machine.prune.ask.runs');
  return repo.mounted
    ? t('commands.machine.prune.ask.mounted')
    : t('commands.machine.prune.ask.rests');
}

/** Only the machine can prove that a disk is a copy, and an older one does not say it in its list. */
function endOf({ lineage }: RepositoryInfo): string {
  if (lineage === undefined) return t('commands.machine.prune.ask.machineDecides');
  return lineage === 'fork'
    ? t('commands.machine.prune.ask.atOnce')
    : t('commands.machine.prune.ask.aWeek');
}

function sayDisk({ repo }: GoingDisk): string {
  return t('commands.machine.prune.ask.disk', {
    guid: repo.name.slice(0, 8),
    size: repo.size_human,
    written: repo.modified_human,
    state: stateOf(repo),
    end: endOf(repo),
  });
}

/** What the disks part of the question says: each disk, and what the two force options take in addition. */
function sayDisks(going: readonly GoingDisk[]): string[] {
  if (going.length === 0) return [];
  const inUse = going.filter(({ repo }) => isInUse(repo)).length;
  const early = going.filter(({ isEarly }) => isEarly).length;
  return [
    t('commands.machine.prune.ask.disks', { count: going.length }),
    ...going.map(sayDisk),
    ...(inUse > 0 ? [t('commands.machine.prune.ask.takesInUse', { count: inUse })] : []),
    ...(early > 0 ? [t('commands.machine.prune.ask.takesEarly', { count: early })] : []),
  ];
}

/** Archived records whose time is over leave the config at the end of the run with --orphaned-repos. */
async function sayRecords(forms: PruneForms): Promise<string[]> {
  if (!forms.orphanedRepos) return [];
  const { expired } = await configService.expiredArchives();
  return expired.length > 0
    ? [t('commands.machine.prune.ask.records', { count: expired.length })]
    : [];
}

interface Look {
  /** What goes, as sentences. */
  goes: string[];
  /** What stays because it could not be looked at. */
  stays?: string;
  covered: Covered;
}

/** Without the disks nothing of the two forms goes. A record can be the last trace of a disk that nobody has seen, so it stays too. */
function unread(machine: string, error: unknown): Look {
  const reason = machineWords(messageOf(error));
  return {
    goes: [],
    stays: t('commands.machine.prune.ask.disksUnread', { machine, reason }),
    covered: { disks: new Set(), isUnread: true, records: false },
  };
}

async function lookAtForms(machine: string, forms: PruneForms): Promise<Look> {
  if (!(forms.orphanedRepos || forms.pruneUnknown))
    return { goes: [], covered: { records: false } };
  // A service deletes no image, whatever it is told (deleteJudgedImage).
  if (currentRequestContext()) {
    const goes = await sayRecords(forms);
    return { goes, covered: { records: goes.length > 0 } };
  }
  let status: ListResult;
  try {
    status = await fetchMachineStatus(machine, {
      sections: ['repositories', 'system'],
      debug: forms.debug,
    });
  } catch (error) {
    return unread(machine, error);
  }
  // A config that cannot be read refuses the run here, before anything has changed.
  const going = await lookAtDisks(machine, status, forms);
  // On a machine without any repository the run ends before it comes to the records.
  const records = getRepositories(status).length > 0 ? await sayRecords(forms) : [];
  const disks = new Set(going.map(({ repo }) => repo.name));
  return {
    goes: [...sayDisks(going), ...records],
    covered: { disks, records: records.length > 0 },
  };
}

/** Look, say what would go, and ask. Without anything that would go there is no question. */
export async function mayPrune(machine: string, forms: PruneForms): Promise<PruneAnswer> {
  if (forms.dryRun || forms.yes || yesGiven()) return { goOn: true };
  outputService.info(t('commands.machine.prune.ask.looking', { machine }));
  const leftovers = await lookAtLeftovers(machine, forms.debug).catch((error: unknown) => [
    t('commands.machine.prune.ask.leftoversUnread', {
      machine,
      reason: machineWords(messageOf(error)),
    }),
  ]);
  const look = await lookAtForms(machine, forms);
  const goes = [...leftovers, ...look.goes];
  const stays = look.stays === undefined ? [] : [look.stays];
  if (goes.length === 0) {
    for (const line of stays) outputService.warn(line);
    return { goOn: true, covered: look.covered };
  }
  const head = t('commands.machine.prune.ask.goes', { machine });
  const question = [head, ...goes, ...stays, t('commands.machine.prune.ask.confirm')].join('\n');
  const { askConfirm } = await import('../../utils/prompt.js');
  if (await askConfirm(question)) return { goOn: true, covered: look.covered };
  outputService.info(t('status.cancelled'));
  return { goOn: false };
}
