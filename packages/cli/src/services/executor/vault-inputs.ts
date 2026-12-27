/**
 * The config-side inputs `buildLocalVault` needs besides the machine itself:
 * known hosts, and every repository's credential and vault entry.
 */

import { AsyncLocalStorage } from 'node:async_hooks';
import * as fs from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';
import type { RepositoryConfig } from '../../types/index.js';
import { configService } from '../config/config-resources.js';

export function resolveKnownHosts(machineKnownHosts: string | undefined): Promise<string> {
  const hosts = machineKnownHosts ?? '';
  if (hosts) return Promise.resolve(hosts);
  const knownHostsPath = path.join(os.homedir(), '.ssh', 'known_hosts');
  return fs.readFile(knownHostsPath, 'utf-8').catch(() => '');
}

interface LoadedRepoEntry {
  guid: string;
  name: string;
  networkId?: number;
  grandGuid?: string;
  parentGuid?: string;
  lineage?: 'original' | 'fork';
  tag?: string;
  secretFiles?: { name: string; value: string }[];
}

/**
 * Build a single LoadedRepoEntry. Extracts file-mode secrets only;
 * env-mode rides the shell prefix (resolveEnvSecrets), not the vault.
 */
function buildLoadedRepoEntry(name: string, config: RepositoryConfig): LoadedRepoEntry {
  const secretFiles: { name: string; value: string }[] = [];
  for (const [secretName, entry] of Object.entries(config.secrets ?? {})) {
    if (entry.mode === 'file') secretFiles.push({ name: secretName, value: entry.value });
  }
  return {
    guid: config.repositoryGuid,
    name,
    networkId: config.networkId,
    ...(config.grandGuid ? { grandGuid: config.grandGuid } : {}),
    ...(config.parentGuid ? { parentGuid: config.parentGuid } : {}),
    ...(config.lineage ? { lineage: config.lineage } : {}),
    ...(config.tag ? { tag: config.tag } : {}),
    ...(secretFiles.length > 0 ? { secretFiles } : {}),
  };
}

const typed = new AsyncLocalStorage<Readonly<Record<string, string>>>();

/** Run something with the password that a person has just typed for the repository `guid`. It is kept in memory alone. */
export const withPassword = <T>(
  guid: string,
  password: string,
  run: () => Promise<T>
): Promise<T> => typed.run({ ...typed.getStore(), [guid]: password }, run);

export async function loadContextRepositories(): Promise<{
  credentials: Record<string, string> | undefined;
  configs: Record<string, LoadedRepoEntry> | undefined;
}> {
  try {
    const repoList = await configService.listRepositories();
    if (repoList.length === 0) return { credentials: undefined, configs: undefined };
    const credentials: Record<string, string> = {};
    const configs: Record<string, LoadedRepoEntry> = {};
    for (const r of repoList) {
      if (r.config.credential) {
        credentials[r.config.repositoryGuid] = r.config.credential;
      }
      configs[r.name] = buildLoadedRepoEntry(r.name, r.config);
    }
    return { credentials: { ...credentials, ...typed.getStore() }, configs };
  } catch {
    return { credentials: undefined, configs: undefined };
  }
}

/**
 * The config key a bare name was judged by (services/policy/target.ts), for a family of several repositories. The vault
 * is built from it, so that the repository that runs is the one the policy saw.
 */
export function judgedKeyOf(
  params: Record<string, unknown>,
  configs: Record<string, LoadedRepoEntry> | undefined
): Promise<string | undefined> {
  const ref = params.repository;
  if (typeof ref !== 'string' || ref === '' || ref in (configs ?? {})) {
    return Promise.resolve(undefined);
  }
  const family = Object.keys(configs ?? {}).filter((key) => key.split(':')[0] === ref);
  return family.length > 1 ? configService.getRepositoryKey(ref) : Promise.resolve(undefined);
}
