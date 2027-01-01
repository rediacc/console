/**
 * The client of this device's login: `rdc --proxy` runs a command with it, and `rdc job wait` follows with it the job that such
 * a command left behind. Both hold the same things, so a service that takes the one takes the other.
 */

import { CLI_CONTRACT_VERSION } from '@rediacc/shared/cli-contract';
import { getSubscriptionTokenState } from '../account/subscription-auth.js';
import { ProxyClient } from './proxy-client.js';
import type { ProxyClientOptions } from './proxy-client-options.js';
import { ProxySessionCache } from './proxy-session-cache.js';
import { lazyProxySlicer } from './proxy-slice.js';
import { activeSliceStore, openActiveRemote } from './proxy-slice-store.js';

function loginToken(): Promise<string> {
  const state = getSubscriptionTokenState();
  if (state.kind === 'ready') return Promise.resolve(state.token.token);
  return Promise.reject(
    new Error('A service behind --proxy needs an account login. Run "rdc auth login" first.')
  );
}

/**
 * This device's config key, unwrapped from its `vault` enrollment.
 *
 * Only a container executor's run reads it, and it never leaves this process:
 * the slices and run tail keys of each sealed request derive from it here.
 * Reads the local config POINTER only: the config itself is not pulled here.
 */
async function loadEnrolledCek(): Promise<CryptoKey> {
  return (await openActiveRemote()).adapter.unwrapCek();
}

/** `given` stands in the place of what this device holds. */
export function proxyClientOf(
  baseUrl: string,
  given: Partial<Omit<ProxyClientOptions, 'baseUrl'>> = {}
): ProxyClient {
  return new ProxyClient({
    contractVersion: CLI_CONTRACT_VERSION,
    getToken: loginToken,
    getOrgId: async () => (await import('../account/license.js')).resolveLoginOrgId(),
    getCek: loadEnrolledCek,
    // Opened only when a container run first cuts a slice, so a daemon run never reads config storage.
    slicer: lazyProxySlicer(activeSliceStore),
    askPasskey: async (ask) => (await import('../../utils/relayed-ask.js')).askPersonForRun(ask),
    // Consecutive runs reuse the session granted by the last one (PLAN-rmcp-executor-hardening Design 7).
    sessionCache: new ProxySessionCache(),
    ...given,
    baseUrl,
  });
}
