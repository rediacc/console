/**
 * The Free License (PLAN-free-license R4-R13): a 3 GB repo licence any machine
 * can take from the configured account server without an account.
 *
 * - `resolveLicenseAuthority` answers the "no login" case of the licence paths:
 *   a human at a terminal is offered a login or a free licence, an agent or a
 *   `--yes` run takes the free licence with a warning naming the signup link.
 * - `issueFreeRepoLicense` calls `POST /licenses/free` (unauthenticated, E2E
 *   tunnel like every other account call) and installs the blob through the
 *   same writer `/activate-repo` blobs go through.
 * - `renewInstalledLicenses` runs renet's own blob-authenticated renewal on the
 *   machine. A FREE licence carries `renewalUrl` like any other, so this
 *   existing path renews it without limit (R6) and without a token.
 * - FREE has no hosted backup plane (R13): `assertHostedBackupAccount` and
 *   `isFreeLicenseBackupRefusal` turn the two ways that surfaces into the
 *   upgrade message instead of a bare token or session error.
 */

import { DEFAULTS } from '@rediacc/shared/config';
import { WK_BENCH_ORIGIN } from '@rediacc/shared/config/well-known.generated';
import { PLACE_STATEMENT } from '@rediacc/shared/legal';
import { BAKED_IN_REGIONS } from '@rediacc/shared/regions';
import { PLAN_LIMITS } from '@rediacc/shared/subscription';
import { configFileStorage } from '../../adapters/config-file-storage.js';
import { t } from '../../i18n/index.js';
import type { SFTPClient } from '../../remote/sftp/index.js';
import type { MachineConfig } from '../../types/index.js';
import { isAgentEnvironment } from '../../utils/agent-guard.js';
import { ValidationError } from '../../utils/errors.js';
import { askChoice } from '../../utils/prompt.js';
import { promptRegionSelection } from '../../utils/region-prompt.js';
import { shellQuote } from '../../utils/shell-quote.js';
import { getEffectiveConfigName } from '../config/config-name.js';
import { updateConfigAtPointer } from '../config/synced-write.js';
import { outputService } from '../core/output.js';
import { yesGiven } from '../core/request-context.js';
import { sftpConfigForMachine, withSharedOrPooledSftp } from '../machine/machine-connection.js';
import { accountServerFetch } from './account-client.js';
import { assertActiveConfigExists } from './active-config-guard.js';
import { readRemoteMachineId, writeRepoLicense } from './license-machine.js';
import {
  getConfiguredServerUrl,
  getSubscriptionServerUrl,
  getSubscriptionTokenState,
} from './subscription-auth.js';
import { ensureTermsAcceptance } from './terms.js';

export const FREE_LICENSE_PATH = '/account/api/v1/licenses/free';
/** The account server's refusal code when a FREE blob asks for a backup session. */
const FREE_LICENSE_NO_BACKUP_CODE = 'FREE_LICENSE_NO_BACKUP';
/** The repository size cap of a FREE licence (R4). */
export const FREE_LICENSE_MAX_SIZE_GB = 3;

/** Who answers a licence request: the logged-in account, or a FREE licence. */
export type LicenseAuthority = 'token' | 'free';

/** The choice made in this process, so recovery and the pre-flight it re-runs ask once. */
let chosenAuthority: LicenseAuthority | undefined;
/** The signup link the server returned with the last FREE licence. */
let serverSignupUrl: string | undefined;

/** The server picked for this run when the config named none (a region pick or the default). */
let chosenServerUrl: string | undefined;
/** The `--license-region` id set by the command layer for this process. */
let requestedRegion: string | undefined;

/** The CLI-only region id that maps to the bench account server. Never listed anywhere. */
const HIDDEN_BENCH_REGION_ID = 'bench';
/** Whether this process already told the user what registering gives. */
let registerHintShown = false;

/** The Community numbers, read from PLAN_LIMITS so they follow the plan table. */
function communityHintVars(): Record<string, string | number> {
  return {
    repoGb: PLAN_LIMITS.COMMUNITY.maxRepositorySizeGb,
    issuances: PLAN_LIMITS.COMMUNITY.maxRepoLicenseIssuancesPerMonth,
    url: freeLicenseSignupUrl(),
  };
}

/** Test seam: forget the process-wide choice and signup link. */
export function resetFreeLicenseStateForTests(): void {
  registerHintShown = false;
  chosenAuthority = undefined;
  serverSignupUrl = undefined;
  chosenServerUrl = undefined;
  requestedRegion = undefined;
  restoreInheritedRegion();
}

/** The region the process was launched with, so a cleared flag leaves the environment as it came. */
const inheritedRegion = process.env.RDC_LICENSE_REGION;

function restoreInheritedRegion(): void {
  if (inheritedRegion === undefined) delete process.env.RDC_LICENSE_REGION;
  else process.env.RDC_LICENSE_REGION = inheritedRegion;
}

/** Record the `--license-region <id>` flag so the free path honours it without every caller threading it. */
export function setFreeLicenseRegion(regionId: string | undefined): void {
  requestedRegion = regionId;
  // Also in the environment, as `--accept-terms` is: the licence pre-flight of `repo create` runs in the executor daemon, which inherits the environment it was spawned under and never sees this module state.
  if (regionId === undefined) restoreInheritedRegion();
  else process.env.RDC_LICENSE_REGION = regionId;
}

/** The region the run asked for: the flag in this process, else `RDC_LICENSE_REGION` (the form a daemon inherits). */
function requestedLicenseRegion(): string | undefined {
  return requestedRegion ?? (process.env.RDC_LICENSE_REGION || undefined);
}

/** The account server a FREE licence is issued by and renews at: the run's pick, else the configured one. */
function freeLicenseServerUrl(): string {
  return getSubscriptionServerUrl(chosenServerUrl);
}

/** The account page a FREE user signs up at: the server's own answer, else the configured server's login page. */
function freeLicenseSignupUrl(): string {
  return serverSignupUrl ?? `${freeLicenseServerUrl()}/account/login`;
}

function autoTakesFree(): boolean {
  return isAgentEnvironment() || yesGiven();
}

/**
 * Decide who licenses this run when there may be no login.
 *
 * - A ready token: `token`, nothing is asked.
 * - An agent or `--yes` (REDIACC_YES=1): `free`, with a warning naming the cap
 *   and the signup link (R11), but only with `--accept-terms` or `RDC_ACCEPT_TERMS=1`
 *   (`ensureTermsAcceptance` refuses before any network call otherwise).
 * - A terminal: the operator picks a login (`login` runs, then `token`) or a
 *   free licence, which asks the Terms y/N first.
 * - Neither: `login` runs non-interactively (it prints the device-code URL),
 *   which is what this path did before FREE existed.
 */
export async function resolveLicenseAuthority(
  login: () => Promise<unknown>,
  options: { region?: string } = {}
): Promise<LicenseAuthority> {
  if (getSubscriptionTokenState().kind === 'ready') return 'token';
  if (chosenAuthority === 'free') return 'free';

  if (autoTakesFree()) {
    // The terms come first: an unattended run without `--accept-terms` refuses before any network call.
    await ensureTermsAcceptance();
    await chooseFreeLicenseRegion(options.region ?? requestedLicenseRegion(), false);
    outputService.warn(
      t('errors.freeLicense.autoTaken', {
        ...communityHintVars(),
        maxGb: FREE_LICENSE_MAX_SIZE_GB,
      })
    );
    registerHintShown = true;
    chosenAuthority = 'free';
    return 'free';
  }

  if (process.stdin.isTTY === true && process.stdout.isTTY === true) {
    const choice = await askChoice<'login' | 'free'>(t('errors.freeLicense.offerPrompt'), [
      { name: t('errors.freeLicense.offerLogin'), value: 'login' },
      {
        name: t('errors.freeLicense.offerFree', { maxGb: FREE_LICENSE_MAX_SIZE_GB }),
        value: 'free',
      },
    ]);
    if (choice === 'free') {
      await ensureTermsAcceptance();
      await chooseFreeLicenseRegion(options.region ?? requestedLicenseRegion(), true);
      chosenAuthority = 'free';
      return 'free';
    }
  }

  await login();
  chosenAuthority = 'token';
  return 'token';
}

/** Persist the picked server as the active config's account server, so renewals and a later login agree. */
async function saveAccountServer(serverUrl: string): Promise<void> {
  const configName = getEffectiveConfigName();
  if (!(await configFileStorage.exists(configName))) return;
  await updateConfigAtPointer(configName, '/account/accountServer', (cfg) => ({
    ...cfg,
    account: { ...(cfg.account ?? {}), accountServer: serverUrl },
  }));
}

/**
 * Pick the region a FREE licence comes from, only when no server is configured (env, config,
 * or a stored login; `--license-region` is the pick itself, so it never counts as configured): `--license-region <id>` names it, a terminal is
 * asked (timezone suggestion as the default), anything else keeps the default and says how to choose. A configured server is never
 * asked about and never overwritten.
 */
async function chooseFreeLicenseRegion(
  regionId: string | undefined,
  interactive: boolean
): Promise<void> {
  const named = regionId === undefined ? undefined : findRegion(regionId);
  const configured = getConfiguredServerUrl();
  if (configured) {
    if (named && named.origin !== configured) {
      outputService.warn(t('errors.freeLicense.regionIgnored', { server: configured }));
    }
    return;
  }
  const canAsk = interactive && process.stdin.isTTY === true && process.stdout.isTTY === true;
  if (!named && !canAsk) {
    chosenServerUrl = undefined;
    outputService.info(t('errors.freeLicense.defaultRegion', { server: freeLicenseServerUrl() }));
    return;
  }
  // The pick is saved into the active config below: refuse before the prompt when there is none to save into.
  await assertActiveConfigExists();
  chosenServerUrl = named
    ? named.origin
    : `https://${(await promptRegionSelection(BAKED_IN_REGIONS)).domain}`;
  await saveAccountServer(chosenServerUrl);
}

/** The region with this id (the hidden `bench` id included); an unknown id is refused. */
function findRegion(regionId: string): { origin: string } {
  if (regionId === HIDDEN_BENCH_REGION_ID) return { origin: WK_BENCH_ORIGIN };
  const region = BAKED_IN_REGIONS.find((r) => r.id === regionId);
  if (!region) throw new ValidationError(t('errors.unknownRegion', { region: regionId }));
  return { origin: `https://${region.domain}` };
}

export interface FreeLicenseParams {
  repositoryGuid: string;
  grandGuid?: string;
  kind: 'grand' | 'fork';
  requestedSizeGb?: number;
  datastoreId?: string;
}

/**
 * Take a FREE licence for one repository from the configured account server and
 * install it where renet reads this datastore's licences. The server's refusal
 * (the per-address window, the per-machine cap, a reused GUID, a size above
 * 3 GB) propagates with its own message, which names the signup link.
 */
export async function issueFreeRepoLicense(
  machineName: string,
  machine: MachineConfig,
  sshPrivateKey: string,
  params: FreeLicenseParams,
  remoteRenetPath?: string,
  sharedSftp?: SFTPClient
): Promise<void> {
  // Settled before any machine or network read: an unattended run without the flag stops here.
  const termsAcceptance = await ensureTermsAcceptance();
  return withSharedOrPooledSftp(
    sharedSftp,
    sftpConfigForMachine(machine, sshPrivateKey, machineName),
    async (sftp) => {
      const machineId = await readRemoteMachineId(sftp, remoteRenetPath);
      const { license, signupUrl } = await accountServerFetch<{
        license: unknown;
        signupUrl?: string;
      }>(FREE_LICENSE_PATH, {
        method: 'POST',
        noAuth: true,
        serverUrl: freeLicenseServerUrl(),
        body: {
          machineId,
          repositoryGuid: params.repositoryGuid,
          grandGuid: params.grandGuid,
          kind: params.kind,
          requestedSizeGb: params.requestedSizeGb,
          datastoreId: params.datastoreId,
          termsAcceptance,
          // Every version this rdc accepts or finds cached was asked together with this statement (`noticeFor` in terms.ts).
          placeStatement: PLACE_STATEMENT.version,
        },
      });
      if (signupUrl) serverSignupUrl = signupUrl;
      await writeRepoLicense(machineName, params.repositoryGuid, license, params.datastoreId);
      outputService.info(t('errors.freeLicense.issued', { maxGb: FREE_LICENSE_MAX_SIZE_GB }));
      if (!registerHintShown) {
        registerHintShown = true;
        outputService.info(t('errors.freeLicense.registerHint', communityHintVars()));
      }
    }
  );
}

/** One blob's verdict from `renet license renew --output json` (pkg/license/renew.go RenewResult). */
export interface LicenseRenewResult {
  repositoryGuid: string;
  outcome: string;
  code?: string;
  message?: string;
}

/**
 * Run renet's blob-authenticated renewal on the machine. It needs no token: the
 * installed blob is the credential and its `renewalUrl` the address, so a FREE
 * licence renews through it exactly like a paid one. `force` renews blobs not
 * yet due (the recovery of an expired licence); without it only due blobs are
 * sent. Returns how many were renewed and every result.
 */
export function renewInstalledLicenses(
  machine: MachineConfig,
  sshPrivateKey: string,
  options: { force?: boolean; remoteRenetPath?: string; sftp?: SFTPClient } = {}
): Promise<{ renewed: number; results: LicenseRenewResult[] }> {
  return withSharedOrPooledSftp(
    options.sftp,
    sftpConfigForMachine(machine, sshPrivateKey),
    async (sftp) => {
      const renetPath = options.remoteRenetPath ?? DEFAULTS.CONTEXT.RENET_BINARY;
      const force = options.force ? ' --force' : '';
      const output = await sftp.exec(
        `sudo -n ${shellQuote(renetPath)} license renew${force} --output json`
      );
      const parsed = JSON.parse(output) as { results?: LicenseRenewResult[] | null };
      const results = Array.isArray(parsed.results) ? parsed.results : [];
      return { renewed: results.filter((r) => r.outcome === 'renewed').length, results };
    }
  );
}

/** The upgrade message for a backup verb that needs the hosted plane. */
export function freeLicenseNoBackupMessage(): string {
  return t('errors.freeLicense.noHostedBackup', { url: freeLicenseSignupUrl() });
}

/**
 * The hosted backup plane is an account's: without a login (a FREE licence, or
 * none) its control-plane reads would fail on the missing token, a message that
 * says nothing about backups. Refuse with the upgrade message instead.
 */
export function assertHostedBackupAccount(): void {
  if (getSubscriptionTokenState().kind === 'ready') return;
  throw new ValidationError(freeLicenseNoBackupMessage());
}

/**
 * Whether a failed renet run is the account server refusing a FREE blob a
 * backup session: renet prints the server's code in its refusal
 * (chunkstore.SessionError), on stderr, stdout or the error line.
 */
export function isFreeLicenseBackupRefusal(result: {
  error?: string;
  stdout?: string;
  stderr?: string;
  errorCode?: string;
}): boolean {
  return [result.errorCode, result.error, result.stderr, result.stdout].some(
    (text) => typeof text === 'string' && text.includes(FREE_LICENSE_NO_BACKUP_CODE)
  );
}
