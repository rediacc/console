/**
 * The local record of one install, per config and domain:
 * `<state dir>/server/<config>/<domain>.json` holds the non-secret facts (machine, repo, TLS method,
 * which steps are done), so `status`, `upgrade`, `backup` and `licence` find the box by its domain,
 * and a rerun of `install` skips what is done. The owner's first password sits beside it in
 * `<domain>.owner.json` at 0600; no box key is ever written here.
 */

import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { getStateDir } from '@rediacc/shared/paths';
import { getEffectiveConfigName } from '../config/config-name.js';
import type { LicenceMode, TlsMethod } from './types.js';

/** The ai step's outcome: what is served, on which card, from which catalog, and why `off` when it is. */
export interface AiRecord {
  mode: 'auto' | 'custom' | 'off';
  /** Why the mode is `off`: the operator said so, or what the box lacked. */
  reason?: 'flag' | 'offline' | 'no-gpu' | 'probe-failed' | 'catalog' | 'too-small';
  detail?: string;
  model?: string;
  quant?: string;
  slots?: number;
  /** Context per slot. */
  ctx?: number;
  kv?: string;
  catalogSeq?: number;
  gpuUuid?: string;
  gpuName?: string;
  gpuTotalMiB?: number;
  gpuFreeMiB?: number;
  /** True once the load test after `up` has served the choice (PLAN-sma-onprem-ai OP11). */
  measured: boolean;
}

export interface ServerRecord {
  domain: string;
  storeDomain: string;
  machine: string;
  repo: string;
  owner?: string;
  tls?: TlsMethod;
  /** Path of the private CA the box's certificate chains to (bring-your-own TLS). */
  tlsCa?: string;
  licence?: LicenceMode | 'cert';
  /** The cert's subscription, when the server runs under one. */
  subscriptionId?: string;
  image?: string;
  ai?: AiRecord;
  /** The repo was created by this install, so a rerun may use it. */
  repoCreated?: boolean;
  steps: Record<string, string>;
}

export interface OwnerCredentials {
  email: string;
  password: string;
}

export function serverStateDir(configName = getEffectiveConfigName()): string {
  return join(getStateDir(), 'server', configName);
}

function recordPath(domain: string): string {
  return join(serverStateDir(), `${domain}.json`);
}

function ownerPath(domain: string): string {
  return join(serverStateDir(), `${domain}.owner.json`);
}

function requestPath(domain: string): string {
  return join(serverStateDir(), `${domain}.delegation-request.json`);
}

function readJson<T>(path: string): T | undefined {
  try {
    return JSON.parse(readFileSync(path, 'utf-8')) as T;
  } catch {
    return undefined;
  }
}

export function loadRecord(domain: string): ServerRecord | undefined {
  return readJson<ServerRecord>(recordPath(domain));
}

export function loadOwner(domain: string): OwnerCredentials | undefined {
  return readJson<OwnerCredentials>(ownerPath(domain));
}

export function ensureStateDir(): void {
  mkdirSync(serverStateDir(), { recursive: true, mode: 0o700 });
}

export function recordFile(domain: string): string {
  return recordPath(domain);
}

export function ownerFile(domain: string): string {
  return ownerPath(domain);
}

/** Where an offline install writes the licence request it stops at. */
export function requestFile(domain: string): string {
  return requestPath(domain);
}
