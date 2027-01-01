/** No write of the config takes a name over from a repository that would then have no entry left. */

import { t } from '../../i18n/index.js';
import type { RdcConfig } from '../../types/index.js';

/** A write would have taken over the entry of another repository (withoutLostEntry). Nothing was written. */
export class EntryTakenError extends Error {}

/** The GUIDs in a document: of the live repositories by `name:tag`, and of all, the archived ones included. */
function guidsIn(doc: RdcConfig): { live: Map<string, string>; all: Set<string> } {
  const live = new Map<string, string>();
  for (const [name, family] of Object.entries(doc.resources?.repositories ?? {})) {
    for (const [tag, record] of Object.entries(family.tags)) {
      live.set(`${name}:${tag}`, record.repositoryGuid);
    }
  }
  const archived = (doc.resources?.deletedRepositories ?? []).map((r) => r.repositoryGuid);
  return { live, all: new Set([...live.values(), ...archived]) };
}

/**
 * `next` as it is, unless a name in it has got another repository than in `over`, the document it is written over, and the one
 * it had is nowhere in `next`. An entry is the only place of the GUID and the disk key of its data, so no write takes it over:
 * neither a caller's mistake nor another rdc that has given the same name at the same time.
 */
export function withoutLostEntry(next: RdcConfig, over: RdcConfig): RdcConfig {
  const before = guidsIn(over);
  const after = guidsIn(next);
  for (const [name, guid] of before.live) {
    const now = after.live.get(name);
    if (now === undefined || now === guid || after.all.has(guid)) continue;
    throw new EntryTakenError(t('services.resourceState.entryTaken', { name, guid, other: now }));
  }
  return next;
}
