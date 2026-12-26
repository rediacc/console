/**
 * What a read can be told from the saved config, with no machine asked (operator ruling of 2026-12-23).
 * `repo list` lists one machine and fails without one, so the question which repositories exist took a call for
 * each machine and most of a turn's steps. Asked without a machine it answers here with every repository
 * of the config and where it is placed, and says that this is not the live state.
 */

import { getCommand } from '@rediacc/shared/cli-contract';
import type { AiApprovalCommand } from '@rediacc/shared/cli-contract/wire';
import type { RdcConfig } from '@rediacc/shared/config-schema';
import { machineOfPlacement } from '@rediacc/shared/config-schema';
import type { McpToolEntry } from '@rediacc/shared/mcp/registry';
import { grandTagsOf } from '../config/config-resources-resolve.js';
import { flattenRepositories } from '../config/flat-repositories.js';
import { BACKGROUND_FIELD } from './tools/request.js';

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
  // Asked to restore over the live one, the model deleted it first (q115): that frees nothing.
  repo_delete:
    'Never a step of a restore: deleting an original does not free its name. To get a backup back call backup_restore with a new name in `as`. ',
  // Asked for a copy that runs on another machine, the model pushed one and called it done (W15b).
  repo_push:
    'Leaves only a backup on the other machine: nothing runs there. To run a copy there call backup_restore after it, with `artifact-ref` as repo@machine, `machine` the same machine and a new name in `as`. ',
  // Asked to destroy a machine, the model took this one and the machine stayed.
  machine_remove:
    'Only forgets a machine: it keeps running, and a rented one keeps costing. To destroy a rented machine call machine_deprovision. ',
};

/** A tool's description as the chat offers it: the registry's, after what the model must read first. */
export function chatDescriptionOf(entry: { name: string; description: string }): string {
  return `${SAID_FIRST[entry.name] ?? ''}${entry.description}`;
}

/**
 * A tool's input as the chat offers it: the fields its command takes, and the ask to run in the background.
 * The registry adds fields of the MCP servers (`confirm`, which repeats a refused call, and `page`), which the
 * chat's executor refuses, so a model that saw one was told two things at once.
 */
export function chatSchemaOf(
  entry: Pick<McpToolEntry, 'command' | 'inputSchema'>
): McpToolEntry['inputSchema'] {
  const command = getCommand(entry.command);
  const { properties } = entry.inputSchema;
  if (!command || !properties) return entry.inputSchema;
  const taken = new Set([
    ...command.positionals.map(({ name }) => name),
    ...command.options.map(({ long }) => long.replaceAll('-', '_')),
    BACKGROUND_FIELD,
  ]);
  const kept = Object.entries(properties).filter(([field]) => taken.has(field));
  return { ...entry.inputSchema, properties: Object.fromEntries(kept) };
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
