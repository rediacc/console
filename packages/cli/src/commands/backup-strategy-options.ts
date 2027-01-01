/**
 * `backup strategy set` flags to the stored shape: destinations, repo filters, retention and the
 * strategy update. Parsing and validation only; applying the result is in backup-strategy.ts.
 */
import { BACKUP_DEFAULTS } from '@rediacc/shared/config';
import { t } from '../i18n/index.js';
import { parseRetentionSpec, RetentionSpecError } from '../services/backup/backup-retention.js';
import type { ScheduledStrategy } from '../services/backup/backup-schedule-targets.js';
import {
  bandwidthToBytesPerSecond,
  destinationTarget,
  isReplicateDestination,
  parseCpuLimitPercent,
  readCapBytesPerSecond,
  replicationReason,
  sameStoreReason,
  uploadDestinations,
} from '../services/backup/backup-strategy-validate.js';
import { configService } from '../services/config/config-resources.js';
import { outputService } from '../services/core/output.js';
import type { BackupStrategyConfig, BackupStrategyDestination } from '../types/index.js';
import { BackupDestinationSchema, parseConfig } from '../utils/config-schema.js';
import { ValidationError } from '../utils/errors.js';

export function resolveEnabledFlag(enable?: boolean, disable?: boolean): boolean | undefined {
  if (enable) return true;
  if (disable) return false;
  return undefined;
}

interface UpsertDestOpts {
  strategyName: string;
  destinationName: string;
  enabled?: boolean;
  bwlimit?: string;
  /** A registered store id the destination writes to; absent keeps the stored one (or `home`). */
  target?: string;
  /** Makes the destination a replicate one: the account server copies this store into `target`, so the machine uploads nothing to it. */
  replicateFrom?: string;
}

/**
 * Drop keys whose value is undefined.
 *
 * Load-bearing, not tidiness. `configService.addBackupDestination` merges an
 * update over the stored destination with `{...existing, ...dest}`, and zod
 * KEEPS an optional key that was passed as an explicit `undefined` (verified on
 * zod 3.25.76: `parse({enabled: undefined})` yields an own `enabled` property).
 * A spread over that own property overwrites the stored value with undefined,
 * so before this, `backup strategy set s --destination d --bwlimit 6M` silently
 * re-ENABLED a destination the operator had disabled, and any set call without
 * `--bwlimit` silently dropped a per-destination bandwidth cap.
 */
function definedOnly(o: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined));
}

/**
 * Build the destination record to store, from the flags. Pure: no config reads,
 * no writes, so a test can drive the exact object the operator's flags produce
 * and hand it straight to the unit generator. Every destination is the chunk
 * store (`hosted-service`); `target` names the registered store it writes to, and an
 * existing destination's stored target is kept by the merge in `addBackupDestination`
 * when the flag is absent.
 */
export function buildDestination(
  o: Omit<UpsertDestOpts, 'strategyName'>
): BackupStrategyDestination {
  return parseConfig(
    BackupDestinationSchema,
    definedOnly({
      kind: BACKUP_DEFAULTS.NEW_DESTINATION_KIND,
      name: o.destinationName,
      enabled: o.enabled,
      bandwidthLimit: o.bwlimit,
      target: o.target,
      ...(o.replicateFrom === undefined ? {} : { mode: 'replicate', from: o.replicateFrom }),
    }),
    'backup destination'
  );
}

/** A replicate destination copies `from` into its target: refuse a self-copy where it is typed, with the target the merge would leave (the flag, else the stored one, else `home`). */
export async function assertReplicaIsNotSelfCopy(
  o: Pick<UpsertDestOpts, 'strategyName' | 'destinationName' | 'target' | 'replicateFrom'>
): Promise<void> {
  if (o.replicateFrom === undefined && o.target === undefined) return;
  const stored = (await configService.getBackupStrategy(o.strategyName))?.destinations.find(
    (d) => d.name === o.destinationName
  );
  // Without --replicate-from the stored source stands, so a new --target is checked against it too.
  const storedFrom = stored?.mode === 'replicate' ? stored.from : undefined;
  const from = o.replicateFrom ?? storedFrom;
  if (from === undefined) return;
  const target = destinationTarget({ target: o.target ?? stored?.target });
  if (from === target) {
    throw new ValidationError(
      `Backup destination "${o.destinationName}" would replicate "${from}" into itself; pass --target <storeId> naming a different store than ${o.replicateFrom === undefined ? 'the stored source' : '--replicate-from'}.`
    );
  }
}

/**
 * One store holds one destination of a strategy, so a destination that would take the store of another one is refused where it is typed.
 * A disabled destination takes no store: two of them change places when one is disabled first. A pair that shares a store already is not
 * the doing of this command, so another option of it can still be changed.
 */
export async function assertStoreIsFree(
  o: Pick<UpsertDestOpts, 'strategyName' | 'destinationName' | 'target' | 'enabled'>
): Promise<void> {
  const destinations = (await configService.getBackupStrategy(o.strategyName))?.destinations ?? [];
  const stored = destinations.find((d) => d.name === o.destinationName);
  if ((o.enabled ?? stored?.enabled) === false) return;
  const target = destinationTarget({ target: o.target ?? stored?.target });
  if (stored && stored.enabled !== false && destinationTarget(stored) === target) return;
  const other = destinations.find(
    (d) => d.name !== o.destinationName && d.enabled !== false && destinationTarget(d) === target
  );
  if (!other) return;
  throw new ValidationError(
    `${sameStoreReason(other.name, o.destinationName, target)} Nothing was changed.`
  );
}

/** Stands in a printed command for a store that the person picks. */
const ANY_STORE = '<storeId>';

/**
 * A replica and the destination that it copies from come and go in commands of their own, so the state in between is saved. It cannot be
 * scheduled, and this says so with the command that comes next.
 */
export async function sayReplicaWithoutSource(strategyName: string): Promise<void> {
  const strategy = await configService.getBackupStrategy(strategyName);
  const enabled = (strategy?.destinations ?? []).filter((d) => d.enabled !== false);
  const reason = replicationReason(enabled);
  if (!reason) return;
  const replicas = enabled.filter(isReplicateDestination);
  const copied = new Set(replicas.map(destinationTarget));
  const chained = replicas.find((d) => d.from !== undefined && copied.has(d.from));
  const uploaded = new Set(uploadDestinations(enabled).map(destinationTarget));
  const from = replicas.find((d) => d.from !== undefined && !uploaded.has(d.from))?.from;
  const next = chained
    ? `--destination ${chained.name} --replicate-from ${ANY_STORE}`
    : `--destination <name> --target ${from ?? ANY_STORE}`;
  outputService.warn(
    `Strategy "${strategyName}" is saved and cannot be scheduled as it is now. ${reason} Next: rdc backup strategy set ${strategyName} ${next}`
  );
}

export async function upsertBackupDestination(o: UpsertDestOpts): Promise<void> {
  await configService.addBackupDestination(o.strategyName, buildDestination(o));
}

// parseRepoFilter turns a comma-separated --include/--exclude value into a repo list, or returns undefined to CLEAR the filter. An empty string or the literal "none" (and a value that is only separators/whitespace) clears it, which is what drops a strategy's include/exclude entirely (e.g. a cold backup covering
// all repos again). setBackupStrategy merges with `{...existing, ...update}`, and
// an undefined value is dropped on JSON write, so the key is removed.
export function parseRepoFilter(raw: string): string[] | undefined {
  const trimmed = raw.trim();
  if (trimmed === '' || trimmed.toLowerCase() === 'none') return undefined;
  const list = trimmed
    .split(',')
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
  // `name:*` is stored behind its bare name, because the retention and replication pushes match a family by that name.
  const stored = list.flatMap((ref) => (ref.endsWith(':*') ? [ref.slice(0, -2), ref] : [ref]));
  return stored.length > 0 ? [...new Set(stored)] : undefined;
}

/** `--retention` to the stored policy; `none` or an empty value clears it. */
export function parseRetentionOption(raw: string): BackupStrategyConfig['retention'] {
  try {
    return parseRetentionSpec(raw);
  } catch (error) {
    if (error instanceof RetentionSpecError) {
      throw new ValidationError(t('commands.backup.strategy.set.retentionInvalid', { value: raw }));
    }
    throw error;
  }
}

type StrategyUpdate = Partial<ScheduledStrategy>;

/** The upload, read and CPU caps. All validated here, at set time: an unparseable value stored now would only surface later as an unschedulable strategy. */
function applyCapOptions(
  u: StrategyUpdate,
  opts: { bwlimit?: string; readBwlimit?: string; cpuLimit?: string }
): void {
  if (opts.bwlimit !== undefined) {
    if (opts.bwlimit.trim() === '') {
      throw new ValidationError(
        t('commands.backup.snapshot.bwlimitInvalid', { value: opts.bwlimit })
      );
    }
    bandwidthToBytesPerSecond(opts.bwlimit);
    u.bandwidthLimit = opts.bwlimit;
  }
  if (opts.readBwlimit !== undefined) applyReadCap(u, opts.readBwlimit);
  // `none` clears the ceiling, so the verb default (50 percent of all cores) applies again.
  if (opts.cpuLimit !== undefined) {
    u.cpuLimit =
      opts.cpuLimit.trim().toLowerCase() === 'none'
        ? undefined
        : parseCpuLimitPercent(opts.cpuLimit);
  }
}

/** `none` clears the read cap, so the verb default applies again. */
function applyReadCap(u: StrategyUpdate, value: string): void {
  const raw = value.trim();
  if (raw.toLowerCase() === 'none') {
    u.readBandwidthLimit = undefined;
    return;
  }
  if (raw === '') {
    throw new ValidationError(t('commands.backup.snapshot.readBwlimitInvalid', { value }));
  }
  readCapBytesPerSecond(raw);
  u.readBandwidthLimit = value;
}

/** include and exclude are mutually exclusive, so setting one clears the other. An empty or "none" value clears the filter entirely. */
function applyRepoFilters(u: StrategyUpdate, opts: { include?: string; exclude?: string }): void {
  if (opts.include !== undefined) {
    u.include = parseRepoFilter(opts.include);
    u.exclude = undefined;
  }
  if (opts.exclude !== undefined) {
    u.exclude = parseRepoFilter(opts.exclude);
    u.include = undefined;
  }
}

export function buildStrategyUpdate(
  opts: {
    cron?: string;
    mode?: string;
    bwlimit?: string;
    readBwlimit?: string;
    cpuLimit?: string;
    include?: string;
    exclude?: string;
    includeForks?: boolean;
    retention?: string;
  },
  enabled: boolean | undefined
): StrategyUpdate {
  const u: StrategyUpdate = {};
  if (opts.retention !== undefined) u.retention = parseRetentionOption(opts.retention);
  if (opts.cron !== undefined) u.schedule = opts.cron;
  if (opts.mode !== undefined) {
    // `--mode cold` used to be refused here, because the scheduled verb could only take a hot snapshot and accepting the flag would have promised a quiesce that never happened. `backup snapshot --cold` exists now, so both modes schedule and there is nothing left to refuse: the schema's
    // enum is exactly hot|cold, so any other value fails at config load.
    u.mode = opts.mode as 'hot' | 'cold';
  }
  if (enabled !== undefined) u.enabled = enabled;
  applyCapOptions(u, opts);
  applyRepoFilters(u, opts);
  // Off is the default, so it is stored as an absent key.
  if (opts.includeForks !== undefined) u.includeForks = opts.includeForks || undefined;
  return u;
}
