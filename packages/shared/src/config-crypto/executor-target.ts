/**
 * The executor target a host stands for (executor-identity.ts verifies offers and statements for it).
 */

import { WK_PRODUCT_DOMAIN } from '../config/well-known.generated.js';
import regionsData from '../regions/data.json' with { type: 'json' };
import { isCertifiableHost, normalizeExecutorHost } from './executor-cert.js';
import { EXECUTOR_COMPANY_TARGET, EXECUTOR_DEV_TARGET } from './executor-identity-keys.js';

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '::1', '[::1]']);

/**
 * The executor target a host stands for. A region's account domain and its `proxy.` host give the
 * region id; a bench host gives `bench-<id>`; a local host gives `dev`; any other DNS name gives
 * `company`, whose offers verify only with a certificate naming that host under a pinned regional
 * root. Something that is not a DNS name (an empty host, an IP address) gives null, and a verifier
 * refuses rather than guess.
 */
export function executorTargetForHost(host: string): string | null {
  let name = normalizeExecutorHost(host);
  if (LOCAL_HOSTS.has(name) || name.endsWith('.localhost')) return EXECUTOR_DEV_TARGET;
  const full = name;
  if (name.startsWith('proxy.')) name = name.slice('proxy.'.length);
  for (const region of regionsData.regions) {
    if (region.domain === name) return region.id;
    if (region.bench?.host === name) return `bench-${region.id}`;
  }
  if (isCertifiableHost(full) && !/^[0-9.]+$/.test(full)) return EXECUTOR_COMPANY_TARGET;
  return null;
}

/**
 * How the service at an address is spoken to:
 * - `sealed`: a run goes over a sealed session, or it does not go;
 * - `by-answer`: as the service says it is, a container over a sealed session and a daemon in clear;
 * - `unencrypted` and `no-address`: not at all.
 */
export type ExecutorWay = 'sealed' | 'by-answer' | 'unencrypted' | 'no-address';

/**
 * The way to the service at `address`. The host alone decides it, never an answer of the service: every host of the product
 * domain is `sealed`. An address is https, except one of this computer itself.
 */
export function executorWayOf(address: string): ExecutorWay {
  if (!URL.canParse(address)) return 'no-address';
  const { protocol, hostname } = new URL(address);
  if (protocol !== 'https:' && protocol !== 'http:') return 'no-address';
  if (protocol === 'http:' && executorTargetForHost(hostname) !== EXECUTOR_DEV_TARGET) {
    return 'unencrypted';
  }
  const name = normalizeExecutorHost(hostname).replace(/\.$/, '');
  return `.${name}`.endsWith(`.${WK_PRODUCT_DOMAIN}`) ? 'sealed' : 'by-answer';
}
