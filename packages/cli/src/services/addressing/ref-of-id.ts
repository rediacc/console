/**
 * The id of an app in the place of its name.
 *
 * renet knows an app by its GUID only, so the commands that it prints carry one. A person types such a command as it stands.
 * The id is turned into the name before anything judges the ref, so a question, a refusal and a limit are those of the name.
 */

import type { RdcConfig, RepoFamily } from '@rediacc/shared/config-schema';
import { notFound } from '../../utils/cli-exit-error.js';
import { isForkConfig, storedGrandTag } from '../config/grand-tag.js';
import { areNamesHidden } from '../core/request-context.js';

/** A whole GUID as rdc and renet write it. No prefix and no other case: what is only similar names nothing. */
const REPO_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

type Families = Readonly<Record<string, RepoFamily>>;

/** `repo delete` and `repo promote` refuse a bare name that more than one entry has. */
const TAKES_EXACT_NAME: ReadonlySet<string> = new Set(['repo delete', 'repo promote']);

interface IdRef {
  id: string;
  /** `@machine`, or empty. */
  place: string;
}

/** The parts of a ref that is an id, or undefined for a name. */
function idOf(ref: string): IdRef | undefined {
  const at = ref.indexOf('@');
  const id = at === -1 ? ref : ref.slice(0, at);
  return REPO_ID.test(id) ? { id, place: at === -1 ? '' : ref.slice(at) } : undefined;
}

export const isIdRef = (ref: string): boolean => idOf(ref) !== undefined;

/** The entries of the config with this id. A second one is a fault of the config, and then no id is a name. */
function entriesOf(families: Families, id: string): { name: string; tag: string }[] {
  return Object.entries(families).flatMap(([name, { tags }]) =>
    Object.keys(tags)
      .filter((tag) => tags[tag].repositoryGuid === id)
      .map((tag) => ({ name, tag }))
  );
}

/**
 * The ref with the name of the app whose id it is; any other ref as it is. A commit has its GUID for a name, and stays.
 * An original gets its bare name where that can mean nothing else: a family of one, or a `commandPath` that takes it so while the
 * family has no other original.
 */
export function refOfId(ref: string, families: Families | undefined, commandPath?: string): string {
  const given = idOf(ref);
  if (!given || !families || given.id in families) return ref;
  const entries = entriesOf(families, given.id);
  if (entries.length !== 1) return ref;
  const [{ name, tag }] = entries;
  const family = families[name];
  const isOriginal = tag === storedGrandTag(name, family) && !isForkConfig(family.tags[tag]);
  const isAlone = Object.keys(family.tags).length === 1;
  // A stored record does not carry its tag, and what is under `latest` can be an original by that alone.
  const originals = Object.entries(family.tags).filter(
    ([t, one]) => !isForkConfig({ ...one, tag: t })
  );
  const takesBare =
    commandPath !== undefined && !TAKES_EXACT_NAME.has(commandPath) && originals.length < 2;
  const isBare = isOriginal && (isAlone || takesBare);
  return `${isBare ? name : `${name}:${tag}`}${given.place}`;
}

/**
 * Whether the id means a disk and not the app. A machine keeps the disk of a deleted or moved app under its id, and the name can
 * belong to another app since. So `repo undelete`, and `repo delete` with a machine where the app does not live, take the id itself.
 */
function meansDisk({ id, place }: IdRef, config: RdcConfig, commandPath?: string): boolean {
  if (commandPath === 'repo undelete') return true;
  if (commandPath !== 'repo delete' || place === '') return false;
  const { repositories = {} } = config.resources ?? {};
  const homes = entriesOf(repositories, id).map(({ name }) => homeOf(repositories[name], config));
  return !homes.includes(place.slice(1));
}

function homeOf({ placement }: RepoFamily, config: RdcConfig): string | undefined {
  if (!placement) return undefined;
  if ('machine' in placement) return placement.machine;
  return config.state?.datastores?.[placement.datastore]?.attachedTo;
}

/** {@link refOfId} for a command as it was typed. */
export function refOfIdIn(
  ref: string,
  config: RdcConfig | null | undefined,
  commandPath?: string
): string {
  const given = idOf(ref);
  if (!given || !config || meansDisk(given, config, commandPath)) return ref;
  return refOfId(ref, config.resources?.repositories, commandPath);
}

/** The refusal of an id that is not the id of exactly one app of this config; undefined for a name. */
export function unknownIdRefusal(name: string, families: Families): Error | undefined {
  if (!isIdRef(name)) return undefined;
  const entries = entriesOf(families, name);
  if (entries.length > 1) {
    if (areNamesHidden()) return notFound(`More than one entry of this config has the id ${name}.`);
    const names = entries.map((entry) => `${entry.name}:${entry.tag}`).join(', ');
    return notFound(
      `More than one entry of this config has the id ${name}: ${names}. Use the name.`
    );
  }
  return notFound(`This config does not know the id ${name}.`, {
    details: [
      'The apps of a machine with their names: rdc repo list -m <machine>',
      'The deleted ones that this config still has: rdc repo admin archive list',
    ],
  });
}
