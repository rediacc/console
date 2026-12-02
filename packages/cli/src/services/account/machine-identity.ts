/**
 * Machine identity over a trusted path (PLAN-config-unlock-security Design F3).
 *
 * When rdc itself provisioned a machine (it created the VM, waited for SSH and read the host key
 * on the first contact), the key it pins is recorded with the account server as `trusted` through
 * `POST /configs/ssh/cli/identities/trusted`, so no admin has to confirm a scan in the console.
 * Best effort: with no api token there is nothing to record against, and a refusal (no config
 * storage, a different key already recorded) is reported to the caller, never thrown, because the
 * pinned key in the local config stands either way.
 */

import { identityFingerprint } from '../../utils/host-keys.js';
import { accountServerFetch } from './account-client.js';
import { getSubscriptionTokenState } from './subscription-auth.js';

/** The server's code when a different key is already recorded for the machine. */
export const SSH_IDENTITY_MISMATCH = 'SSH_IDENTITY_MISMATCH';

export const TRUSTED_IDENTITY_PATH = '/account/api/v1/configs/ssh/cli/identities/trusted';

export type TrustedPath = 'rdc-provision' | 'pinned-bastion';

export type TrustedRecordOutcome =
  | { kind: 'recorded'; fingerprint: string }
  | { kind: 'skipped'; reason: string }
  | { kind: 'refused'; reason: string; code?: string };

/** Test seam: the account call. */
export type IdentityPoster = (body: {
  machineRef: string;
  fingerprint: string;
  trustedPath: TrustedPath;
}) => Promise<unknown>;

const defaultPoster: IdentityPoster = (body) =>
  accountServerFetch(TRUSTED_IDENTITY_PATH, { method: 'POST', body });

/** Record the identity of `machineName` from the known_hosts lines rdc pinned over `trustedPath`. */
export async function recordTrustedIdentity(
  machineName: string,
  knownHosts: string,
  trustedPath: TrustedPath,
  post: IdentityPoster = defaultPoster
): Promise<TrustedRecordOutcome> {
  if (getSubscriptionTokenState().kind !== 'ready') {
    return { kind: 'skipped', reason: 'no account token' };
  }
  const fingerprint = identityFingerprint(knownHosts);
  if (!fingerprint) return { kind: 'skipped', reason: 'no host key was pinned' };
  try {
    await post({ machineRef: machineName, fingerprint, trustedPath });
    return { kind: 'recorded', fingerprint };
  } catch (error) {
    const code = (error as { code?: unknown } | null)?.code;
    return {
      kind: 'refused',
      reason: error instanceof Error ? error.message : String(error),
      code: typeof code === 'string' ? code : undefined,
    };
  }
}

/**
 * {@link recordTrustedIdentity}, with every refusal reported through `warn` (a network failure and a
 * server rejection as much as an identity mismatch), so a record that did not land leaves a trace.
 */
export async function recordTrustedIdentityReported(
  machineName: string,
  knownHosts: string,
  trustedPath: TrustedPath,
  warn: (message: string) => void,
  post?: IdentityPoster
): Promise<TrustedRecordOutcome> {
  const recorded = await recordTrustedIdentity(machineName, knownHosts, trustedPath, post);
  if (recorded.kind === 'refused') {
    warn(`Machine identity for "${machineName}" not recorded: ${recorded.reason}`);
  }
  return recorded;
}
