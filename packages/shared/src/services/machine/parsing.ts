/**
 * VaultStatus parser service for machine deployment information
 * This service consolidates duplicated parsing logic from 6+ components
 */

import {
  type BlockDevice,
  type ContainerInfo,
  getBlockDevices,
  getContainers,
  getNetworkInterfaces,
  getServices,
  getSystemContainers,
  getSystemInfo,
  type NetworkInterface,
  type ServiceInfo,
  type SystemInfo,
} from '../../renet-contract/data/list-types.generated.js';
import { isValidGuid } from '../../validation/index.js';
import {
  isEncryptedVaultData,
  type ListResult,
  type MachineWithVaultStatus,
  parseListResult,
} from './parsing-types.js';

// Re-export list types for CLI consumers
export type {
  BlockDevice,
  ContainerInfo,
  ListResult,
  MachineWithVaultStatus,
  NetworkInterface,
  ServiceInfo,
  SystemInfo,
};
export { parseListResult };

/**
 * Status of the vault status check
 */
export type VaultStatusState = 'completed' | 'pending' | 'failed' | 'unknown';

/**
 * Parsed vault status result
 */
export interface ParsedVaultStatus {
  status: VaultStatusState;
  repositories: DeployedRepo[];
  rawResult?: string;
  error?: string;
}

/**
 * Information about a deployed repository on a machine
 */
export interface DeployedRepo {
  /** Repository name or GUID */
  name: string;
  /** Repository GUID (if resolved) */
  repositoryGuid?: string;
  /** Grand GUID (if resolved) */
  grandGuid?: string | null;
  /** Size in bytes */
  size?: number;
  /** Human-readable size */
  size_human?: string;
  /** Whether the repository is mounted */
  mounted?: boolean;
  /** Whether the repository is accessible */
  accessible?: boolean;
  /** Whether the repository's Docker daemon answers its socket right now */
  docker_running?: boolean;
  /** Whether at least one container is in state running */
  containers_running?: boolean;
  /** Number of containers */
  container_count?: number;
  /** Additional properties from vault status */
  [key: string]: unknown;
}

/**
 * Repository information for resolution
 */
export interface RepoInfo {
  repositoryGuid: string;
  repositoryName: string;
  grandGuid?: string | null;
}

/**
 * Parse vault status JSON string into structured data.
 * Expects raw ListResult format from 'renet list all --json'.
 *
 * @param vaultStatusJson - The vault status JSON string from the machine
 * @returns Parsed vault status with repositories
 */
export function parseVaultStatus(vaultStatusJson: string | undefined | null): ParsedVaultStatus {
  if (!vaultStatusJson) {
    return { status: 'unknown', repositories: [] };
  }

  if (isEncryptedVaultData(vaultStatusJson)) {
    return { status: 'unknown', repositories: [], error: 'encrypted' };
  }

  const trimmed = vaultStatusJson.trim();
  if (!trimmed.startsWith('{')) {
    return { status: 'unknown', repositories: [], error: 'Invalid vault status format' };
  }

  try {
    const data = JSON.parse(vaultStatusJson);

    const repositories: DeployedRepo[] = [];
    if (data.repositories && Array.isArray(data.repositories)) {
      repositories.push(...data.repositories);
    }

    return {
      status: 'completed',
      repositories,
      rawResult: vaultStatusJson,
    };
  } catch (error) {
    return {
      status: 'unknown',
      repositories: [],
      error: error instanceof Error ? error.message : String(error),
    };
  }
}

/**
 * Resolve repository names from GUIDs using a repository list
 * @param repositories - Array of deployed repositories
 * @param repositoryList - Array of repository information for resolution
 * @returns Repositories with resolved names
 */
export function resolveRepositoryNames(
  repositories: DeployedRepo[],
  repositoryList: RepoInfo[]
): DeployedRepo[] {
  return repositories.map((repository) => {
    // Check if name is a GUID
    if (isValidGuid(repository.name)) {
      const matchingRepository = repositoryList.find((r) => r.repositoryGuid === repository.name);
      if (matchingRepository) {
        return {
          ...repository,
          name: matchingRepository.repositoryName,
          repositoryGuid: matchingRepository.repositoryGuid,
          grandGuid: matchingRepository.grandGuid,
        };
      }
    }
    return repository;
  });
}

/**
 * Find deployed repositories across multiple machines
 * @param machines - Array of machines with vault status
 * @param repositoryGuids - Array of repository GUIDs to find
 * @returns Map of machine name to deployed repositories matching the GUIDs
 */
export function findDeployedRepositories(
  machines: MachineWithVaultStatus[],
  repositoryGuids: string[]
): Map<string, DeployedRepo[]> {
  const result = new Map<string, DeployedRepo[]>();

  for (const machine of machines) {
    // Skip machines without a name
    if (!machine.machineName) {
      continue;
    }

    const parsed = parseVaultStatus(machine.vaultStatus);

    if (parsed.status === 'completed' && parsed.repositories.length > 0) {
      const matchingRepositories = parsed.repositories.filter((repository) => {
        // Check if repository name (which might be GUID) matches
        return (
          repositoryGuids.includes(repository.name) ||
          (repository.repositoryGuid && repositoryGuids.includes(repository.repositoryGuid))
        );
      });

      if (matchingRepositories.length > 0) {
        result.set(machine.machineName, matchingRepositories);
      }
    }
  }

  return result;
}

/**
 * Get all deployed repositories from a machine
 * @param machine - Machine with vault status
 * @param repositoryList - Optional repository list for name resolution
 * @returns Array of deployed repositories
 */
export function getMachineRepositories(
  machine: MachineWithVaultStatus,
  repositoryList?: RepoInfo[]
): DeployedRepo[] {
  const parsed = parseVaultStatus(machine.vaultStatus);

  if (parsed.status !== 'completed') {
    return [];
  }

  if (repositoryList && repositoryList.length > 0) {
    return resolveRepositoryNames(parsed.repositories, repositoryList);
  }

  return parsed.repositories;
}

/**
 * Check if a specific repository is deployed on a machine
 * @param machine - Machine with vault status
 * @param repositoryGuid - Repository GUID to check
 * @returns True if the repository is deployed
 */
export function isRepositoryDeployed(
  machine: MachineWithVaultStatus,
  repositoryGuid: string
): boolean {
  const repositories = getMachineRepositories(machine);

  return repositories.some(
    (repository) =>
      repository.name === repositoryGuid || repository.repositoryGuid === repositoryGuid
  );
}

/**
 * Get summary of deployed repositories on a machine
 * @param machine - Machine with vault status
 * @returns Summary object with counts and status
 */
export function getDeploymentSummary(machine: MachineWithVaultStatus): {
  status: VaultStatusState;
  totalRepositories: number;
  mountedCount: number;
  dockerRunningCount: number;
} {
  const parsed = parseVaultStatus(machine.vaultStatus);

  if (parsed.status !== 'completed') {
    return {
      status: parsed.status,
      totalRepositories: 0,
      mountedCount: 0,
      dockerRunningCount: 0,
    };
  }

  return {
    status: 'completed',
    totalRepositories: parsed.repositories.length,
    mountedCount: parsed.repositories.filter((r) => r.mounted).length,
    dockerRunningCount: parsed.repositories.filter((r) => r.docker_running).length,
  };
}

/**
 * Get containers from a machine's vault status.
 * Returns containers from repository Docker instances.
 */
export function getMachineContainers(machine: MachineWithVaultStatus): ContainerInfo[] {
  const listResult = parseListResult(machine.vaultStatus);
  if (!listResult) {
    return [];
  }
  return getContainers(listResult);
}

/**
 * Get system containers from a machine's vault status.
 * Returns containers from system-level Docker.
 */
export function getMachineSystemContainers(machine: MachineWithVaultStatus): ContainerInfo[] {
  const listResult = parseListResult(machine.vaultStatus);
  if (!listResult) {
    return [];
  }
  return getSystemContainers(listResult);
}

/**
 * Get all containers (both repository and system) from a machine.
 */
export function getAllMachineContainers(machine: MachineWithVaultStatus): ContainerInfo[] {
  const listResult = parseListResult(machine.vaultStatus);
  if (!listResult) {
    return [];
  }
  return [...getContainers(listResult), ...getSystemContainers(listResult)];
}

/**
 * Get systemd services from a machine's vault status.
 */
export function getMachineServices(machine: MachineWithVaultStatus): ServiceInfo[] {
  const listResult = parseListResult(machine.vaultStatus);
  if (!listResult) {
    return [];
  }
  return getServices(listResult);
}

/**
 * Get system info from a machine's vault status.
 */
export function getMachineSystemInfo(machine: MachineWithVaultStatus): SystemInfo | null {
  const listResult = parseListResult(machine.vaultStatus);
  if (!listResult) {
    return null;
  }
  return getSystemInfo(listResult);
}

/**
 * Get block devices from a machine's vault status.
 */
export function getMachineBlockDevices(machine: MachineWithVaultStatus): BlockDevice[] {
  const listResult = parseListResult(machine.vaultStatus);
  if (!listResult) {
    return [];
  }
  return getBlockDevices(listResult);
}

/**
 * Get network interfaces from a machine's vault status.
 */
export function getMachineNetworkInterfaces(machine: MachineWithVaultStatus): NetworkInterface[] {
  const listResult = parseListResult(machine.vaultStatus);
  if (!listResult) {
    return [];
  }
  return getNetworkInterfaces(listResult);
}

// Health check utilities are in a separate file to keep this file manageable.
export { dockerWaitOf, getMachineHealth, type MachineHealthResult } from './parsing-health.js';
