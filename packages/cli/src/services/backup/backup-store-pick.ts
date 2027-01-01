/**
 * Which backup store a restore reads from, and when it moves to the next one.
 *
 * A lineage can hold a snapshot in several stores (one per destination). The account server ranks them, newest
 * snapshot whose last verify passed first (`GET /backups/stores/lineage/:lineageGuid`); the restore verbs take that order,
 * or the store `--from` names. A restore falls back to the next store only on a failure that is the STORE's: a 5xx, a
 * refused grant, an unreachable endpoint. A snapshot that is missing or fails its own verification is the same
 * snapshot everywhere it is asked for, so it is never retried elsewhere, and an explicit `--from` never falls back.
 */

import { formatDuration } from '@rediacc/shared/backup/duration';
import { t } from '../../i18n/index.js';
import { renderLocalExecutionFailure } from '../../utils/local-execution-failures.js';
import { accountServerFetch } from '../account/account-client.js';
import { shortName } from '../config/short-name.js';
import { outputService } from '../core/output.js';
import type { ExecuteResult } from '../executor/types.js';

/** The store every subscription has from the first day; renet takes no `--store` for it. */
export const HOME_STORE = 'home';

/** The clean-up state a store carries unless the account says otherwise. */
const CLEANUP_ENABLED = 'enabled';

/** One row of the account's per-lineage store listing. */
interface LineageStore {
  storeId: string;
  newestSnapshotId: string | null;
  newestSnapshotAt: string | null;
  lastVerifyOk: boolean | null;
}

interface LineageStoresResponse {
  stores: LineageStore[];
}

export interface StorePick {
  stores: string[];
  /** `--from` named the store: no fallback follows it. */
  explicit: boolean;
}

/**
 * The stores to try for a lineage, in order. `from` names exactly one store and no fallback follows it. Without it the
 * account's ranking is taken as given, minus a store that holds no snapshot. An older account server (404) and an
 * empty ranking both answer `home` alone, silently: that is what every restore did before stores existed. Any other
 * failure to read the ranking answers `home` too, with a warning.
 */
export async function pickStores(lineage: string, from?: string): Promise<StorePick> {
  if (from !== undefined) return { stores: [from], explicit: true };
  let ranked: LineageStore[] | undefined;
  try {
    ranked = await fetchLineageStores(lineage);
  } catch (error) {
    // Restore is disaster recovery: a ranking that cannot be read must not stop it from reading the home store, as it did before stores existed. Said out loud, since it may not be the best store.
    outputService.warn(
      t('commands.backup.restore.storeRankingUnreadable', {
        reason: error instanceof Error ? error.message : String(error),
      })
    );
  }
  const holding = (ranked ?? []).filter((s) => s.newestSnapshotId !== null).map((s) => s.storeId);
  return { stores: holding.length > 0 ? holding : [HOME_STORE], explicit: false };
}

/** The account's ranked listing of a lineage's stores; undefined from an older account server (404), which has none. */
async function fetchLineageStores(lineage: string): Promise<LineageStore[] | undefined> {
  try {
    const response: LineageStoresResponse | undefined =
      await accountServerFetch<LineageStoresResponse>(
        `/account/api/v1/backups/stores/lineage/${encodeURIComponent(lineage)}`
      );
    return Array.isArray(response?.stores) ? response.stores : [];
  } catch (error) {
    if ((error as { status?: number } | null)?.status === 404) return undefined;
    throw error;
  }
}

/** The renet `--store` param for a store: absent for `home`, which a renet without the flag also accepts. */
export function storeParam(store: string): { store?: string } {
  return store === HOME_STORE ? {} : { store };
}

/** What a failed attempt left behind to classify. */
export interface AttemptFailure {
  exitCode?: number;
  error?: string;
  errorCode?: string;
  stdout?: string;
  stderr?: string;
}

/** The snapshot's own faults: the same answer from every store, so moving on cannot help. */
const SNAPSHOT_OWN =
  /snapshot[^\n]{0,40}(not found|missing|unknown|expired)|no such snapshot|manifest[^\n]{0,40}(not found|invalid|corrupt)|verif(y|ication) failed|digest mismatch|hash mismatch|BACKUP_RETENTION_EXPIRED|SNAPSHOT_NOT_FOUND/i;

/**
 * Faults of the machine or the request, never of the store: a path absent from the snapshot (19), a snapshot whose listing cannot address the path (18), and a copy-out that failed after the fetch (ROLLED_BACK, ROLLBACK_INCOMPLETE, coded by renet). A retry elsewhere cannot help, and after a copy-out failure it could meet files the first attempt left.
 */
const LOCAL_OWN = /NO_SUCH_PATH|NO_LISTING|ROLLED_BACK|ROLLBACK_INCOMPLETE/i;

/**
 * The account server answering for a store other than the one asked (renet's session.store_mismatch and
 * session.store_not_confirmed): a server misconfiguration, never retried elsewhere, since a fallback would hide it.
 */
const SERVER_MISCONFIGURED =
  /opened the backup session on store [^\n]*not the requested|did not confirm backup store/i;

/**
 * The store's faults: a server error, a refused grant or session, an endpoint that does not answer. Node's spellings
 * and the ones renet prints, its own (pkg/i18n/locales/en.go session.*) and Go's net/http errors passed through: Go's
 * timeouts and DNS failure, a session the server still refuses after a re-mint, and a grant or session answer that is
 * not JSON (a proxy in front of the store answering an HTML error page).
 */
const STORE_SIDE =
  /\b5\d\d\b|bad gateway|service unavailable|gateway timeout|grant[^\n]{0,40}(refused|denied|forbidden|failed)|session[^\n]{0,40}(refused|denied|invalid|failed)|BACKUP_SESSION_INVALID|EGRESS_UNREACHABLE|ECONNREFUSED|ECONNRESET|ETIMEDOUT|ENOTFOUND|EHOSTUNREACH|unreachable|timed out|connection (refused|reset)|store[^\n]{0,30}suspended|STORE_SUSPENDED|i\/o timeout|context deadline exceeded|Client\.Timeout exceeded|TLS handshake timeout|no such host|session was re-minted and the server still refuses|(read-)?grant response was not JSON|session response was not JSON/i;

/**
 * Whether a failed attempt is the store's own fault. The snapshot's own faults, the machine's, and a misconfigured server
 * win over a store word in the same output, and anything unrecognised is NOT a store fault: an unknown failure is
 * surfaced, never retried elsewhere.
 */
export function isStoreFailure(failure: AttemptFailure): boolean {
  const text = [failure.errorCode, failure.error, failure.stderr, failure.stdout]
    .filter((s): s is string => typeof s === 'string')
    .join('\n');
  if (failure.exitCode === 18 || failure.exitCode === 19) return false;
  if (SNAPSHOT_OWN.test(text) || LOCAL_OWN.test(text) || SERVER_MISCONFIGURED.test(text)) {
    return false;
  }
  return STORE_SIDE.test(text);
}

export type Attempt<T> = { ok: true; value: T } | { ok: false; failure: AttemptFailure };

export type FallbackResult<T> =
  { ok: true; store: string; value: T } | { ok: false; store: string; failure: AttemptFailure };

/**
 * Run `attempt` on each store in order until one succeeds. A failure moves on only when it is the store's and the pick
 * left another store to try (an explicit `--from` never does); `onFallback` says which store failed and which is
 * next. The result names the store that served, or the store of the failure that ended the run.
 */
export async function runWithFallback<T>(
  pick: StorePick,
  attempt: (store: string) => Promise<Attempt<T>>,
  onFallback?: (failed: string, next: string, failure: AttemptFailure) => void
): Promise<FallbackResult<T>> {
  let last: { store: string; failure: AttemptFailure } = { store: HOME_STORE, failure: {} };
  for (const [index, store] of pick.stores.entries()) {
    const outcome = await attempt(store);
    if (outcome.ok) return { ok: true, store, value: outcome.value };
    last = { store, failure: outcome.failure };
    const next = pick.stores[index + 1];
    if (pick.explicit || next === undefined || !isStoreFailure(outcome.failure)) break;
    onFallback?.(store, next, outcome.failure);
  }
  return { ok: false, ...last };
}

/** Turns the requested point (`--at`) into the snapshot id it names INSIDE one store. */
export type ResolveInStore = (store: string) => Promise<string>;

/** Whether a resolve refusal is the account's answer (it carries an HTTP status), which every store would give alike. */
function isAccountError(error: unknown): boolean {
  return typeof (error as { status?: unknown } | null)?.status === 'number';
}

interface Candidate {
  index: number;
  store: string;
  snapshotId: string;
}

/**
 * The first store of the pick, from `start` on, where the point resolves. A refusal the resolver makes itself passes
 * over the store and is kept in `refusals`; an account error is thrown from the first pass (`first`) and ends the
 * search on a later one; an explicit pick throws whatever its one store answers.
 */
async function resolveFrom(
  pick: StorePick,
  resolve: ResolveInStore,
  start: number,
  first: boolean,
  refusals: unknown[]
): Promise<Candidate | undefined> {
  for (let index = start; index < pick.stores.length; index++) {
    const store = pick.stores[index];
    const answer = await resolve(store).then(
      (snapshotId) => ({ snapshotId }),
      (error: unknown) => ({ error })
    );
    if ('snapshotId' in answer) return { index, store, snapshotId: answer.snapshotId };
    const account = isAccountError(answer.error);
    if (pick.explicit || (first && account)) throw answer.error;
    if (account) return undefined;
    refusals.push(answer.error);
  }
  return undefined;
}

/**
 * {@link runWithFallback} with the requested point resolved again inside each store, because a time names a different
 * snapshot in each store (each holds its own runs) and a snapshot one store holds can be absent from the next. A store
 * is resolved when it is reached: the first before any attempt, the next only once a store failure would move on to it.
 *
 * In a ranked pick a store where the point resolves to nothing (the resolver's own refusal, which carries no HTTP
 * status) is passed over silently; when no store resolves, the first store's refusal is thrown. An explicit `--from`
 * resolves in its store alone and throws its refusal as is. A refusal with an HTTP status (the account itself
 * failed) is thrown at once from the first resolve, and ends the fallback when it comes from a later one.
 *
 * `attempt` gets `movesOn(failure)`, which answers whether that failure would hand the run to another store, so a
 * caller that must decide inside the attempt whether to render (a whole-image restore) decides by the same rule.
 */
export async function runWithFallbackAt<T>(
  pick: StorePick,
  resolve: ResolveInStore,
  attempt: (
    store: string,
    snapshotId: string,
    movesOn: (failure: AttemptFailure) => Promise<boolean>
  ) => Promise<Attempt<T>>,
  onFallback?: (failed: string, next: string, failure: AttemptFailure) => void
): Promise<FallbackResult<T> & { snapshotId: string }> {
  const refusals: unknown[] = [];
  let current = await resolveFrom(pick, resolve, 0, true, refusals);
  if (current === undefined) throw refusals[0];
  for (;;) {
    const here: Candidate = current;
    let next: Promise<Candidate | undefined> | undefined;
    const following = () => {
      next ??= resolveFrom(pick, resolve, here.index + 1, false, refusals);
      return next;
    };
    const movesOn = async (failure: AttemptFailure) =>
      !pick.explicit && isStoreFailure(failure) && (await following()) !== undefined;
    const outcome = await attempt(here.store, here.snapshotId, movesOn);
    if (outcome.ok) {
      return { ok: true, store: here.store, value: outcome.value, snapshotId: here.snapshotId };
    }
    if (!(await movesOn(outcome.failure))) {
      return {
        ok: false,
        store: here.store,
        failure: outcome.failure,
        snapshotId: here.snapshotId,
      };
    }
    const to = (await following()) as Candidate;
    onFallback?.(here.store, to.store, outcome.failure);
    current = to;
  }
}

/**
 * Run a renet verb through `executeRepoFunction` once per store until one serves it. The verb must be called with
 * `failureIsAnswer: true`, because a failure that rendered would exit the process before the next store was tried.
 * The failure that ends the run (a snapshot's own, an explicit `--from`, the last store) is rendered here, exactly as
 * `executeRepoFunction` would have. A job still running past the attach window counts as served. The store that
 * served is announced when it is not home alone, which is what every read did before stores existed. `resolve` names
 * the snapshot inside each store tried ({@link runWithFallbackAt}), and the result carries the one that was read.
 */
export async function executeWithStoreFallback(
  pick: StorePick,
  resolve: ResolveInStore,
  run: (store: string, snapshotId: string) => Promise<ExecuteResult>,
  failedMessage: string
): Promise<{ result: ExecuteResult; store: string; snapshotId: string }> {
  // The result of the latest attempt: when no store serves, it is the one to render.
  let latest: ExecuteResult | undefined;
  let fellBack = false;
  const served = await runWithFallbackAt(
    pick,
    resolve,
    async (store, snapshotId) => {
      const result = await run(store, snapshotId);
      latest = result;
      if (result.success || result.state === 'running') return { ok: true as const, value: result };
      const { exitCode, error, errorCode, stdout, stderr } = result;
      return { ok: false as const, failure: { exitCode, error, errorCode, stdout, stderr } };
    },
    (failed, next) => {
      fellBack = true;
      outputService.warn(t('commands.backup.restore.storeFallback', { failed, next }));
    }
  );
  if (served.ok) {
    if (served.store !== HOME_STORE || pick.explicit || pick.stores.length > 1 || fellBack) {
      outputService.info(t('commands.backup.restore.storeServed', { store: served.store }));
    }
    return { result: served.value, store: served.store, snapshotId: served.snapshotId };
  }
  const result = latest as ExecuteResult;
  renderLocalExecutionFailure(result, result.error ?? failedMessage);
  return { result, store: served.store, snapshotId: served.snapshotId };
}

/** What `backup status` says about one store, summed over the streams the machine's repositories write to it. */
export interface StoreStatus {
  lastRunAt: string | null;
  lastRunStatus: string | null;
  newestSnapshotAt: string | null;
  /**
   * `failed` when any stream's last verify failed. `ok` when the newest snapshot of each stream is older than its last good verify.
   * `not checked` when one is newer, or has none: a fact and no fault, since the full verify takes one repository per run. `-`
   * when nothing was verified yet.
   */
  verify: 'ok' | 'failed' | 'not checked' | '-';
  /** When that verify was, the oldest of the streams. Absent on a ticket an older rdc has written. */
  verifiedAt?: string | null;
  /** `enabled`, or the `disabled -- <reason>` the store carries. */
  cleanup: string;
  /** Absent on a ticket an older rdc has written. Repositories whose OWN backup from this machine is overdue here. The newest snapshot above is of any of them. */
  stopped?: string[];
  /** Repositories of the machine that have no snapshot of their own here. */
  none?: string[];
}

/** One repository the config has on the machine. A fork is one of its own. */
export interface OwnRepository {
  name: string;
  guid: string;
}

/** The destinations of each strategy (store ids) and what each store reports. */
export interface StatusTargets {
  byStrategy: Record<string, string[]>;
  /** Every repository of the machine together. */
  stores: Record<string, StoreStatus>;
  /** Per unit, only the repositories that it covers: one that runs must not stand for another unit that does not. */
  units?: Record<string, Record<string, StoreStatus>>;
  /** Per strategy, each replicate destination's target store mapped to the store it copies from. */
  replicas?: Record<string, Record<string, string>>;
  /** Forks that no schedule covers. A fork is backed up on request only, so this is no finding. */
  optional?: string[];
  /** Forks that the timers on the machine still back up, though the config leaves them out: a schedule from before. */
  olderSchedule?: string[];
  /** Apps that the config schedules and the timers on the machine leave out. The worst case: nothing else shows it. */
  leftOut?: { name: string; strategy: string }[];
  /** Units whose command was not in what the machine answered. */
  unseen?: string[];
  /** Why the timers could not be read at all. */
  timersUnread?: string;
  /** What the columns `stopped` and `noBackup` cannot say; absent when they can be believed. */
  doubt?: 'machine-unknown' | 'unreadable';
}

/**
 * How far a replicate destination's store trails its source: the source's newest snapshot time minus the target's,
 * from the same status data. `-` when there is nothing to compare (no source snapshot, or the target has no status
 * entry because the listing was unreadable or never named it), `not copied` when the target is listed with no snapshot
 * yet, and `0s` when it is level.
 */
export function copyLag(source: StoreStatus | undefined, target: StoreStatus | undefined): string {
  if (!source?.newestSnapshotAt) return '-';
  if (!target) return '-';
  if (!target.newestSnapshotAt) return 'not copied';
  const behind = Date.parse(source.newestSnapshotAt) - Date.parse(target.newestSnapshotAt);
  return Number.isNaN(behind) ? '-' : formatDuration(Math.max(0, behind) / 1000);
}

/** One stream of `GET /backups/status`; a row without `storeId` is `home`. */
interface StatusStream {
  storeId?: string;
  lineageGuid: string;
  repositoryGuid?: string | null;
  machineId?: string | null;
  /** The account's verdict: past the time of the next run, and past the grace. */
  overdue?: boolean;
  /** At rest: the repository is backed up in another lineage since (backup-lines.ts). An older server does not send it. */
  replaced?: boolean;
  lastRunAt: string | null;
  lastRunStatus: string | null;
  newestSnapshotAt: string | null;
  lastVerifyAt?: string | null;
  lastVerifyStatus: string | null;
}

/** `GET /backups/status`: one row per stream, and each store's clean-up state (absent means `enabled`). */
export interface StatusResponse {
  stores?: { storeId: string; cleanup?: string }[];
  streams: StatusStream[];
}

/**
 * Whether the last verify of a stream was after its newest snapshot. Both dates are of the account's clock, not of the machine's, so a verify
 * seconds after the snapshot counts as well. A verdict without a date proves nothing about that one.
 */
const isNewestChecked = ({ newestSnapshotAt, lastVerifyAt }: StatusStream): boolean =>
  Date.parse(lastVerifyAt ?? '') >= Date.parse(newestSnapshotAt ?? '');

/** What the last verifies of these streams say together, with the oldest date of the ones that say it: one good verify does not stand for the others. */
function verdictOf(streams: StatusStream[]): Pick<StoreStatus, 'verify' | 'verifiedAt'> {
  const saying = (word: RegExp) => streams.filter((s) => word.test(s.lastVerifyStatus ?? ''));
  const oldest = (of: StatusStream[]): string | null =>
    of
      .flatMap(({ lastVerifyAt }) => lastVerifyAt ?? [])
      .reduce<string | null>(
        (a, b) => (a !== null && Date.parse(a) <= Date.parse(b) ? a : b),
        null
      );
  const failed = saying(/fail|error|mismatch/i);
  if (failed.length > 0) return { verify: 'failed', verifiedAt: oldest(failed) };
  const good = saying(/ok|verified|proven|pass/i);
  if (good.length === 0) return { verify: '-', verifiedAt: null };
  const isAll = streams.every(
    (s) => s.newestSnapshotAt === null || (good.includes(s) && isNewestChecked(s))
  );
  return { verify: isAll ? 'ok' : 'not checked', verifiedAt: oldest(good) };
}

/** The later of two ISO timestamps, either of which may be absent. */
function later(a: string | null, b: string | null): string | null {
  return (
    [a, b]
      .filter((at): at is string => at !== null)
      .sort((x, y) => x.localeCompare(y))
      .at(-1) ?? null
  );
}

/**
 * One status per store id, from the machine's own streams. Pure.
 *
 * A stream belongs to a repository by its GUID and to the machine by its code, never by the lineage: a fork has the lineage of
 * its app, and so has the image that was kept on another machine, and either would hide that the app's own backup has stopped.
 * `codes` empty means that the config has not recorded the machine's code yet, and then the machine is not told apart.
 */
export function summarizeStatus(
  response: StatusResponse,
  repositories: OwnRepository[],
  codes: string[]
): Record<string, StoreStatus> {
  const cleanup = new Map(
    (response.stores ?? []).map((s) => [s.storeId, s.cleanup ?? CLEANUP_ENABLED])
  );
  const names = new Map(repositories.map(({ guid, name }) => [guid, shortName(name)]));
  const isOwn = ({ repositoryGuid, machineId }: StatusStream) =>
    names.has(repositoryGuid ?? '') && (codes.length === 0 || codes.includes(machineId ?? ''));
  // After a reinstall the machine has a new code. What it stored under the earlier one goes on no more, and says nothing once
  // the repository is backed up under the new one.
  const renewed = new Set(
    response.streams.filter((s) => s.machineId === codes[0]).map((s) => s.repositoryGuid)
  );
  const isOver = ({ repositoryGuid, machineId }: StatusStream) =>
    codes.length > 0 && machineId !== codes[0] && renewed.has(repositoryGuid);
  const empty = (id: string): StoreStatus => ({
    lastRunAt: null,
    lastRunStatus: null,
    newestSnapshotAt: null,
    ...verdictOf([]),
    cleanup: cleanup.get(id) ?? CLEANUP_ENABLED,
    stopped: [],
    none: [],
  });
  // A store that has nothing from this machine is listed too: that is what somebody must see.
  const out: Record<string, StoreStatus> = Object.fromEntries(
    [HOME_STORE, ...cleanup.keys()].map((id) => [id, empty(id)])
  );
  const own = response.streams.filter((s) => isOwn(s) && !isOver(s));
  for (const stream of own) {
    const id = stream.storeId ?? HOME_STORE;
    out[id] = withStream((out[id] as StoreStatus | undefined) ?? empty(id), stream);
  }
  for (const [id, status] of Object.entries(out)) {
    const here = own.filter(({ storeId }) => (storeId ?? HOME_STORE) === id);
    // One at rest is verified no more.
    Object.assign(status, verdictOf(here.filter(({ replaced }) => !replaced)));
    const namesOf = (is: (guid: string) => boolean) =>
      repositories.filter(({ guid }) => is(guid)).map(({ guid }) => names.get(guid) ?? guid);
    status.stopped = namesOf((guid) =>
      here.some((s) => s.repositoryGuid === guid && s.overdue && !s.replaced)
    );
    status.none = namesOf(
      (guid) => !here.some((s) => s.repositoryGuid === guid && s.newestSnapshotAt !== null)
    );
  }
  return out;
}

/**
 * The repositories whose backup counts, and the forks that no schedule covers, by name. `forks` is what the config proves to be one
 * (`knownForks`), the same that a schedule leaves out. Where nobody can tell what a unit covers, every repository counts.
 */
export function splitOptional<R extends { name: string; config: { repositoryGuid: string } }>(
  repositories: R[],
  units: { repoGuids?: string[] }[],
  forks: ReadonlySet<string>
): { counted: R[]; optional: string[] } {
  if (units.some(({ repoGuids }) => repoGuids === undefined)) {
    return { counted: repositories, optional: [] };
  }
  const covered = new Set(units.flatMap(({ repoGuids = [] }) => repoGuids));
  const isOptional = ({ config: { repositoryGuid } }: R) =>
    forks.has(repositoryGuid) && !covered.has(repositoryGuid);
  return {
    counted: repositories.filter((repo) => !isOptional(repo)),
    optional: repositories.filter(isOptional).map(({ name }) => name),
  };
}

/** {@link summarizeStatus} for each unit whose repositories are known. */
export function summarizeUnits(
  response: StatusResponse,
  repositories: OwnRepository[],
  codes: string[],
  units: { unitName: string; repoGuids?: string[] }[]
): Record<string, Record<string, StoreStatus>> {
  return Object.fromEntries(
    units.flatMap(({ unitName, repoGuids }) => {
      if (!repoGuids) return [];
      const covered = repositories.filter(({ guid }) => repoGuids.includes(guid));
      return [[unitName, summarizeStatus(response, covered, codes)]];
    })
  );
}

function withStream(known: StoreStatus, stream: StatusStream): StoreStatus {
  // Nothing is run, verified or expected there any more. What it has stored is still a backup of the repository.
  if (stream.replaced) {
    return { ...known, newestSnapshotAt: later(known.newestSnapshotAt, stream.newestSnapshotAt) };
  }
  const newerRun = later(known.lastRunAt, stream.lastRunAt) === stream.lastRunAt;
  return {
    ...known,
    lastRunAt: later(known.lastRunAt, stream.lastRunAt),
    lastRunStatus: newerRun ? stream.lastRunStatus : known.lastRunStatus,
    newestSnapshotAt: later(known.newestSnapshotAt, stream.newestSnapshotAt),
  };
}

/**
 * The stores' statuses for these repositories of one machine, from the account's status route. An unreadable route (an older account
 * server answers 404, any other failure too) is undefined: status never fails on it, and says that it does not know.
 */
export async function readStoreStatuses(
  repositories: OwnRepository[],
  codes: string[],
  units: { unitName: string; repoGuids?: string[] }[]
): Promise<Required<Pick<StatusTargets, 'stores' | 'units'>> | undefined> {
  try {
    const response = await accountServerFetch<StatusResponse | undefined>(
      '/account/api/v1/backups/status'
    );
    if (!response || !Array.isArray(response.streams)) return undefined;
    return {
      stores: summarizeStatus(response, repositories, codes),
      units: summarizeUnits(response, repositories, codes, units),
    };
  } catch {
    return undefined;
  }
}

/** A listed store says its own run, `-` when it has none; only an unlisted store keeps the unit's columns. */
function storeRun(known: Pick<StoreStatus, 'lastRunAt' | 'lastRunStatus'> | undefined): {
  lastRun?: string;
  result?: string;
} {
  if (!known) return {};
  return {
    lastRun: known.lastRunAt ?? '-',
    result: known.lastRunAt ? (known.lastRunStatus ?? '-') : '-',
  };
}

/**
 * One printed row per destination store of the row's strategy (`home` when it names none), carrying that store's
 * last run and outcome (the unit's own only when the account lists no status for the store), newest snapshot, last verify with its date, and
 * clean-up state.
 */
export function expandStatusRows<R extends { strategy: string; unit: string }>(
  rows: R[],
  targets?: StatusTargets
): (Omit<R, 'strategy' | 'unit'> & {
  strategy: string;
  unit: string;
  store: string;
  newestSnapshot: string;
  verify: string;
  verifiedAt: string;
  cleanup: string;
  copyLag: string;
  stopped: string;
  noBackup: string;
})[] {
  return rows.flatMap((row) => {
    const { strategy, unit, ...rest } = row;
    const stores = targets?.byStrategy[strategy];
    return (stores && stores.length > 0 ? stores : [HOME_STORE]).map((store) => {
      const here = targets?.units?.[unit] ?? targets?.stores;
      const known = here?.[store];
      const from = targets?.replicas?.[strategy]?.[store];
      const run = storeRun(known);
      return {
        strategy,
        unit,
        store,
        ...rest,
        ...run,
        newestSnapshot: known?.newestSnapshotAt ?? '-',
        verify: known?.verify ?? '-',
        verifiedAt: known?.verifiedAt ?? '-',
        cleanup: known?.cleanup ?? CLEANUP_ENABLED,
        copyLag: from === undefined ? '-' : copyLag(here?.[from], known),
        stopped: known?.stopped?.join(', ') || '-',
        noBackup: known?.none?.join(', ') || '-',
      };
    });
  });
}
