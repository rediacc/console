/**
 * What a read can be told from the saved config, with no machine asked (operator ruling of 2026-12-23).
 * `repo list` lists one machine and fails without one, so "which repositories do I have?" took a call for
 * each machine and most of a turn's steps. Asked without a machine it answers here with every repository
 * of the config and where it is placed, and says that this is not the live state.
 */

import type { AiApprovalCommand } from '@rediacc/shared/cli-contract/wire';
import type { RdcConfig } from '@rediacc/shared/config-schema';
import { machineOfPlacement } from '@rediacc/shared/config-schema';
import { grandTagsOf } from '../config/config-resources-resolve.js';
import { flattenRepositories } from '../config/resource-state.js';

const SOURCE =
  'the saved config; no machine was asked. For the live state (running, mounted, size) name a machine.';

const isSet = (value: unknown): boolean => value !== undefined && value !== '';

/** What the model has to read before the command's own text, which misleads it or says too little. */
const SAID_FIRST: Readonly<Record<string, string>> = {
  // The chat's list does more than the command, whose text names a machine.
  repo_list:
    'Without a machine: every repository of the config and its machine, at once. With one: its live state. ',
  // The command's text speaks of CI/CD pipelines only.
  machine_health:
    'Finds out what is wrong with a machine: checks system, containers, services, disks and repositories. Call it first when a machine has a problem. Findings are its answer, not a failed run. ',
  // Asked to destroy a machine, the model took this one and the machine stayed.
  machine_remove:
    'Only forgets a machine: it keeps running, and a rented one keeps costing. To destroy a rented machine call machine_deprovision. ',
};

/** A tool's description as the chat offers it: the registry's, after what the model must read first. */
export function chatDescriptionOf(entry: { name: string; description: string }): string {
  return `${SAID_FIRST[entry.name] ?? ''}${entry.description}`;
}

/** The field a client of the stdio MCP server repeats a refused call with (commands/mcp/executor.ts). */
const MCP_CONFIRM = 'confirm';

/**
 * A tool's input as the chat offers it: the registry's without `confirm`. The chat asks a person on the
 * approval card, and its executor refuses the field, so a model that saw it was told two things at once.
 */
export function chatSchemaOf<T extends { properties?: Record<string, unknown> }>(schema: T): T {
  if (!schema.properties || !(MCP_CONFIRM in schema.properties)) return schema;
  const { [MCP_CONFIRM]: _, ...properties } = schema.properties;
  return { ...schema, properties };
}

/** The original of a family goes by its bare name (`shop`, not `shop:latest`), a fork by name and tag. */
function shownName(key: string, grandTags: ReturnType<typeof grandTagsOf>): string {
  const [family = key, tag] = key.split(':');
  return tag !== undefined && grandTags[family] === tag ? family : key;
}

/** Every repository of the config by the name the chat shows, its machine, and whether it is a fork. */
export function shownRepositories(
  config: RdcConfig
): { name: string; machine: string; kind: 'fork' | 'original' }[] {
  const families = config.resources?.repositories;
  const repos = flattenRepositories(families, undefined);
  const grandTags = grandTagsOf(families);
  const datastores = config.resources?.datastores ?? {};
  return Object.entries(repos)
    .map(([key, record]) => ({
      name: shownName(key, grandTags),
      machine: machineOfPlacement(record.placement, datastores).machine ?? '',
      kind:
        record.grandGuid && record.grandGuid !== record.repositoryGuid
          ? ('fork' as const)
          : ('original' as const),
    }))
    .sort((a, b) => (a.name < b.name ? -1 : Number(a.name > b.name)));
}

/** The JSON of `repo list` without a place, or null for every other call. */
export function configAnswer(
  { pathKey, params }: Pick<AiApprovalCommand, 'pathKey' | 'params'>,
  config: RdcConfig | undefined
): string | null {
  if (pathKey !== 'repo list' || !config) return null;
  if (isSet(params.machine) || isSet(params.datastore)) return null;
  return JSON.stringify({ source: SOURCE, repositories: shownRepositories(config) });
}
