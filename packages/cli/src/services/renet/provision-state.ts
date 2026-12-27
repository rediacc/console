/**
 * Persistent per-machine renet provision/verify cache.
 *
 * The provisioner's in-memory cache dies with the process, so every fresh
 * `rdc` invocation used to re-pay the cold path against an already-current
 * machine: SHA-256 over the ~220MB dev binary plus 2-3 provision SSH execs,
 * and 2 more for machine-setup verification (~500ms+ per command). This module
 * remembers a successful provision across processes so consecutive commands
 * skip all of it.
 *
 * Trust envelope, a persisted entry is honored only when ALL hold:
 *  - recorded CLI version equals the running VERSION,
 *  - the entry is younger than the TTL (same 1h as the in-memory cache),
 *  - dev mode only: the source binary's (mtimeMs, size) still match. Dev
 *    VERSION is a constant (`0.0.0-dev`), so a rebuilt `bin/renet` is only
 *    detectable by its stat fingerprint, this preserves the "next rdc.sh run
 *    deploys your renet change" promise at the cost of one ~1ms stat.
 *
 * Any provision failure drops the entry (fail open into the full path).
 *
 * It lives on this device, in `<config dir>/renet-provision/<config>.json`, and not in the config's
 * `state`: what a device has looked at within the hour is no setting, and every write to the state of
 * a config with a store is a new version of it. Another device looks for itself. The file names the id
 * of its config, so a config made anew under the same name starts without it. A served request
 * (`currentRequestConfig`) has the caller's config and not this device's, so it keeps nothing here.
 */

import { randomUUID } from 'node:crypto';
import * as fs from 'node:fs';
import { dirname, join } from 'node:path';
import { getConfigDir } from '@rediacc/shared/paths';
import { VERSION } from '../../version.js';
import { configService } from '../config/config-resources.js';
import { currentRequestConfig } from '../core/request-context.js';

export interface RenetProvisionEntry {
  version: string;
  hash: string;
  arch: string;
  verifiedAt: number;
  setupVerifiedAt?: number;
  srcMtimeMs?: number;
  srcSize?: number;
}

/** Mirrors the provisioner's in-memory CACHE_TTL_MS (1 hour). */
export const RENET_PROVISION_STATE_TTL_MS = 60 * 60 * 1000;

/** Stat a dev-mode source binary; null when it cannot be statted. */
function statFingerprint(sourcePath: string): { srcMtimeMs: number; srcSize: number } | null {
  try {
    const st = fs.statSync(sourcePath);
    return { srcMtimeMs: Math.floor(st.mtimeMs), srcSize: st.size };
  } catch {
    return null;
  }
}

function freshEntry(
  entry: RenetProvisionEntry | undefined,
  at: number | undefined,
  now: number
): boolean {
  if (entry?.version !== VERSION) return false;
  if (typeof at !== 'number' || Number.isNaN(at)) return false;
  // A future timestamp means a clock change, not a recent verification.
  if (at > now) return false;
  return now - at < RENET_PROVISION_STATE_TTL_MS;
}

/** What this device keeps for one config. */
interface ProvisionFile {
  configId: string;
  hosts: Record<string, RenetProvisionEntry>;
}

const storePath = (): string =>
  join(getConfigDir(), 'renet-provision', `${configService.getEffectiveConfigName()}.json`);

/** The id of the config whose entries this device may keep, or undefined when it keeps none. */
async function keptFor(): Promise<string | undefined> {
  return currentRequestConfig() ? undefined : (await configService.getCurrent())?.id;
}

/** The entries of a config. A file that is absent, unreadable or of another config has none. */
function readHosts(configId: string): ProvisionFile['hosts'] {
  try {
    const kept = JSON.parse(fs.readFileSync(storePath(), 'utf8')) as Partial<ProvisionFile> | null;
    return kept?.configId === configId ? (kept.hosts ?? {}) : {};
  } catch {
    return {};
  }
}

async function readEntry(hostPort: string): Promise<RenetProvisionEntry | undefined> {
  const configId = await keptFor();
  return configId === undefined ? undefined : readHosts(configId)[hostPort];
}

/**
 * A provision entry this process may trust, or null. `sourcePath` is the
 * dev-mode local binary (null for SEA-embedded binaries, which are immutable
 * per released version).
 */
export async function getFreshProvisionEntry(
  hostPort: string,
  sourcePath: string | null,
  now = Date.now()
): Promise<RenetProvisionEntry | null> {
  const entry = await readEntry(hostPort);
  if (!entry || !freshEntry(entry, entry.verifiedAt, now)) return null;
  if (sourcePath !== null) {
    const fp = statFingerprint(sourcePath);
    if (!fp || fp.srcMtimeMs !== entry.srcMtimeMs || fp.srcSize !== entry.srcSize) return null;
  }
  return entry;
}

/** Whether machine setup was persistently verified recently for this host. */
export async function isSetupVerifiedFresh(hostPort: string, now = Date.now()): Promise<boolean> {
  const entry = await readEntry(hostPort);
  return freshEntry(entry, entry?.setupVerifiedAt, now);
}

async function writeEntry(
  hostPort: string,
  mutate: (previous: RenetProvisionEntry | undefined) => RenetProvisionEntry | undefined
): Promise<void> {
  const configId = await keptFor();
  if (configId === undefined) return;
  const hosts = readHosts(configId);
  const next = mutate(hosts[hostPort]);
  if (next === undefined && !(hostPort in hosts)) return;
  if (next === undefined) delete hosts[hostPort];
  else hosts[hostPort] = next;
  const path = storePath();
  fs.mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
  // Renamed into place, so that a reader never meets half a file.
  const draft = `${path}.${randomUUID()}`;
  fs.writeFileSync(draft, JSON.stringify({ configId, hosts } satisfies ProvisionFile), {
    mode: 0o600,
  });
  fs.renameSync(draft, path);
}

/** Record a successful provision verification. Best-effort at call sites. */
export async function recordProvisionVerified(
  hostPort: string,
  details: { hash: string; arch: string; sourcePath: string | null },
  now = Date.now()
): Promise<void> {
  const fp = details.sourcePath === null ? null : statFingerprint(details.sourcePath);
  await writeEntry(hostPort, (previous) => ({
    version: VERSION,
    hash: details.hash,
    arch: details.arch,
    verifiedAt: now,
    // Preserve a still-relevant setup verification across provision refreshes.
    ...(previous?.setupVerifiedAt !== undefined && { setupVerifiedAt: previous.setupVerifiedAt }),
    ...(fp ?? {}),
  }));
}

/**
 * Record a successful machine-setup verification. Only annotates an existing
 * provision entry, setup verification always runs after provisioning, and a
 * bare setup timestamp without its provision context is not independently
 * trustworthy.
 */
export async function recordSetupVerified(hostPort: string, now = Date.now()): Promise<void> {
  await writeEntry(hostPort, (previous) =>
    previous ? { ...previous, setupVerifiedAt: now } : undefined
  );
}

/** Drop one machine's entry, called on provision failure (fail open). */
export async function dropProvisionEntry(hostPort: string): Promise<void> {
  await writeEntry(hostPort, () => undefined);
}
