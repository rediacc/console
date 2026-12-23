/**
 * The machine side of repo licensing: the on-machine license store layout,
 * the licensed machine's identity, renet's license scans and the size probe. Everything here
 * talks to one machine over an established SFTP connection; the account-server
 * calls that consume it live in `license.ts` and `license-batch.ts`.
 */

import { DEFAULTS } from '@rediacc/shared/config';
import { WK_DATASTORE_PATH } from '@rediacc/shared/config/well-known.generated';
import { isValidPublicKeyId, type SignedRepoLicense } from '@rediacc/shared/subscription';
import type { SFTPClient } from '../../remote/sftp/index.js';
import type { MachineConfig } from '../../types/index.js';
import { shellQuote } from '../../utils/shell-quote.js';
import { outputService } from '../core/output.js';
import { getExecutor } from '../executor/executor-factory.js';
import type { RemoteRepoLicenseScanEntry, RuntimeRepoLicenseStatus } from './license-types.js';

export const DEFAULT_DATASTORE = WK_DATASTORE_PATH;

/**
 * What renet accepts as a datastore identity path segment, copied from
 * `datastoreIDPattern` in renet's pkg/license/store.go. Anything else is
 * treated as "no identity" (unscoped) on both sides, so a corrupt descriptor
 * degrades to the legacy layout instead of making the store unwritable.
 */
const DATASTORE_ID_PATTERN = /^[0-9a-fA-F-]{8,64}$/;

/**
 * Whether a datastore identity is usable as a license-store scope, mirroring
 * renet's `IsDatastoreScoped` (pkg/license/store.go).
 *
 * Exported because the ISSUANCE side has to answer the same question BEFORE it
 * spends anything: a caller that resolves an identity it believes will scope
 * the write, only for `repoLicenseDirFor` to reject it as malformed and fall
 * back to the unscoped path, has burned a slot on a blob renet will never read.
 * One predicate, asked in both places.
 */
export function isDatastoreScopedId(datastoreId: string | undefined): datastoreId is string {
  return !!datastoreId && DATASTORE_ID_PATTERN.test(datastoreId);
}

/**
 * The machine's license identity, as renet computes it AS ROOT.
 *
 * Root is not a preference. renet hashes the DMI product UUID into the id and
 * that file is root-only, so the same machine has a second, equally
 * well-formed id for any other user (VM .11: c99b905a as root, a66b5f90 as
 * the SSH user). A license bound to the second id fails `machine_mismatch`
 * once its grace runs out and claims a phantom activation slot meanwhile. So
 * there is no non-root fallback: `sudo -n` never prompts, and a machine where
 * it is refused fails here with renet's or sudo's own message.
 */
export async function readRemoteMachineId(
  sftp: SFTPClient,
  remoteRenetPath?: string
): Promise<string> {
  const renetPath = remoteRenetPath ?? DEFAULTS.CONTEXT.RENET_BINARY;
  const command = `sudo -n ${shellQuote(renetPath)} machine-id`;
  let output: string;
  try {
    output = await sftp.exec(command);
  } catch (error) {
    const cause = (error instanceof Error ? error.message : String(error)).trim();
    throw new Error(
      `Failed to read the machine ID with \`${command}\` (it needs root without a password ` +
        `prompt, and renet installed): ${cause}`,
      { cause: error }
    );
  }
  const machineId = output.trim();
  if (!/^[a-f0-9]{64}$/i.test(machineId)) {
    throw new Error(
      `\`${command}\` did not print a machine ID (expected 64 hex characters, got ` +
        `${JSON.stringify(machineId.slice(0, 120))}).`
    );
  }
  return machineId;
}

/**
 * Printed by the size probe when it could not measure the image. Deliberately
 * not a number: `else echo 0` made a missing image and a real zero the same
 * bytes, so the caller reported the 1 GB floor as though it had measured it.
 */
const REPO_SIZE_PROBE_UNKNOWN = 'rediacc-size-unknown';

/** Floor for a size request. renet compares `requested > limit`, so it never over-claims. */
const MIN_REQUESTED_SIZE_GB = 1;

/**
 * Measure a repo's image, or answer `null` when it could not be measured.
 *
 * `null` rather than a number, because the two are genuinely different facts
 * and the old signature could not express the second one. The caller decides
 * what an unmeasurable image is worth; this only reports what it saw.
 */
async function readRepoSizeGb(
  sftp: SFTPClient,
  datastore: string,
  repositoryGuid: string
): Promise<number | null> {
  const repoPath = `${datastore}/repositories/${repositoryGuid}`;
  const bytesOutput = await sftp.exec(
    `sudo sh -lc 'if [ -e "${repoPath}" ]; then stat -c %s "${repoPath}" 2>/dev/null || echo ${REPO_SIZE_PROBE_UNKNOWN}; else echo ${REPO_SIZE_PROBE_UNKNOWN}; fi'`
  );
  const probe = bytesOutput.trim();
  if (!/^\d+$/.test(probe)) return null;
  return Math.max(
    MIN_REQUESTED_SIZE_GB,
    Math.ceil(Number.parseInt(probe, 10) / (1024 * 1024 * 1024))
  );
}

/**
 * Measure the repo image across the candidate mounts, best answer first, and
 * say so out loud if none of them could answer.
 *
 * A list rather than one path because the three sources genuinely disagree in
 * rank: the machine's own scan knows where the repo lives, the caller knows
 * what placement it recorded, and the machine default is a guess that is only
 * right for a default-datastore repo. Trying them in order costs one extra
 * `stat` in the rare case where the better source is absent, and it removes the
 * failure mode that made this worth fixing, measuring the wrong mount and
 * reporting the floor as though it were a measurement.
 */
export async function measureRepoSizeGb(
  sftp: SFTPClient,
  repositoryGuid: string,
  candidateMounts: (string | undefined)[]
): Promise<number> {
  const mounts = [...new Set(candidateMounts.filter((m): m is string => !!m))];
  for (const mount of mounts) {
    const measured = await readRepoSizeGb(sftp, mount, repositoryGuid);
    if (measured !== null) return measured;
  }
  outputService.warn(
    `Could not measure repository ${repositoryGuid} on ${mounts.join(', ') || 'any datastore'}, ` +
      `so its license is being requested at the ${MIN_REQUESTED_SIZE_GB} GB minimum instead of ` +
      `its real size. If this repository lives on a named datastore, check that its recorded ` +
      `placement matches where the image actually is ("rdc config reconcile").`
  );
  return MIN_REQUESTED_SIZE_GB;
}

/**
 * One licence command-kind job (`license-status`, `license-scan`, `license-write`), awaited here: the caller
 * needs the answer before it goes on, so `probe` keeps `--background` from handing back a ticket in its place.
 *
 * renet passes `--all-datastores` on both reads, and that is a correctness fix rather than a convenience:
 * without it a scan sees only the machine's primary datastore, so every repo living in a NAMED datastore was
 * invisible to `plan refresh` and to the license table. Those repos still expire, still block backups,
 * and still need renewal; they were simply never looked at. renet folds the primary and every attached named
 * datastore into one array, tagging each entry with the datastore it came from.
 */
async function runLicenseJob(
  machineName: string,
  name: 'license-scan' | 'license-status' | 'license-write',
  args: Record<string, unknown>,
  payload?: string
): Promise<string> {
  const result = await getExecutor().execute({
    functionName: name,
    machineName,
    commandKind: { name, args, ...(payload === undefined ? {} : { payload }) },
    captureOutput: true,
    probe: true,
  });
  if (!result.success) {
    throw new Error(
      `renet ${name} failed on ${machineName} (exit ${result.exitCode}): ${result.stderr ?? result.error ?? ''}`.trim()
    );
  }
  return result.stdout ?? '';
}

export async function scanRemoteLicenseStatuses(
  machineName: string,
  datastore: string
): Promise<RuntimeRepoLicenseStatus[]> {
  const output = await runLicenseJob(machineName, 'license-status', { datastore });
  const parsed = JSON.parse(output) as unknown;
  return Array.isArray(parsed) ? (parsed as RuntimeRepoLicenseStatus[]) : [];
}

/**
 * The cluster this machine belongs to, for the informational `clusterId` that
 * rides every issuance and renewal. It exists so support and analytics can see
 * cluster context; it carries no enforcement semantics.
 *
 * KNOWN LIMITATION: the design names the cluster CA fingerprint as the value,
 * but no CLI surface exposes that fingerprint yet, so this sends the cluster
 * NAME from the config. Names are unique within a config and stable in
 * practice, which is enough for the telemetry this field is for; swapping in
 * the fingerprint is a one-line change here once it has a reader.
 */
export function clusterIdFor(machine: MachineConfig): string | undefined {
  return machine.cluster?.cluster;
}

export async function writeRepoLicense(
  machineName: string,
  repositoryGuid: string,
  license: unknown,
  datastoreId?: string
): Promise<void> {
  // The license is written under a per-signer name so licenses signed by different account universes (each with its own baked key in renet) coexist without clobbering each other. The name is the signing key's fingerprint, carried in the blob's publicKeyId.
  const publicKeyId =
    typeof license === 'object' && license !== null
      ? (license as { publicKeyId?: unknown }).publicKeyId
      : undefined;
  if (typeof publicKeyId !== 'string' || !isValidPublicKeyId(publicKeyId)) {
    throw new Error(
      `Refusing to write repo license for ${repositoryGuid}: signed blob has an invalid ` +
        `publicKeyId (${JSON.stringify(publicKeyId)}); expected a 16-char hex fingerprint. ` +
        'This usually means the account server and CLI disagree on the fingerprint format.'
    );
  }

  // renet installs the blob into the population the datastore identity selects (the scope rule is `license.InstallRepoLicense`, pkg/license/store.go): a missing or malformed identity means the legacy unscoped layout, other signers' files stay, and the legacy flat file goes. A wrong scope reads as `missing` and spins reissue forever, which is why the identity is sent only when it is usable. The blob rides as the job's payload, never an argument.
  await runLicenseJob(
    machineName,
    'license-write',
    {},
    JSON.stringify({
      repositoryGuid,
      ...(isDatastoreScopedId(datastoreId) ? { datastoreId } : {}),
      license,
    })
  );
}

export async function scanRemoteRepoLicenses(
  machineName: string,
  datastore: string
): Promise<RemoteRepoLicenseScanEntry[]> {
  const output = await runLicenseJob(machineName, 'license-scan', { datastore });
  const parsed = JSON.parse(output) as RemoteRepoLicenseScanEntry[];
  return Array.isArray(parsed) ? parsed : [];
}

/** One entry of the flagged scan, of which the callers read the repository, its datastore and the signed licence. */
export interface HeldLicenseEntry {
  repositoryGuid: string;
  datastoreId?: string;
  currentLicense?: SignedRepoLicense;
}

/**
 * The signed licences installed on the machine, which the batch request forwards as proof that this machine held them,
 * so a due licence renews as a renewal rather than counting as a new machine (operator ruling 2026-12-21).
 *
 * A signed licence is a bearer credential, so this is the one machine read here that is not a job: the machine journals
 * a job's output, `rdc job logs` prints it and a served command returns it. It runs over the connection the caller
 * holds, as root like `machine-id`, and its answer goes into the request and nowhere else. A failure is reported with
 * its exit code alone, because the text of a failed read can hold what was read.
 */
export async function readHeldLicenses(
  sftp: SFTPClient,
  datastore: string,
  remoteRenetPath?: string
): Promise<HeldLicenseEntry[]> {
  const renetPath = remoteRenetPath ?? DEFAULTS.CONTEXT.RENET_BINARY;
  const command =
    `sudo -n ${shellQuote(renetPath)} repository license-scan --datastore ${shellQuote(datastore)} ` +
    '--all-datastores --with-license --output json';
  const output = await sftp.exec(command).catch((error: unknown) => {
    const exit = /^Command exited with code \d+/.exec(error instanceof Error ? error.message : '');
    const cause = exit ? exit[0] : 'the command did not run';
    throw new Error(`Failed to read the installed licences: ${cause}`);
  });
  // A JSON parse error quotes the text it failed on, so the thrown message is this function's own.
  let parsed: unknown;
  try {
    parsed = JSON.parse(output);
  } catch {
    parsed = undefined;
  }
  if (!Array.isArray(parsed)) {
    throw new Error('Failed to read the installed licences: the answer is not a JSON array');
  }
  return parsed as HeldLicenseEntry[];
}
