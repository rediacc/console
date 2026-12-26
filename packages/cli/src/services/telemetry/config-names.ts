import type { RdcConfig } from '@rediacc/shared/config-schema';

/**
 * The names and addresses a config gives its things. They are never sent; the cleaner takes them out of error texts, where
 * a program can repeat them.
 */
export function configNames(config: RdcConfig | null | undefined): string[] {
  const resources = config?.resources;
  if (!resources) return [];
  const machines = Object.entries(resources.machines ?? {});
  return [
    ...machines.map(([name]) => name),
    ...machines.flatMap(([, machine]) => [machine.ip, machine.user]),
    ...[
      resources.repositories,
      resources.datastores,
      resources.backupStrategies,
      resources.cloudProviders,
      resources.clusters,
    ].flatMap((group) => Object.keys(group ?? {})),
  ].filter((name): name is string => typeof name === 'string' && name !== '');
}
