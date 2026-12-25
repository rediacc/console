/**
 * The config entry of the data that a `repo promote` has replaced. The machine swaps the two images, so the record of the promoted fork
 * describes the old data afterwards, and it moves to a `pre-promote-<date>` tag of its family. It is the only thing that knows the GUID and
 * the disk key of that data, so it never takes the place of another entry and is never removed.
 *
 * The name is chosen before the job, and the move is a step after it, which can run again or much later. By then another rdc can have taken
 * the name. So the step looks for the GUID and not for the name, and the choice and the move are one edit of the config that is written: it
 * runs inside the file's lock, or again on the fresh copy when another device has pushed first.
 */

import type { RdcConfig, RepoFamily } from '@rediacc/shared/config-schema';
import { parseRepoRef } from '../../utils/config-schema.js';
import { configService } from './config-resources.js';
import { grandTagFor, PRE_PROMOTE_TAG } from './grand-tag.js';
import { updateSyncedConfig } from './synced-write.js';

const familyIn = (config: RdcConfig, name: string): RepoFamily | undefined =>
  (config.resources?.repositories as Partial<Record<string, RepoFamily>> | undefined)?.[name];

/** The first of `base`, `base-2`, `base-3` that no entry of the family has, archived ones included, since they can come back. */
function freeTag(config: RdcConfig, name: string, base: string): string {
  const taken = new Set(Object.keys(familyIn(config, name)?.tags ?? {}));
  for (const record of config.resources?.deletedRepositories ?? []) {
    if (record.name === name) taken.add(record.tag);
  }
  let tag = base;
  for (let n = 2; taken.has(tag); n += 1) tag = `${base}-${n}`;
  return tag;
}

/** The key for what a promote of `fork` replaces today. A way back on the same day gets a name of its own too. */
export async function choosePrePromoteKey(fork: string, now = new Date()): Promise<string> {
  const { name } = parseRepoRef(fork);
  const date = now.toISOString().slice(0, 10).replaceAll('-', '');
  const config = await configService.getCurrent();
  const base = `${PRE_PROMOTE_TAG}${date}`;
  return `${name}:${config ? freeTag(config, name, base) : base}`;
}

/** Where the record of this GUID is after its move, or undefined while it has not moved. */
function movedTag(family: RepoFamily | undefined, from: string, guid: string): string | undefined {
  const tags = Object.entries(family?.tags ?? {});
  if (tags.some(([tag, record]) => tag === from && record.repositoryGuid === guid))
    return undefined;
  return tags.find(
    ([tag, record]) => tag.startsWith(PRE_PROMOTE_TAG) && record.repositoryGuid === guid
  )?.[0];
}

function withMovedTag(config: RdcConfig, name: string, from: string, to: string): RdcConfig {
  const family = familyIn(config, name);
  if (!family) return config;
  const { [from]: record, ...others } = family.tags;
  const tags = { ...others, [to]: record };
  const grand = grandTagFor(name, tags, family.grand) ?? to;
  const repos = { ...config.state?.repos };
  if (name in repos && from in repos[name]) {
    const { [from]: runtime, ...rest } = repos[name];
    repos[name] = { ...rest, [to]: runtime };
  }
  return {
    ...config,
    resources: {
      ...config.resources,
      repositories: { ...config.resources?.repositories, [name]: { ...family, grand, tags } },
    },
    ...(config.state && { state: { ...config.state, repos } }),
  };
}

/**
 * Move the record of the promoted fork to `planned`, or to the next free name when that is taken by now. Returns the key it has then.
 * Run again, it finds the record by its GUID and changes nothing.
 */
export async function keepReplacedData(
  fork: string,
  guid: string,
  planned: string
): Promise<string> {
  const { name, tag: from } = parseRepoRef(fork);
  const { tag: wanted } = parseRepoRef(planned);
  let written = wanted;
  await updateSyncedConfig(configService.getEffectiveConfigName(), (config) => {
    const family = familyIn(config, name);
    const moved = movedTag(family, from, guid);
    if (moved !== undefined) {
      written = moved;
      return config;
    }
    if (family?.tags[from]?.repositoryGuid !== guid) {
      throw new Error(`Repository "${fork}" (${guid}) is not in the config`);
    }
    written = freeTag(config, name, wanted);
    return withMovedTag(config, name, from, written);
  });
  configService.resetResourceView();
  return `${name}:${written}`;
}
