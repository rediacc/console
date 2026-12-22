import { t } from '../../i18n/index.js';
import { authorizationExpired, CliExitError } from '../../utils/cli-exit-error.js';
import { ValidationError } from '../../utils/errors.js';
import { VERSION } from '../../version.js';
import { rdcCommand } from '../config/config-name.js';
import { outputService } from '../core/output.js';
import { accountServerFetch } from './account-client.js';
import { assertActiveConfigExists } from './active-config-guard.js';
import {
  getSubscriptionScopeMismatch,
  getSubscriptionServerUrl,
  type StoredSubscriptionToken,
  saveStoredSubscriptionToken,
} from './subscription-auth.js';
import { loginDeviceKey } from './subscription-password-auth.js';

interface LicenseStatusResponse {
  subscriptionId?: string;
  orgId?: string;
  orgName?: string;
  planCode?: string;
  activeMachineCount?: number;
  maxMachines?: number;
  /** Active machines soft-claimed beyond maxMachines by a renewal. */
  overLimitCount?: number;
  /** The different machines licensed this calendar month (UTC) against the monthly limit; absent from an older account server. */
  monthlyMachines?: { licensedThisMonth: number; limitThisMonth: number };
  teamId?: string;
  teamName?: string;
}

/** The Terms standing the device-code claim reports: whether the newest version is accepted, the version the account accepted (null when none), the latest version and where to read it. */
export interface ClaimTerms {
  /** The account satisfies the newest declared version (the server sends a boolean, not a version). */
  accepted: boolean;
  acceptedVersion: string | null;
  latest: string;
  url: string;
  /** The portal page where the account accepts; absent from an older server. */
  acceptUrl?: string;
}

export interface DeviceCodeAuthorizationResult {
  storedToken: StoredSubscriptionToken;
  status: LicenseStatusResponse;
  /** From the claim response; absent when the server sent none. */
  terms?: ClaimTerms;
}

interface PolledClaim {
  token: string;
  terms?: ClaimTerms;
}

interface DeviceCodeLoginOptions {
  interactive?: boolean;
  announceIntro?: boolean;
  teamName?: string;
  /** Registration handoff: pre-fills the portal's sign-up form. Only a pre-fill, never a verified address. */
  email?: string;
}

/**
 * The name the approval page shows for this client: the CLI's version and platform. The page labels it as the
 * client's own claim; the address the server saw is shown beside it.
 */
export function deviceClientName(): string {
  return `rdc ${VERSION} (${process.platform} ${process.arch})`;
}

/** The verification URL with the registration email pre-filled (URL-encoded); the portal never trusts it as verified. */
export function withEmailPrefill(verificationUrl: string, email: string | undefined): string {
  if (!email) return verificationUrl;
  let url: URL;
  try {
    url = new URL(verificationUrl);
  } catch {
    // A relative or malformed URL is printed as the server sent it; the pre-fill is a convenience.
    return verificationUrl;
  }
  url.searchParams.set('email', email);
  return url.toString();
}

export async function authorizeSubscriptionViaDeviceCode(
  preferredServerUrl?: string,
  options: DeviceCodeLoginOptions = {}
): Promise<DeviceCodeAuthorizationResult> {
  await assertActiveConfigExists();
  const serverUrl = getSubscriptionServerUrl(preferredServerUrl);

  const initResult = await accountServerFetch<{
    deviceCode: string;
    userCode: string;
    /** The number the approval page must be answered with; absent from an older server. */
    matchNumber?: number;
    verificationUrl: string;
    interval: number;
    expiresIn: number;
  }>('/account/api/v1/device-codes', {
    method: 'POST',
    noAuth: true,
    serverUrl,
    // The config's device key: this login replaces the config's previous token on the server. The server sets a device-code token's lifetime itself (api-token.service.ts LOGIN_TOKEN_IDLE_MS and LOGIN_TOKEN_ABSOLUTE_MS), so no expiresInDays is sent here.
    body: { deviceKey: loginDeviceKey(), clientName: deviceClientName() },
  });

  const { deviceCode, userCode, matchNumber, verificationUrl, interval, expiresIn } = initResult;

  if (options.announceIntro) {
    outputService.warn(t('commands.auth.login.waitingApproval'));
  }
  outputService.info('');
  outputService.info(t('commands.auth.login.openBrowser'));
  outputService.info(`  ${withEmailPrefill(verificationUrl, options.email)}`);
  outputService.info('');
  // The pairing (operator ruling 2026-11-30): the page approves only with the number shown here, picked out of
  // three, or with this code typed by hand. A page reached from anywhere else cannot know either.
  outputService.info(t('commands.auth.login.pairingCode', { code: userCode }));
  if (typeof matchNumber === 'number') {
    outputService.info(t('commands.auth.login.pairingNumber', { number: matchNumber }));
  }
  outputService.info('');

  const interactive = options.interactive ?? (process.stdin.isTTY && process.stdout.isTTY);
  if (!interactive) {
    throw new ValidationError(t('errors.subscription.notLoggedIn'));
  }

  outputService.info(t('commands.auth.login.polling'));

  const { token, terms } = await pollForDeviceCodeToken(serverUrl, deviceCode, interval, expiresIn);
  const status = await fetchLicenseStatus(serverUrl, token);
  const storedToken: StoredSubscriptionToken = {
    token,
    serverUrl,
    subscriptionId: status.subscriptionId,
    orgId: status.orgId,
    orgName: status.orgName,
    teamId: status.teamId,
    teamName: status.teamName ?? options.teamName,
  };
  const mismatch = getSubscriptionScopeMismatch(storedToken, options.teamName);
  if (mismatch) {
    throw new ValidationError(mismatch);
  }
  saveStoredSubscriptionToken(storedToken);

  return { storedToken, status, terms };
}

/** Single poll attempt. Returns token string on success, null to continue polling. */
async function attemptDeviceCodePoll(
  serverUrl: string,
  deviceCode: string
): Promise<PolledClaim | null> {
  try {
    const result = await accountServerFetch<{ status: string; token?: string; terms?: ClaimTerms }>(
      `/account/api/v1/device-codes/${deviceCode}`,
      { noAuth: true, serverUrl }
    );
    if (result.status === 'complete' && result.token) {
      return { token: result.token, terms: result.terms };
    }
    if (result.status === 'expired') {
      throw authorizationExpired(t('commands.auth.login.expired'), rdcCommand('auth login'));
    }
  } catch (error) {
    if (error instanceof ValidationError || error instanceof CliExitError) throw error;
    // Non-OK responses during polling are expected (pending state)
  }
  return null;
}

async function pollForDeviceCodeToken(
  serverUrl: string,
  deviceCode: string,
  interval: number,
  expiresIn: number
): Promise<PolledClaim> {
  const pollInterval = interval * 1000;
  const maxAttempts = Math.ceil(expiresIn / interval);

  for (let i = 0; i < maxAttempts; i++) {
    await new Promise((resolve) => setTimeout(resolve, pollInterval));
    const claim = await attemptDeviceCodePoll(serverUrl, deviceCode);
    if (claim) return claim;
  }

  throw authorizationExpired(t('commands.auth.login.expired'), rdcCommand('auth login'));
}

function fetchLicenseStatus(serverUrl: string, token: string): Promise<LicenseStatusResponse> {
  return accountServerFetch<LicenseStatusResponse>('/account/api/v1/licenses/status', {
    token,
    serverUrl,
  });
}
