/**
 * What a read can be told from the saved config, with no machine asked (operator ruling of 2026-12-23).
 * `repo list` lists one machine and fails without one, so "which repositories do I have?" took a call for
 * each machine and most of a turn's steps. Asked without a machine it answers here with every repository
 * of the config and where it is placed, and says that this is not the live state.
 */

import type { AiApprovalCommand } from '@rediacc/shared/cli-contract/wire';
import type { RdcConfig } from '@rediacc/shared/config-schema';
import { machineOfPlacement } from '@rediacc/shared/config-schema';
import { flattenRepositories } from '../config/resource-state.js';

const SOURCE =
  'the saved config; no machine was asked. For the live state (running, mounted, size) name a machine.';

const isSet = (value: unknown): boolean => value !== undefined && value !== '';

/** The JSON of `repo list` without a place, or null for every other call. */
export function configAnswer(
  { pathKey, params }: Pick<AiApprovalCommand, 'pathKey' | 'params'>,
  config: RdcConfig | undefined
): string | null {
  if (pathKey !== 'repo list' || !config) return null;
  if (isSet(params.machine) || isSet(params.datastore)) return null;
  const repos = flattenRepositories(config.resources?.repositories, undefined);
  const datastores = config.resources?.datastores ?? {};
  const repositories = Object.entries(repos)
    .map(([name, record]) => ({
      name,
      machine: machineOfPlacement(record.placement, datastores).machine ?? '',
      kind: record.grandGuid && record.grandGuid !== record.repositoryGuid ? 'fork' : 'original',
    }))
    .sort((a, b) => (a.name < b.name ? -1 : Number(a.name > b.name)));
  return JSON.stringify({ source: SOURCE, repositories });
}
