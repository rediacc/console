import { WK_ACCOUNT_EGRESS_HOST } from '@rediacc/shared/config/well-known.generated';
import { getSubscriptionServerUrl } from './subscription-auth.js';

/** The origin of a URL, or undefined when it is not one. */
export function originOf(url: string): string | undefined {
  try {
    return new URL(url).origin;
  } catch {
    return undefined;
  }
}

/** Whether a URL names the host the hosted executor calls its account server on, which exists only inside the container. */
function isEgressUrl(url: string): boolean {
  try {
    return new URL(url).hostname === WK_ACCOUNT_EGRESS_HOST;
  } catch {
    return false;
  }
}

/**
 * The active config's PUBLIC account-server origin: the one licences and deployed backup units name, and the only one
 * that may be compared with them or written to a machine.
 *
 * Inside the hosted executor the server URL is the container's internal egress name, so the origin comes from
 * REDIACC_ACCOUNT_PUBLIC_URL, which the proxy Worker sets from its own ACCOUNT_URL when it starts the container
 * (workers/proxy/src/org-executor-support.ts `executorEnv`): no request reaches it. The variable counts there only, so
 * it cannot rename the account server of a computer or a daemon. Unset, or naming the internal host, it answers
 * undefined and every comparison refuses.
 */
export function expectedAccountServerOrigin(): string | undefined {
  const url = getSubscriptionServerUrl();
  if (!isEgressUrl(url)) return originOf(url);
  const publicUrl = process.env.REDIACC_ACCOUNT_PUBLIC_URL?.trim() ?? '';
  return isEgressUrl(publicUrl) ? undefined : originOf(publicUrl);
}
