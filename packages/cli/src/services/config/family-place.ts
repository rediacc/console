/**
 * An app and its forks have one place in the config. An entry that is written for another place would be read as if it were at the
 * place of its family, and every command for it would go to the wrong machine. So whoever writes an entry asks here first.
 */

import { isDeepStrictEqual } from 'node:util';
import type { Placement, RdcConfig } from '@rediacc/shared/config-schema';
import { t } from '../../i18n/index.js';
import type { RepositoryConfig } from '../../types/index.js';
import { stateMismatch } from '../../utils/cli-exit-error.js';

const familyOf = (key: string): string => key.split(':')[0];

/** A name of its own for `key`; a fork keeps its tag. */
export function otherFamily(key: string): string {
  const [family, tag] = key.split(':');
  return tag === undefined || tag === 'latest' ? `${family}-new` : `${family}-new:${tag}`;
}

const bareName = (key: string): string => key.replace(/:latest$/, '');

const wordsOf = (place: Placement): string =>
  'machine' in place ? place.machine : place.datastore;

/** Whether the config still has the machine or the datastore. */
function isKnown(place: Placement, { resources }: Pick<RdcConfig, 'resources'>): boolean {
  return 'machine' in place
    ? place.machine in (resources?.machines ?? {})
    : place.datastore in (resources?.datastores ?? {});
}

/**
 * Refuse an entry `key` at `place` while others of its family have another place. `command` prints the same command with a name of
 * its own. True: the place of the family is one that the config does not have any more, so the whole family takes the new one.
 */
export function assertFamilyPlace(
  config: Pick<RdcConfig, 'resources'>,
  repos: Readonly<Record<string, RepositoryConfig>>,
  { key, place }: { key: string; place: Placement | undefined },
  command?: (name: string) => string
): boolean {
  const relative = Object.entries(repos).find(
    ([name, { placement }]) => familyOf(name) === familyOf(key) && name !== key && placement
  );
  const has = relative?.[1].placement;
  if (!relative || !has || !place || isDeepStrictEqual(has, place)) return false;
  if (!isKnown(has, config)) return true;
  const other = otherFamily(key);
  const options = command && [
    { description: t('services.familyPlace.otherName', { other }), run: command(other) },
  ];
  throw stateMismatch(
    t('services.familyPlace.other', {
      name: bareName(key),
      relative: bareName(relative[0]),
      place: wordsOf(has),
      wanted: wordsOf(place),
    }),
    {
      next: { summary: t('services.familyPlace.next'), ...(options && { options }) },
    }
  );
}

/** The same before anything is sent, by the config as it is. */
export function assertPlaceInConfig(
  config: Pick<RdcConfig, 'resources'> | null | undefined,
  entry: { key: string; place: Placement },
  command: (name: string) => string
): void {
  const family = familyOf(entry.key);
  const { tags = {}, placement } = config?.resources?.repositories?.[family] ?? {};
  const repos = Object.fromEntries(
    Object.entries(tags).map(([tag, record]) => [`${family}:${tag}`, { ...record, placement }])
  );
  assertFamilyPlace(config ?? {}, repos, entry, command);
}
