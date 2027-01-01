/**
 * `rdc backup download --store`: rebuild a repository's encrypted image on a local path straight
 * from the chunk store, with no machine (agent/plans/PLAN-backup-download-from-store.md, C1).
 *
 * The account mints a restore session for a lineage (API token with the `backup:restore` scope);
 * the session JSON goes to a local `renet backup fetch-image` on stdin, never on argv. renet hashes
 * every chunk; this module adds the LUKS header check on the finished file.
 */

import { t } from '../../i18n/index.js';
import { ValidationError } from '../../utils/errors.js';
import type { SnapshotFinder } from '../backup/backup-lines.js';
import {
  type AttemptFailure,
  HOME_STORE,
  runWithFallbackAt,
  type StorePick,
} from '../backup/backup-store-pick.js';
import { outputService } from '../core/output.js';
import {
  assertImageOrAbsent,
  LUKS_MAGIC,
  snapshotOfImage,
  UpdateBase,
} from './store-image-files.js';

export { LUKS_MAGIC };

/** The account's restore-session response. */
export interface RestoreSession {
  token: string;
  expiresAt?: string;
  subscriptionId?: string;
  dataPlaneUrl?: string;
  grantKind?: string;
  lineageGuid: string;
}

/** What renet prints on its single JSON line (the fields this module reads). */
interface FetchImageRecord {
  status: string;
  reason?: string;
  snapshotId?: string;
  partial?: string;
  bytesFetched?: number;
  /** The engine's Merkle-root check: "verified" or "absent". */
  cellsRoot?: string;
  cellsRootValue?: string;
  chunksFetched?: number;
  chunksReused?: number;
  imageBytes?: number;
}

export interface RenetRun {
  code: number;
  stdout: string;
  stderr: string;
}

export interface StoreFetchDeps {
  resolveLineage(ref: string): Promise<string>;
  /** Whose snapshot is fetched, settled once; the answer finds it in each store tried (backup-lines.ts). */
  snapshotsOf(ref: string, at: string, store?: string): Promise<SnapshotFinder>;
  /** `store` is absent for `home`. */
  mintSession(lineage: string, store?: string): Promise<RestoreSession>;
  /** The stores to try, ranked by the account; absent means `home` alone. */
  pickStores?(lineage: string): Promise<StorePick>;
  /** `<account>/account/api/v1/backups`, the route group renet's read grant hangs off. */
  apiBase(): string;
  renetPath(): Promise<string>;
  /** Spawns renet with `stdin` piped in; the secret is only ever in `stdin`, never in `args`. */
  runRenet(renet: string, args: string[], stdin: string, signal?: AbortSignal): Promise<RenetRun>;
  /** The first `length` bytes of the file. */
  readHead(file: string, length: number): Promise<Buffer>;
  now(): Date;
}

export interface StoreFetchRequest {
  ref: string;
  /**
   * The image file of a snapshot, its resume file beside it. A function, because the snapshot is known only once a store
   * has resolved it, and two stores may answer a time with two snapshots.
   */
  dest: (snapshotId: string) => string;
  /** `--update <file>`: turn this older image into the snapshot fetched, instead of starting from nothing. */
  update?: string;
  at?: string;
  /** `--from <storeId>`: read this store alone, no fallback. */
  store?: string;
  signal?: AbortSignal;
}

export interface StoreFetchResult {
  snapshotId: string;
  dest: string;
  record: FetchImageRecord;
  /** The image `--update` turned into this one, with the snapshot its name gives. */
  updatedFrom?: { image: string; snapshot?: string };
  /** The backup store that served the image. */
  store: string;
}

/** The JSON `rdc backup download --store` prints: the fetch result plus the engine's own root check. */
export function storeFetchJson(result: StoreFetchResult): Record<string, unknown> {
  const { record } = result;
  return {
    status: record.status,
    image: result.dest,
    snapshotId: result.snapshotId,
    bytesFetched: record.bytesFetched ?? 0,
    ...(result.updatedFrom ? { updatedFrom: result.updatedFrom } : {}),
    ...(record.cellsRoot ? { cellsRoot: record.cellsRoot } : {}),
    ...(record.cellsRootValue ? { cellsRootValue: record.cellsRootValue } : {}),
  };
}

/**
 * The text-mode root-check line, or undefined when none is due. "absent" means the snapshot's manifest predates the
 * root (renet's CellsRootAbsent), so nothing was compared, and printing that enum as "Snapshot root check: absent" reads
 * as a failed check. Every other outcome is printed, so one renet adds later is not silently dropped. The JSON output
 * keeps the raw outcome.
 */
export function storeCellsRootLine(record: { cellsRoot?: string }): string | undefined {
  return record.cellsRoot && record.cellsRoot !== 'absent'
    ? t('commands.backup.download.storeCellsRoot', { outcome: record.cellsRoot })
    : undefined;
}

interface StatusError {
  status?: number;
  code?: string;
}

/** Maps the restore-session refusals to a message that names the cure. */
function describeSessionRefusal(error: unknown): Error {
  const e = error as StatusError | null;
  const status = e?.status;
  const code = e?.code;
  if (status === 404) return new ValidationError(t('errors.backupImage.storeLineageNotFound'));
  if (status === 429) return new ValidationError(t('errors.backupImage.storeRateLimited'));
  if (status === 403) {
    if (code === 'BACKUP_RETENTION_EXPIRED') {
      return new ValidationError(t('errors.backupImage.storeRetentionExpired'));
    }
    if (code === 'TEAM_SCOPE_REQUIRED') {
      return new ValidationError(t('errors.backupImage.storeTeamScope'));
    }
    if (code === 'INSUFFICIENT_ORG_ROLE') {
      return new ValidationError(t('errors.backupImage.storeRole'));
    }
    return new ValidationError(t('errors.backupImage.storeNoScope'));
  }
  return error instanceof Error ? error : new Error(String(error));
}

/** The one JSON line renet prints, or null when stdout carries none. */
function parseFetchRecord(stdout: string): FetchImageRecord | null {
  const lines = stdout.split(/\r?\n/).filter((l) => l.trim() !== '');
  for (let i = lines.length - 1; i >= 0; i -= 1) {
    try {
      const parsed = JSON.parse(lines[i]) as FetchImageRecord;
      if (parsed && typeof parsed.status === 'string') return parsed;
    } catch {
      // not the record line
    }
  }
  return null;
}

/**
 * The lineage and snapshot reads take backup:read, so a token with only backup:restore is
 * refused at the first of them, and the refusal names both scopes.
 */
async function refusingScope<T>(read: () => Promise<T>): Promise<T> {
  try {
    return await read();
  } catch (error) {
    if ((error as StatusError | null)?.status === 403) throw describeSessionRefusal(error);
    throw error;
  }
}

/** Marks an error `fetchFromStore` rewrote from a refused session mint, and holds the original. */
const REFUSED_FROM = Symbol('sessionRefusalOf');

function isSessionRefusal(error: unknown): error is Error & { [REFUSED_FROM]: unknown } {
  return error instanceof Error && REFUSED_FROM in error;
}

/** The `cause` an error carries, read as a status error. */
function causeOf(error: unknown): StatusError | null | undefined {
  return (error as { cause?: unknown } | null | undefined)?.cause as StatusError | null | undefined;
}

/** The HTTP status an error carries: its own, else a numeric one on its `cause`. */
function statusOf(error: unknown): number | undefined {
  const own = (error as StatusError | null | undefined)?.status;
  if (own !== undefined) return own;
  const inherited = causeOf(error)?.status;
  return typeof inherited === 'number' ? inherited : undefined;
}

/** The account error code an error carries: its own, else a string one on its `cause`, read like {@link statusOf}. */
function codeOf(error: unknown): string | undefined {
  const own = (error as StatusError | null | undefined)?.code;
  if (own !== undefined) return own;
  const inherited = causeOf(error)?.code;
  return typeof inherited === 'string' ? inherited : undefined;
}

/**
 * What a thrown mint or fetch error says to the store-fault classifier: its HTTP status counts as text, and a 403 that
 * names no account-level code (retention, team scope, role) is that store's refused grant, so the run falls back.
 * A session refusal was rewritten into a message for the operator, so the original error rides marked under
 * `REFUSED_FROM` and is the one read. The status and the code are each the error's own, else the one its `cause`
 * carries ({@link statusOf}, {@link codeOf}): a 403 only the cause carries is read as a 403, and a code only the cause
 * carries keeps an account-level 403 from reading as the store's.
 */
function failureOf(error: unknown): AttemptFailure {
  const original = isSessionRefusal(error) ? error[REFUSED_FROM] : error;
  const code = codeOf(original);
  const status = statusOf(original);
  const message = original instanceof Error ? original.message : String(original);
  if (status === 403 && code === undefined) return { error: `grant refused (HTTP 403) ${message}` };
  return { error: status === undefined ? message : `HTTP ${status} ${message}`, errorCode: code };
}

/** One store's attempt: mint its session, run renet's fetch, return the record. Throws what went wrong. */
async function fetchFromStore(
  req: StoreFetchRequest,
  deps: StoreFetchDeps,
  lineage: string,
  snapshotId: string,
  store: string,
  base: UpdateBase | undefined
): Promise<{ record: FetchImageRecord; run: RenetRun }> {
  const dest = req.dest(snapshotId);
  assertImageOrAbsent(dest);
  let session: RestoreSession;
  try {
    session = await (store === HOME_STORE
      ? deps.mintSession(lineage)
      : deps.mintSession(lineage, store));
  } catch (error) {
    throw Object.assign(describeSessionRefusal(error), { [REFUSED_FROM]: error });
  }

  const stdin = JSON.stringify({ ...session, apiBase: deps.apiBase(), lineageGuid: lineage });
  const renet = await deps.renetPath();
  // Moved only now: a refused session above must leave the older image where it is.
  base?.adopt(dest);
  const run = await deps.runRenet(
    renet,
    ['backup', 'fetch-image', '--dest', dest, '--snapshot', snapshotId],
    stdin,
    req.signal
  );
  const record = parseFetchRecord(run.stdout);
  if (run.code !== 0 || record?.status !== 'fetched') {
    const reason = record?.reason ?? (run.stderr.trim() || `exit ${run.code}`);
    const partial = record?.partial
      ? ` ${t('errors.backupImage.storeResumeAt', { partial: record.partial })}`
      : '';
    throw new Error(`${t('errors.backupImage.storeFetchFailed', { reason })}${partial}`);
  }
  return { record, run };
}

/** After a failed run: the image given to `--update` gets its name back when nothing in it was changed. */
function giveBack(base: UpdateBase | undefined): void {
  if (base?.restoreUntouched()) {
    outputService.info(t('commands.backup.download.updateUntouched', { image: base.original }));
  }
}

/** The `updatedFrom` of a run that used up an older image; its snapshot is left out when the name does not give one. */
function updatedFromOf(base: UpdateBase | undefined): Pick<StoreFetchResult, 'updatedFrom'> {
  if (!base?.used) return {};
  const snapshot = snapshotOfImage(base.original);
  return { updatedFrom: { image: base.original, ...(snapshot ? { snapshot } : {}) } };
}

export async function runStoreFetch(
  req: StoreFetchRequest,
  deps: StoreFetchDeps
): Promise<StoreFetchResult> {
  const own = await refusingScope(() => deps.resolveLineage(req.ref));
  // No --at means the newest snapshot: a time of now resolves to it, inside each store tried.
  const at = req.at ?? deps.now().toISOString();

  const resolve = await refusingScope(() => deps.snapshotsOf(req.ref, at, req.store));
  const { lineage = own } = resolve;
  const pick: StorePick =
    req.store === undefined
      ? (resolve.pick ??
        (await deps.pickStores?.(lineage)) ?? { stores: [HOME_STORE], explicit: false })
      : { stores: [req.store], explicit: true };
  const base = req.update === undefined ? undefined : new UpdateBase(req.update);
  // The error a failed attempt raised, rethrown as is when no store served.
  let raised: Error | undefined;
  const served = await refusingScope(() =>
    runWithFallbackAt(
      pick,
      resolve,
      async (store, snapshotId) => {
        try {
          const record = await fetchFromStore(req, deps, lineage, snapshotId, store, base);
          return { ok: true as const, value: record };
        } catch (error) {
          raised = error instanceof Error ? error : new Error(String(error));
          return { ok: false as const, failure: failureOf(error) };
        }
      },
      (failed, next) => {
        outputService.warn(t('commands.backup.restore.storeFallback', { failed, next }));
      }
    )
  );
  if (!served.ok) {
    giveBack(base);
    throw raised ?? new Error(t('errors.backupImage.storeFetchFailed', { reason: 'unknown' }));
  }
  const { record } = served.value;
  const dest = req.dest(served.snapshotId);
  const head = await deps.readHead(dest, LUKS_MAGIC.length);
  if (head.length < LUKS_MAGIC.length || !head.subarray(0, LUKS_MAGIC.length).equals(LUKS_MAGIC)) {
    throw new Error(t('errors.backupImage.storeNoLuksHeader', { image: dest }));
  }
  return {
    snapshotId: served.snapshotId,
    dest,
    record,
    store: served.store,
    ...updatedFromOf(base),
  };
}
