/**
 * The executor target a host stands for (executor-identity.ts verifies offers and statements for it).
 */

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
