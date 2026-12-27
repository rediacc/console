/**
 * Strategy-level snapshot retention: the `--retention "last=7,daily=7"` spec, the cron-fit check and
 * the push of a strategy's policy to the lineages it covers.
 *
 * The CLI declares, the account server enforces (retentionPolicySweep). A strategy's policy is a
 * DEFAULT for the repositories it covers: a per-repo `backup retention set` is the more specific
 * statement and wins, so the automatic pushes (`backup schedule`, `backup run`) only fill lineages
 * that have no lineage-level policy. `backup strategy set --retention` is the explicit act that
 * overwrites, because the operator just changed the number on purpose.
 */

import { formatDuration, parseDurationSeconds } from '@rediacc/shared/backup/duration';
import type { RdcConfig, RepoFamily } from '@rediacc/shared/config-schema';
import { t } from '../../i18n/index.js';
import type { BackupStrategyConfig } from '../../types/index.js';
import { type AccountFetchOptions, accountServerFetch } from '../account/account-client.js';
import { fetchWithDeleteApproval, sayBeforeAsking } from '../account/delete-approval.js';
import { getSubscriptionTokenState } from '../account/subscription-auth.js';
import { configService } from '../config/config-resources.js';
import { outputService } from '../core/output.js';
import {
  forksIn,
  isSameRule,
  type RuleConflict,
  ruleConflicts,
  ruleLineages,
  type SharedRepo,
} from './strategy-lineages.js';

export interface RetentionSpec {
  keepLast?: number;
  keepHourly?: number;
  keepDaily?: number;
  keepWeekly?: number;
  keepMonthly?: number;
  keepYearly?: number;
  /** Keep every snapshot within this many seconds of the stream's newest (`within=24h`). */
  keepWithinSeconds?: number;
}

type RetentionKnob = keyof RetentionSpec;

/** Spec names, as typed in `--retention`, mapped to the wire knob. */
const SPEC_NAMES: Record<string, RetentionKnob> = {
  last: 'keepLast',
  hourly: 'keepHourly',
  daily: 'keepDaily',
  weekly: 'keepWeekly',
  monthly: 'keepMonthly',
  yearly: 'keepYearly',
  within: 'keepWithinSeconds',
};

/** Thrown for a `--retention` value that does not parse; the command turns it into a ValidationError. */
export class RetentionSpecError extends Error {}

/** A snapshot count: digits only, so `-1`, `1.5` and `1x` are refused. */
function parseCount(raw: string): number | undefined {
  return /^\d+$/.test(raw) ? Number(raw) : undefined;
}

/**
 * Parse `last=7,daily=7,weekly=4,monthly=6,within=24h`. An empty value or `none` returns undefined, which
 * clears the strategy's policy. Any unknown name, repeated name or non-integer count is refused:
 * a policy decides what gets deleted, so a guess is never acceptable.
 */
export function parseRetentionSpec(raw: string): RetentionSpec | undefined {
  const trimmed = raw.trim();
  if (trimmed === '' || trimmed.toLowerCase() === 'none') return undefined;
  const spec: RetentionSpec = {};
  for (const part of trimmed.split(',')) {
    const [knob, value] = parseSpecPart(part, raw);
    if (knob in spec) throw new RetentionSpecError(raw);
    spec[knob] = value;
  }
  return spec;
}

/** One `name=value` part of a spec: the wire knob and its parsed value, or a refusal. */
function parseSpecPart(part: string, raw: string): [RetentionKnob, number] {
  const [name, count, ...rest] = part.split('=').map((s) => s.trim());
  const knob = SPEC_NAMES[name.toLowerCase()];
  if (knob === undefined || count === undefined || rest.length > 0) {
    throw new RetentionSpecError(raw);
  }
  // The window carries a unit (`24h`); a bare number is refused, since `within=24` is 24 of what.
  const value = knob === 'keepWithinSeconds' ? parseDurationSeconds(count) : parseCount(count);
  if (value === undefined) throw new RetentionSpecError(raw);
  return [knob, value];
}

export type CronCadence = 'subdaily' | 'daily' | 'weekly' | 'monthly';

const isPlainNumber = (field: string): boolean => /^\d+$/.test(field);

/**
 * How often a 5-field cron produces a snapshot, coarsely: a specific day of month is monthly, one
 * specific weekday is weekly, a wildcard, list, range or step in the hour field is sub-daily, and
 * the rest is daily.
 */
export function cronCadence(cron: string): CronCadence {
  const [, hour, dom, , dow] = cron.trim().split(/\s+/);
  if (dom !== undefined && isPlainNumber(dom)) return 'monthly';
  if (dow !== undefined && isPlainNumber(dow)) return 'weekly';
  if (hour !== undefined && !isPlainNumber(hour)) return 'subdaily';
  return 'daily';
}

/** The knobs a cadence can never fill: one snapshot per bucket needs a snapshot per bucket. */
const USELESS_KNOBS: Record<CronCadence, { knob: RetentionKnob; flag: string }[]> = {
  subdaily: [],
  daily: [{ knob: 'keepHourly', flag: 'hourly' }],
  weekly: [
    { knob: 'keepHourly', flag: 'hourly' },
    { knob: 'keepDaily', flag: 'daily' },
  ],
  monthly: [
    { knob: 'keepHourly', flag: 'hourly' },
    { knob: 'keepDaily', flag: 'daily' },
    { knob: 'keepWeekly', flag: 'weekly' },
  ],
};

export interface RetentionCronMismatch {
  /** The spec name (`hourly`, `daily`, `weekly`). */
  knob: string;
  cadence: CronCadence;
}

/** The retention knobs a strategy declares that its cron cannot produce snapshots for. */
export function retentionCronMismatches(
  retention: RetentionSpec | undefined,
  cron: string
): RetentionCronMismatch[] {
  if (!retention) return [];
  const cadence = cronCadence(cron);
  return USELESS_KNOBS[cadence]
    .filter(({ knob }) => (retention[knob] ?? 0) > 0)
    .map(({ flag }) => ({ knob: flag, cadence }));
}

/**
 * Whether a cron fires more than once an hour while the policy holds nothing that can keep that
 * many: bucket knobs (`hourly`, `daily`, ...) keep one snapshot per bucket, so only `last` and
 * `within` use sub-hourly snapshots, and every other one of them is deleted by the next sweep.
 */
export function retentionUnusedByCadence(
  retention: RetentionSpec | undefined,
  cron: string
): boolean {
  if (!retention) return false;
  const minute = cron.trim().split(/\s+/)[0];
  if (minute === undefined || isPlainNumber(minute)) return false;
  return (retention.keepLast ?? 0) === 0 && (retention.keepWithinSeconds ?? 0) === 0;
}

interface ServerPolicyRow extends Partial<Record<RetentionKnob, number | null>> {
  lineageGuid: string;
  streamId?: string | null;
}

export interface RetentionPushResult {
  /** Lineages the policy was written to. */
  pushed: number;
  /** Lineages left alone because they already carry a lineage-level policy. */
  kept: number;
}

/** The lineage-level policies that the server has, by lineage (a stream-level row is not one). */
async function standingRules(): Promise<Map<string, ServerPolicyRow>> {
  const existing = await accountServerFetch<{ policies: ServerPolicyRow[] }>(
    '/account/api/v1/backups/retention'
  );
  const ofLineages = existing.policies.filter((row) => !row.streamId);
  return new Map(ofLineages.map((row) => [row.lineageGuid, row]));
}

type Standing = Map<string, ServerPolicyRow> | undefined;

/** A rule as `--retention` takes it. */
function specOf(rule: RetentionSpec): string {
  return Object.entries(rule)
    .flatMap(([knob, kept]) => {
      if (typeof kept !== 'number') return [];
      if (knob === 'keepWithinSeconds') return [`within=${formatDuration(kept)}`];
      return [`${knob.slice('keep'.length).toLowerCase()}=${kept}`];
    })
    .join(',');
}

/**
 * Say which repositories get a rule for the first time, before it is written: it deletes what it does not keep, and the config that
 * holds it can come from another device or an older rdc, which asked nobody.
 */
function sayFirstRule(rule: RetentionSpec, lineages: string[], config: RdcConfig): void {
  if (lineages.length === 0) return;
  outputService.warn(
    `These have had no rule about old backups, and get the one of their strategy now: ${namesOf(lineages, config)}. It keeps ${specOf(rule)} and deletes the others. For another rule: rdc backup retention set <repo>`
  );
}

/**
 * Say which repositories get no rule, since the strategy does not cover the original whose backups they share. A rule on the
 * server that is the same as that of the strategy was most likely written by an older rdc, which did not look at that. It
 * goes on deleting, and only a person can say whether it is meant. Any other rule there is somebody's own and is not named.
 */
function sayLeftOut(repos: SharedRepo[], rule: RetentionSpec, standing: Standing): void {
  const isLeft = ({ lineage }: SharedRepo): boolean => {
    const there = standing?.get(lineage);
    return there !== undefined && isSameRule(there, rule);
  };
  const say = (of: SharedRepo[], rest: (repo: string) => string): void => {
    if (of.length === 0) return;
    outputService.warn(
      `The strategy sets no rule about old backups for: ${of.map(({ ref }) => ref).join(', ')}. They share the backups of an original that it does not cover. ${rest(of[0].ref)}`
    );
  };
  say(
    repos.filter(isLeft),
    (repo) =>
      `But the same rule, ${specOf(rule)}, is on the server and deletes the others there. To take it away: rdc backup retention clear ${repo}`
  );
  say(
    repos.filter((repo) => !isLeft(repo)),
    (repo) =>
      `What is in force: rdc backup retention ${repo}. To change it: rdc backup retention set ${repo}`
  );
}

/** Say where two strategies have different rules, unless a person has set a third one there, which is what counts. */
function sayConflicts(conflicts: RuleConflict[], config: RdcConfig, standing: Standing): void {
  const rules = config.resources?.backupStrategies ?? {};
  for (const { lineage, strategies } of conflicts) {
    const there = standing?.get(lineage);
    const isTheirs = strategies.some((name) =>
      isSameRule(there ?? {}, rules[name]?.retention ?? {})
    );
    if (there && !isTheirs) continue;
    const repo = namesOf([lineage], config);
    outputService.warn(
      `These strategies have different rules about old backups for ${repo}: ${strategies.join(', ')}. Neither is sent, and what is on the server stays: rdc backup retention ${repo}. Give them the same --retention, leave ${repo} out of one, or set its own rule: rdc backup retention set ${repo}`
    );
  }
}

/** Say that a rule takes the old backups of forks too. */
export function sayForksShare(
  lineages: readonly string[],
  config: RdcConfig | null | undefined
): void {
  const forks = config ? forksIn(lineages, config) : [];
  if (forks.length === 0) return;
  outputService.info(
    `The rule deletes old backups of these too, since they share the backups of their original: ${forks.join(', ')}`
  );
}

/** The names a person knows the lineages by. */
function namesOf(lineages: string[], config: RdcConfig): string {
  const families: Record<string, RepoFamily> = config.resources?.repositories ?? {};
  const nameOf = (lineage: string): string =>
    Object.entries(families).find(([, family]) =>
      Object.values(family.tags).some((record) => record.repositoryGuid === lineage)
    )?.[0] ?? lineage;
  return lineages.map(nameOf).join(', ');
}

/** The error of a write that failed after others went through, with what is changed by now. It keeps its class and status. */
function saysHowFar(error: unknown, done: string[], open: string[], config: RdcConfig): unknown {
  if (done.length > 0 && error instanceof Error) {
    const first = error.message.replace(/\.$/, '');
    error.message = `${first}. The new rule is in force for: ${namesOf(done, config)}. Not for: ${namesOf(open, config)}`;
  }
  return error;
}

/** `asks`: a person set the rule by hand, so the passkey the account wants is waited for. */
export async function sendRule(
  rule: RetentionSpec,
  lineages: string[],
  config: RdcConfig,
  asks: boolean
): Promise<void> {
  const count = lineages.length;
  let isSaid = count < 2;
  const sayOften = () => {
    if (!isSaid) sayBeforeAsking(t('commands.backup.strategy.set.retentionAsksEach', { count }));
    isSaid = true;
  };
  const send = (path: string, options: AccountFetchOptions) =>
    asks ? fetchWithDeleteApproval(path, options, sayOften) : accountServerFetch(path, options);
  for (const [index, lineageGuid] of lineages.entries()) {
    try {
      await send('/account/api/v1/backups/retention', {
        method: 'PUT',
        body: { lineageGuid, ...rule },
      });
    } catch (error) {
      throw saysHowFar(error, lineages.slice(0, index), lineages.slice(index), config);
    }
  }
}

/**
 * Write a strategy's retention to the lineages it covers.
 *
 * `overwrite: false` (the automatic pushes) fills only lineages with no lineage-level policy, so a
 * per-repo `retention set` is never undone by the next scheduled run. `overwrite: true` (the
 * explicit `strategy set --retention`) replaces every covered lineage's policy.
 *
 * A lineage for which two strategies have different rules gets neither. `isRun` is for `backup run`, which can be somebody's
 * nightly job: what does not change from one time to the next is said at a schedule and at `strategy set`, and not there.
 *
 * Where a rule keeps less, the account server wants a passkey. The explicit push waits for it, once per lineage; an automatic one
 * hands the refusal back, and the rule waits for a person.
 *
 * `beforeWrite` gets every lineage that is about to be written, before the first one is. Its refusal ends the push.
 */
export async function pushStrategyRetention(
  strategy: Pick<BackupStrategyConfig, 'include' | 'exclude' | 'retention'>,
  opts: {
    name: string;
    overwrite: boolean;
    machineName?: string;
    isRun?: boolean;
    beforeWrite?: (lineages: string[]) => Promise<void>;
  }
): Promise<RetentionPushResult> {
  const config = await configService.getCurrent();
  if (!strategy.retention || !config) return { pushed: 0, kept: 0 };
  const { lineages, leftOut } = ruleLineages(strategy, config, opts.machineName);
  if (lineages.length === 0 && (leftOut.length === 0 || opts.isRun)) return { pushed: 0, kept: 0 };

  const how = { withUnbound: opts.overwrite };
  const conflicts = ruleConflicts(opts.name, strategy, config, how).filter(({ lineage }) =>
    lineages.includes(lineage)
  );
  const contested = new Set(conflicts.map(({ lineage }) => lineage));
  const standing = opts.overwrite ? undefined : await standingRules();
  if (!opts.isRun) {
    sayLeftOut(leftOut, strategy.retention, standing);
    sayConflicts(conflicts, config, standing);
  }
  const free = lineages.filter((lineage) => !contested.has(lineage));
  const missing = free.filter((lineage) => !standing?.has(lineage));
  await opts.beforeWrite?.(missing);
  if (!opts.overwrite) sayFirstRule(strategy.retention, missing, config);
  sayForksShare(missing, config);
  await sendRule(strategy.retention, missing, config, opts.overwrite);
  return { pushed: missing.length, kept: free.length - missing.length };
}

/** Whether an account token is available, so a push has something to authenticate with. */
export function hasAccountToken(): boolean {
  return getSubscriptionTokenState().kind === 'ready';
}
