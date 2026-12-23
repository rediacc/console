/**
 * Which account server issued an installed licence, and which licences of another server a batch may move: read from the
 * scan entries of `license-machine.ts`, consumed by the batch, the single refresh and `doctor`.
 */

import { BAKED_IN_REGIONS } from '@rediacc/shared/regions';
import { expectedAccountServerOrigin } from '../backup/backup-store-universe.js';
import type { RemoteRepoLicenseScanEntry } from './license-types.js';
import { getSubscriptionServerUrl } from './subscription-auth.js';

/**
 * The config's account-server origin. A server URL that does not parse as a URL is refused: comparing a raw URL with
 * bare origins would count every licence as foreign and reissue all.
 */
export function configAccountOrigin(machineName: string): string {
  const origin = expectedAccountServerOrigin();
  if (origin) return origin;
  throw new Error(
    `Cannot compare the licences on ${machineName} with this config's account server: "${getSubscriptionServerUrl()}" is not a URL`
  );
}

/** The origin of a licence's `renewalUrl`; one that does not parse stays as itself, so it is never the config's origin. */
export function renewalOrigin(renewalUrl: string): string {
  try {
    return new URL(renewalUrl).origin;
  } catch {
    return renewalUrl;
  }
}

/**
 * The scanned repos whose installed licence names an account-server origin other than the config's, from the
 * `currentRenewalUrl` the `license-scan` entry carries. The server compares dates only, so a fresh licence from another
 * origin (the config's account server moved) is never reissued unless the request drops its current dates. A licence
 * without a `renewalUrl` names no origin and is not counted.
 */
export function reposWithForeignLicenseOrigin(
  remoteRepos: RemoteRepoLicenseScanEntry[],
  machineName: string
): Set<string> {
  const expected = configAccountOrigin(machineName);
  const guids = new Set<string>();
  for (const repo of remoteRepos) {
    if (repo.currentRenewalUrl && renewalOrigin(repo.currentRenewalUrl) !== expected) {
      guids.add(repo.repositoryGuid);
    }
  }
  return guids;
}

/** The prefix of a FREE licence's subscription id (private/account free-license.service.ts). */
const FREE_SUBSCRIPTION_ID_PREFIX = 'free:';

/** A production account server: one of the regions in regions.json. Bench and every other server are not. */
function isProductionOrigin(origin: string): boolean {
  return BAKED_IN_REGIONS.some((region) => `https://${region.domain}` === origin);
}

/**
 * The foreign-origin repos whose licence is a FREE one that moves without `--adopt-origin`: an unregistered machine
 * takes FREE licences from the default region, and the user who later subscribes in another region must not be left
 * with them guarded. Only production to production counts: a bench-issued FREE licence, or a config that is not a
 * production region, keeps the guard, since bench shares the production signing key. A paid licence is never in it.
 * The scan entry's `currentSubscriptionId` decides FREE; an entry without it is not FREE.
 */
export function freeLicensesToAdopt(
  remoteRepos: RemoteRepoLicenseScanEntry[],
  foreignOrigin: Set<string>,
  machineName: string
): Set<string> {
  const guids = new Set<string>();
  if (!isProductionOrigin(configAccountOrigin(machineName))) return guids;
  for (const repo of remoteRepos) {
    if (
      foreignOrigin.has(repo.repositoryGuid) &&
      repo.currentSubscriptionId?.startsWith(FREE_SUBSCRIPTION_ID_PREFIX) &&
      repo.currentRenewalUrl &&
      isProductionOrigin(renewalOrigin(repo.currentRenewalUrl))
    ) {
      guids.add(repo.repositoryGuid);
    }
  }
  return guids;
}
