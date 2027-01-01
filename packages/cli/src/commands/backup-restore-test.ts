/**
 * `rdc backup verify <repo> --restore-test`: the proof that a stored snapshot restores to the
 * bytes the machine holds. It restores the source's ANCHOR snapshot under a throwaway name with
 * `--no-seed`, so every byte comes from the store and none from a local image, compares the copy
 * with the anchor file, records the verdict on the snapshot, and deletes the copy.
 *
 * Three rules shape it. The copy is a fresh repository (fresh GUID, never the source's), and the
 * only delete this verb issues names that copy. The credential is the repository's own and reaches
 * renet through the vault and stdin, never argv or the step plan. And a verdict is only posted when
 * the comparison was about the snapshot restored: an anchor that moved mid-run says nothing about it, so
 * renet then holds the copy to the restored snapshot's own inventory, which the restore root-checked.
 */

import { randomBytes, randomUUID } from 'node:crypto';
import { t } from '../i18n/index.js';
import { accountServerFetch } from '../services/account/account-client.js';
import { assertHostedBackupAccount } from '../services/account/free-license.js';
import { DEFAULT_DATASTORE } from '../services/account/license-machine.js';
import { settleDeletedRepoLicense } from '../services/account/license-retire.js';
import { otherLineageOf, storesHolding } from '../services/backup/backup-lines.js';
import { HOME_STORE, storeParam } from '../services/backup/backup-store-pick.js';
import { configService } from '../services/config/config-resources.js';
import { targetFloor } from '../services/config/network-id-discovery.js';
import { sayRestoreTest } from '../services/core/found-problems.js';
import { outputService } from '../services/core/output.js';
import { setExitCode } from '../services/core/request-context.js';
import { getExecutor } from '../services/executor/executor-factory.js';
import { RESTORE_TEST_PREFIX } from '../services/executor/repo-license-context.js';
import { machineConnections } from '../services/machine/machine-connection.js';
import { deleteCommand, exactRef } from '../services/repo/exact-ref.js';
import { newRepoKey } from '../services/repo/repo-key.js';
import { deployRepoKeyIfNeeded } from '../services/repo/repo-key-deployment.js';
import { assertResourceName, compositeKey } from '../utils/config-schema.js';
import { getOutputFormat, ValidationError } from '../utils/errors.js';
import { resolveRepoRef } from '../utils/repo-target.js';
import { shellQuote } from '../utils/shell-quote.js';
import { assertNamesTheApp } from './backup-named.js';
import { readSourceAnchor } from './backup-restore-chunk.js';
import type { BackupManifestsResponse } from './backup-storage.js';
import { lineageOf } from './backup-storage-browse.js';
import {
  type CompareRecord,
  parseCompareRecord,
  parseRestoreStats,
  type RestoreStats,
} from './backup-storage-parser.js';
import { postVerification, type VerificationAnswer } from './backup-verification.js';
import { dropRegistrationAfterFailure } from './registration-cleanup.js';

/** The copy needs the image plus headroom for the staging file's metadata and the filesystem. */
const SPACE_FACTOR = 1.2;

/** The one document the verb prints. */
interface RestoreTestResult {
  repo: string;
  snapshotId: string;
  copy: string;
  copyGuid: string;
  status: 'proven' | 'failed';
  reason?: string;
  passphraseCheck?: string;
  compare?: CompareRecord;
  /** Set by `--restore-to`: the machine the copy was restored on, and that the proof is the manifest root, not a file compare. */
  restoredOn?: string;
  /** What the server holds for the snapshot after the verdict was posted; absent when nothing was posted. */
  verificationState?: string;
  cleanup: 'deleted' | 'failed';
}

interface SourceRepo {
  repositoryGuid: string;
  grandGuid?: string;
  credential?: string;
}

/** Free bytes on the machine's datastore, or undefined when the probe cannot answer. */
async function datastoreFreeBytes(machineName: string): Promise<number | undefined> {
  const lease = await machineConnections.acquire(machineName);
  try {
    const datastore = lease.machine.datastore ?? DEFAULT_DATASTORE;
    const out = await lease.sftp.exec(`df -B1 --output=avail ${shellQuote(datastore)} | tail -n 1`);
    const free = out.trim();
    return /^\d+$/.test(free) ? Number(free) : undefined;
  } finally {
    lease.release();
  }
}

/** The snapshot's image size, from the account's index; undefined when the index does not hold it. */
async function indexedImageBytes(lineage: string, snapshotId: string): Promise<number | undefined> {
  assertHostedBackupAccount();
  try {
    const row = await accountServerFetch<BackupManifestsResponse['manifests'][number]>(
      `/account/api/v1/backups/snapshots/resolve?lineage=${encodeURIComponent(lineage)}&anchorSnapshotId=${encodeURIComponent(snapshotId)}&includeDeleted=1`
    );
    return row.totalBytes;
  } catch (error) {
    // No such row is an unknown size, which the free-space check refuses; any other failure is its own.
    if ((error as { status?: unknown } | null)?.status !== 404) throw error;
    return undefined;
  }
}

function copyName(): string {
  return `${RESTORE_TEST_PREFIX}${randomBytes(4).toString('hex')}`;
}

/** Delete the copy, and only the copy. A failure is said by name, since a stranded copy is a whole image on the datastore. */
async function deleteCopy(
  name: string,
  machineName: string,
  source: { key: string; guid: string },
  copyGuid: string
): Promise<'deleted' | 'failed'> {
  if (copyGuid === source.guid || name === source.key || !name.startsWith(RESTORE_TEST_PREFIX)) {
    // Unreachable by construction; refusing here is what keeps a future edit from turning this into a delete of the source.
    throw new Error(`restore-test refuses to delete "${name}": it is not the throwaway copy`);
  }
  let ok = false;
  try {
    const result = await getExecutor().execute({
      functionName: 'repository_delete',
      machineName,
      // A throwaway copy is an original to renet, and gets no week.
      params: { repository: name, now: true },
    });
    ok = result.success;
  } catch {
    ok = false;
  }
  if (ok) {
    await dropRegistrationAfterFailure(name, copyGuid);
    // The copy ran under its own GUID, so its licence would otherwise stay tracked and hard-expire on the account.
    await settleDeletedRepoLicense(name, copyGuid);
    return 'deleted';
  }
  outputService.warn(
    t('commands.backup.verify.restoreTestCleanupFailed', {
      copy: name,
      machine: machineName,
      command: deleteCommand(await exactRef(name)),
    })
  );
  setExitCode(1);
  return 'failed';
}

const REASON_ROOT_NOT_VERIFIED =
  'the restore did not verify the snapshot manifest root, so the copy is not proven';
const REASON_RESTORE_FAILED = 'the restore of the copy failed';
const REASON_COMPARE_UNREADABLE = 'unreadable compare record';

interface Verdict {
  status: 'proven' | 'failed';
  reason?: string;
  passphraseCheck?: string;
  compare?: CompareRecord;
  /** Post `failed` to the server: only for a copy that provably differs. */
  postFailed: boolean;
}

/**
 * The verdict of a `--restore-to` copy. The anchor file lives on the source machine, so the copy is held to the snapshot's manifest instead: every chunk is hash-checked on download and the resolved inventory must equal the manifest's recorded root.
 */
function manifestVerdict(record: RestoreStats | undefined): Verdict {
  const passphraseCheck = record?.passphraseCheck;
  if (record?.cellsRoot !== 'verified') {
    return {
      status: 'failed',
      reason: REASON_ROOT_NOT_VERIFIED,
      passphraseCheck,
      postFailed: false,
    };
  }
  if (passphraseCheck !== 'opened') {
    return {
      status: 'failed',
      reason:
        'the copy matches the manifest but the passphrase did not open it, so it is not proven',
      passphraseCheck,
      postFailed: false,
    };
  }
  return { status: 'proven', passphraseCheck, postFailed: false };
}

/** Restore the snapshot into the copy and hold it to the anchor. Never throws on a verdict, only on infrastructure. */
async function restoreAndCompare(args: {
  copy: string;
  machine: string;
  lineage: string;
  /** The store that has the snapshot; undefined is the home store. */
  store?: string;
  snapshotId: string;
  /** The source's GUID for the anchor compare; undefined for `--restore-to`, where the anchor is not on this machine. */
  sourceGuid: string | undefined;
}): Promise<Verdict> {
  const { copy, machine, lineage, store, snapshotId, sourceGuid } = args;
  await deployRepoKeyIfNeeded(copy, machine);
  const restore = await getExecutor().execute({
    functionName: 'backup_restore',
    machineName: machine,
    params: {
      ...{ repository: copy, lineage, at: snapshotId, dry_run: false, no_seed: true },
      ...storeParam(store ?? HOME_STORE),
    },
    captureOutput: true,
    probe: true,
  });
  const record: RestoreStats | undefined = parseRestoreStats(restore.stdout);
  if (!restore.success) {
    return {
      status: 'failed',
      reason: record?.reason ?? restore.error ?? REASON_RESTORE_FAILED,
      passphraseCheck: record?.passphraseCheck,
      postFailed: false,
    };
  }
  if (sourceGuid === undefined) return manifestVerdict(record);
  const compare = await getExecutor().execute({
    functionName: 'backup_compare',
    machineName: machine,
    params: { repository: copy, against_anchor: sourceGuid },
    captureOutput: true,
    probe: true,
  });
  const verdict = parseCompareRecord(compare.stdout);
  if (!verdict) {
    return {
      status: 'failed',
      reason: compare.error ?? REASON_COMPARE_UNREADABLE,
      passphraseCheck: record?.passphraseCheck,
      postFailed: false,
    };
  }
  return compareVerdict(verdict, record, snapshotId);
}

/** The verdict of a copy renet compared, held to the anchor or to the restored snapshot's inventory. */
function compareVerdict(
  verdict: CompareRecord,
  record: RestoreStats | undefined,
  snapshotId: string
): Verdict {
  const passphraseCheck = record?.passphraseCheck;
  const heldToSnapshot = verdict.heldTo === 'snapshot';
  const failed = (reason: string | undefined, postFailed = false): Verdict => ({
    status: 'failed',
    reason,
    passphraseCheck,
    compare: verdict,
    postFailed,
  });
  const unproven = comparedUnproven(verdict, record, snapshotId);
  if (unproven) return failed(unproven);
  if (verdict.status !== 'identical') return failed(verdict.reason, verdict.status === 'different');
  if (passphraseCheck !== 'opened') {
    return failed(
      `the copy matches the ${heldToSnapshot ? 'snapshot' : 'anchor'} but the passphrase did not open it, so it is not proven`
    );
  }
  return { status: 'proven', passphraseCheck, compare: verdict, postFailed: false };
}

/** Why the compared copy cannot be tied to the restored snapshot, or undefined when it can. */
function comparedUnproven(
  verdict: CompareRecord,
  record: RestoreStats | undefined,
  snapshotId: string
): string | undefined {
  // A backup loop faster than the restore moves the anchor past the snapshot; renet then holds the copy to the restored snapshot's own inventory (heldTo snapshot), which proves it only when the restore verified that inventory against the manifest's root.
  if (verdict.heldTo === 'snapshot') {
    if (verdict.snapshotId !== snapshotId) {
      return `the copy was compared against ${verdict.snapshotId ?? '-'}, not the restored snapshot ${snapshotId}, so it cannot be proven`;
    }
    return record?.cellsRoot === 'verified' ? undefined : REASON_ROOT_NOT_VERIFIED;
  }
  if (verdict.anchorSnapshotId === snapshotId) return undefined;
  return `the anchor moved from ${snapshotId} to ${verdict.anchorSnapshotId ?? '-'} during the test and the copy holds no readable record of ${snapshotId}, so the copy cannot be compared`;
}

const STATE_UNRECORDED = 'unrecorded';

interface RestoreTestPlan {
  repoKey: string;
  /** Where the copy is restored: the source's machine, or the `--restore-to` machine. */
  machineName: string;
  /** Set only for `--restore-to`. */
  restoreTo?: string;
  lineage: string;
  /** The store that has the snapshot; undefined is the home store. */
  store?: string;
  snapshotId: string;
  source: SourceRepo & { credential: string };
}

/** `--restore-to` names a machine of this config other than the source's own. */
async function assertRestoreToMachine(restoreTo: string, sourceMachine: string): Promise<void> {
  const machines = (await configService.getLocalConfig()).machines;
  if (!restoreTo || !Object.hasOwn(machines, restoreTo)) {
    throw new ValidationError(t('commands.backup.verify.restoreToUnknown', { machine: restoreTo }));
  }
  if (restoreTo === sourceMachine) {
    throw new ValidationError(
      t('commands.backup.verify.restoreToSameMachine', { machine: restoreTo })
    );
  }
}

/** The size of a snapshot, and the lineage it is in: a restored app has backups in two. */
async function indexedWhere(
  source: SourceRepo,
  snapshotId: string
): Promise<{ lineage: string; imageBytes: number | undefined; store?: string }> {
  const lineage = lineageOf(source);
  const named = { lineage, guid: source.repositoryGuid };
  const imageBytes = await indexedImageBytes(lineage, snapshotId);
  if (imageBytes !== undefined) {
    const [store] = await storesHolding(named, lineage, snapshotId);
    return { lineage, imageBytes, store };
  }
  const other = await otherLineageOf(named, snapshotId);
  if (other === undefined) return { lineage, imageBytes };
  const [store] = await storesHolding(named, other, snapshotId);
  return { lineage: other, imageBytes: await indexedImageBytes(other, snapshotId), store };
}

/** Every refusal that can be made before a copy is registered: credential, anchor and room. */
async function planRestoreTest(repoRef: string, restoreTo?: string): Promise<RestoreTestPlan> {
  await assertNamesTheApp(repoRef, { reads: true });
  const { repoKey, machineName: sourceMachine } = await resolveRepoRef(repoRef);
  if (restoreTo !== undefined) await assertRestoreToMachine(restoreTo, sourceMachine);
  const machineName = restoreTo ?? sourceMachine;
  const source = (await configService.getRepository(repoKey)) as SourceRepo | undefined;
  if (!source) throw new ValidationError(`Repository "${repoKey}" not found in this config.`);
  if (!source.credential) {
    throw new ValidationError(
      t('commands.backup.verify.restoreTestNeedsCredential', { name: repoKey })
    );
  }
  const snapshotId = await readSourceAnchor({ repoName: repoKey, machine: sourceMachine });
  if (!snapshotId) {
    throw new ValidationError(t('commands.backup.verify.restoreTestNoAnchor', { name: repoKey }));
  }
  const { lineage, imageBytes, store } = await indexedWhere(source, snapshotId);
  const free = await datastoreFreeBytes(machineName);
  if (imageBytes === undefined) {
    throw new ValidationError(
      t('commands.backup.verify.restoreTestSizeUnknown', { snapshot: snapshotId })
    );
  }
  if (free === undefined) {
    throw new ValidationError(
      t('commands.backup.verify.restoreTestFreeUnknown', { machine: machineName })
    );
  }
  if (free < imageBytes * SPACE_FACTOR) {
    throw new ValidationError(
      t('commands.backup.verify.restoreTestNoSpace', {
        snapshot: snapshotId,
        need: Math.ceil(imageBytes * SPACE_FACTOR),
        free,
      })
    );
  }
  return {
    repoKey,
    machineName,
    restoreTo,
    lineage,
    store,
    snapshotId,
    source: { ...source, credential: source.credential },
  };
}

/** Register the throwaway copy under a fresh GUID, never the source's. */
async function registerCopy(plan: RestoreTestPlan): Promise<{ name: string; guid: string }> {
  const name = copyName();
  assertResourceName(name);
  const guid = randomUUID();
  if (guid === plan.source.repositoryGuid)
    throw new Error('restore-test: the copy collides with the source');
  await configService.addRepository(compositeKey(name, 'latest'), {
    repositoryGuid: guid,
    ...newRepoKey(),
    grandGuid: plan.lineage,
    // A throwaway copy for certain, so it starts with a fork's network and sends no mail.
    parentGuid: plan.source.repositoryGuid,
    tag: 'latest',
    credential: plan.source.credential,
    networkId: await configService.allocateNetworkId({
      floor: await targetFloor({ machine: plan.machineName }),
    }),
    placement: { machine: plan.machineName },
  });
  return { name, guid };
}

/** The server's answer is the verdict: a `proven` post can come back `failed` while a failure on the snapshot still stands. */
function buildResult(
  plan: RestoreTestPlan,
  copy: { name: string; guid: string },
  verdict: Verdict,
  held: string | undefined,
  cleanup: 'deleted' | 'failed'
): RestoreTestResult {
  const proven = verdict.status === 'proven' && held === 'proven';
  return {
    repo: plan.repoKey,
    snapshotId: plan.snapshotId,
    copy: copy.name,
    copyGuid: copy.guid,
    status: proven ? 'proven' : 'failed',
    ...(proven
      ? {}
      : {
          reason: verdict.reason ?? `the server holds this snapshot as ${held ?? STATE_UNRECORDED}`,
        }),
    ...(verdict.passphraseCheck && { passphraseCheck: verdict.passphraseCheck }),
    ...(verdict.compare && { compare: verdict.compare }),
    ...(plan.restoreTo && { restoredOn: plan.restoreTo }),
    ...(held && { verificationState: held }),
    cleanup,
  };
}

/** Run the restore test for one repository and print its verdict. Exit 1 unless proven. */
export async function runRestoreTest(
  repoRef: string,
  options: { restoreTo?: string } = {}
): Promise<void> {
  const plan = await planRestoreTest(repoRef, options.restoreTo);
  outputService.info(
    t('commands.backup.verify.restoreTestStarts', {
      name: plan.repoKey,
      machine: plan.machineName,
    })
  );
  const copy = await registerCopy(plan);

  let verdict: Verdict;
  let answer: VerificationAnswer | undefined;
  let cleanup: 'deleted' | 'failed';
  try {
    verdict = await restoreAndCompare({
      copy: copy.name,
      machine: plan.machineName,
      lineage: plan.lineage,
      store: plan.store,
      snapshotId: plan.snapshotId,
      sourceGuid: plan.restoreTo === undefined ? plan.source.repositoryGuid : undefined,
    });
    if (verdict.status === 'proven' || verdict.postFailed) {
      answer = await postVerification(plan.snapshotId, 'restore-test', verdict.status);
    }
  } finally {
    cleanup = await deleteCopy(
      copy.name,
      plan.machineName,
      { key: plan.repoKey, guid: plan.source.repositoryGuid },
      copy.guid
    );
  }

  const result = buildResult(plan, copy, verdict, answer?.verificationState, cleanup);
  const format = getOutputFormat();
  sayRestoreTest(result);
  outputService.print(result, format === 'table' ? 'json' : format);
}
