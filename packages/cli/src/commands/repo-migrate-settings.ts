import { t } from '../i18n/index.js';
import { configService } from '../services/config/config-resources.js';
import { isForkConfig, isKnownFork } from '../services/config/grand-tag.js';
import { outputService } from '../services/core/output.js';
import { callFailed } from '../services/executor/busy.js';
import { getExecutor } from '../services/executor/executor-factory.js';
import { parseCapturedJson } from '../services/executor/renet-output.js';
import { commandJobTickets } from '../services/jobs/command-job.js';
import { stepNameOf } from '../services/jobs/steps-support.js';
import type { Moving } from '../services/repo/move.js';
import { ERROR_CODES } from '../types/errors.js';
import { CliExitError } from '../utils/cli-exit-error.js';
import { VERSION } from '../version.js';
import { parseRepositoryListOutput } from './repo-list-parser.js';
import {
  type Missing,
  NARROWEST,
  optionsFor,
  type PolicySays,
  type Reach,
  reachOf,
  widerThan,
} from './repo-migrate-width.js';
import { forkWarnings } from './repo-policy-egress.js';

/** The answers of renet's `policy get` and `policy set` that a migrate reads. */
interface PolicyAnswer extends Record<string, unknown>, PolicySays {
  allowed?: { error?: string } & Record<string, unknown>;
  carried?: string[];
}

/** What a fork may do on the machine that it leaves, as `repository_policy_set` takes it, or why nobody could read it. */
interface Carried {
  allowed?: Record<string, unknown>;
  error?: string;
  /** What was in force there. Absent when nobody could read it. */
  was?: Reach;
}

/**
 * What a fork may do lies beside its record and not in its data: its network policy, and whether its workers run. Read before the
 * move, since its disk is aside after it. Undefined for an app of its own: its network is open and its workers run whatever is
 * stored, so it has none to take along. One that may be a fork is asked about as well, because a policy that a person gave it holds.
 */
export async function readForkSettings(member: Moving): Promise<string | undefined> {
  const repo = await configService.getRepository(member.name);
  if (!repo || !isForkConfig(repo)) return undefined;
  let carried: Carried;
  try {
    const params = { name: repo.repositoryGuid };
    const answer = await ask('repository_policy_get', member.from, params, member.datastore);
    if (answer.allowed?.error) throw new Error(answer.allowed.error);
    carried = { allowed: answer.allowed, was: reachOf(answer) };
  } catch (error) {
    carried = { error: wordsOfError(error) };
  }
  return JSON.stringify(carried);
}

/**
 * The settings for a move that an earlier run has left on its way. The disk is aside on the source by then and its settings with it,
 * so the machine has no answer any more. What was read before the stop is on the ticket of that run. Without the ticket, as on
 * another computer, nobody knows them, and {@link applyForkSettings} takes them for the narrowest.
 */
export async function settingsOnTheWay(member: Moving): Promise<string | undefined> {
  const repo = await configService.getRepository(member.name);
  if (!repo || !isForkConfig(repo)) return undefined;
  const settings = keptOnTheWay(member, 'settings');
  return settings ?? JSON.stringify({ error: t('commands.repo.migrate.settingsUnread') });
}

/** What the last run of this very move had read of one app, from its ticket. */
export function keptOnTheWay(member: Moving, what: 'settings' | 'limits'): string | undefined {
  const kept = commandJobTickets()
    .sort((a, b) => (b.startedAt ?? '').localeCompare(a.startedAt ?? ''))
    .map((ticket) => ticket.steps.find((step) => stepNameOf(step.name) === 'moveComplete')?.params)
    .find((p) => p?.guid === member.guid && p.source === member.from && p.target === member.to);
  const value = kept?.[what];
  return typeof value === 'string' ? value : undefined;
}

/**
 * Give a fork the settings of {@link readForkSettings} on its new machine, before its first start there. `person` says that
 * somebody at a terminal ordered the migrate: only then the machine lets workers run that a person had let run before.
 *
 * It throws where the fork could do more there than it could before, or where nobody can say that: then it must not start. Settings
 * that would let it do more and did not come along are only said, since it starts with less.
 */
export async function applyForkSettings(arrival: {
  member: Moving;
  person: boolean;
  settings?: string;
  /** The command that starts it once the settings are right. */
  command: string;
}): Promise<void> {
  const { member, settings } = arrival;
  if (settings === undefined) return;
  const repo = await configService.getRepository(member.name);
  // Since the settings were read a person can have said that it is an app of its own.
  if (!repo || !isForkConfig(repo)) return;
  const carried = JSON.parse(settings) as Carried;
  // The machine takes the settings of a certain fork only.
  const refused = isKnownFork(repo) ? await give(arrival, repo.grandGuid, carried) : undefined;
  const failed = carried.error ?? refused;
  await assertNotWider(arrival, carried.was ?? NARROWEST, {
    isKnown: carried.was !== undefined,
    isFork: isKnownFork(repo),
  });
  if (failed === undefined) return;
  const { name, from } = member;
  outputService.warn(
    t('commands.repo.migrate.settingsNotCarried', { name, machine: from, error: failed })
  );
}

/**
 * Tell the new machine that it is a fork, and hand its settings over when it has any: a machine that knows of no fork limits
 * nothing. Answers why that did not work, or undefined.
 */
async function give(
  { member, person }: { member: Moving; person: boolean },
  grand: string | undefined,
  { allowed }: Carried
): Promise<string | undefined> {
  try {
    const answer = await ask('repository_policy_set', member.to, {
      name: member.guid,
      grand,
      lineage_by: 'proven', // the machine judges it by that, and a word that a person gave there stays
      ...(allowed && { allowed: JSON.stringify(allowed) }),
      ...(person && { by: 'person' }),
      through: `rdc ${VERSION}`,
    });
    sayCarried(member.name, answer);
    return undefined;
  } catch (thrown) {
    return wordsOfError(thrown);
  }
}

/**
 * Ask the new machine what is in force for it there, and refuse the start when that is more than `was`. The answer of the hand-over
 * alone is not enough: a machine can have kept a setting from an earlier stay, and it can take none without an error.
 */
async function assertNotWider(
  { member, command }: { member: Moving; command: string },
  was: Reach,
  { isKnown, isFork }: { isKnown: boolean; isFork: boolean }
): Promise<void> {
  const { name, from, to, guid } = member;
  const now = await reachThere(guid, to);
  const missing: Missing[] = now ? widerThan(now, was) : unsaid(was);
  // One that runs there has started already, and what it may do now is what somebody said since.
  if (missing.length === 0 || (await runsThere(guid, to))) return;
  const lineage = isFork ? '' : '--lineage fork ';
  const vars = {
    ...{ name, from, to, command },
    settings: missing.map(missingName).join(', '),
    set: `rdc repo policy set ${name} ${lineage}${optionsFor(missing, was)}`,
  };
  const said = isKnown
    ? t('commands.repo.migrate.settingsMissing', vars)
    : t('commands.repo.migrate.settingsMissingUnread', vars);
  throw new SettingsMissing(
    isFork ? said : `${said} ${t('commands.repo.migrate.settingsIfApp', { name })}`
  );
}

/** Without an answer every setting that held it can be missing. One that was open in all of them cannot come out wider. */
function unsaid(was: Reach): Missing[] {
  return widerThan({ egress: 'open', shellsExempt: true, workers: true }, was);
}

async function reachThere(guid: string, machine: string): Promise<Reach | undefined> {
  try {
    return reachOf(await ask('repository_policy_get', machine, { name: guid }));
  } catch {
    return undefined;
  }
}

async function runsThere(guid: string, machine: string): Promise<boolean> {
  try {
    const listed = await getExecutor().execute({
      functionName: 'repository_list',
      machineName: machine,
      params: {},
      captureOutput: true,
      quietSpinners: true,
      probe: true,
    });
    if (!listed.success || !listed.stdout) return false;
    return parseRepositoryListOutput(listed.stdout).some((one) => one.name === guid && one.mounted);
  } catch {
    return false;
  }
}

/** A fork that was not started because it could do more than before. Its text names every command, so no other hint follows. */
export class SettingsMissing extends CliExitError {
  constructor(message: string) {
    super(ERROR_CODES.STATE_MISMATCH, message);
  }
}

const wordsOfError = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

const missingName = (one: Missing): string =>
  ({
    network: t('commands.repo.migrate.settingNetwork'),
    shells: t('commands.repo.migrate.settingShells'),
    workers: t('commands.repo.migrate.settingWorkers'),
  })[one];

function sayCarried(name: string, answer: PolicyAnswer): void {
  const settings = (answer.carried ?? []).map(settingName).join(', ');
  if (settings) {
    outputService.info(`  ${t('commands.repo.migrate.settingsCarried', { name, settings })}`);
  }
  for (const line of forkWarnings(answer)) outputService.warn(line);
}

const settingName = (key: string) =>
  key === 'workers'
    ? t('commands.repo.migrate.settingWorkers')
    : t('commands.repo.migrate.settingNetwork');

async function ask(
  functionName: 'repository_policy_get' | 'repository_policy_set',
  machineName: string,
  params: Record<string, unknown>,
  datastore?: string
): Promise<PolicyAnswer> {
  const result = await getExecutor().execute({
    functionName,
    machineName,
    datastore,
    params,
    captureOutput: true,
    quietSpinners: true,
    // Its answer decides what comes next, so `--background` must not hand back a ticket here.
    probe: true,
  });
  if (!result.success || !result.stdout) throw callFailed(result, result.error ?? functionName);
  return parseCapturedJson<PolicyAnswer>(result.stdout);
}
