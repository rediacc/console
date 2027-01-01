/** What a command that takes backups away asks of a bare name: that it can mean one original only. */

import { parseRef } from '../services/addressing/ref-parser.js';
import { configService } from '../services/config/config-resources.js';
import { AmbiguousRepoTargetError } from '../services/config/config-resources-resolve.js';
import { isForkConfig } from '../services/config/grand-tag.js';

/**
 * Refuse a bare name in a family of several originals, with the command for each: `again` gets the full name. Each has backups of its
 * own, and the name says nothing of the others. Forks do not count: a bare name never means one beside its original.
 */
export async function assertOneOriginal(
  ref: string,
  again: (key: string) => string
): Promise<void> {
  const { name, tag } = parseRef(ref);
  if (tag !== undefined) return;
  const originals = (await configService.listRepositories()).filter(
    (r) => r.name.split(':')[0] === name && !isForkConfig(r.config)
  );
  if (originals.length < 2) return;
  throw new AmbiguousRepoTargetError(
    name,
    originals.map((r) => ({ key: r.name, kind: 'grand', guid: r.config.repositoryGuid })),
    ({ key }) => again(key)
  );
}
