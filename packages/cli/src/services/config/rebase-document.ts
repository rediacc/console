/**
 * One process's edit of a config on the config as it is now: the file inside its lock, or the server's copy after a conflict.
 *
 * The repositories go by what an entry is (shared `mergeEntries`, the same rules as for a run that answers late): a GUID,
 * never a name. Everything else merges leaf by leaf (`merge3`), so another writer's edit of another field survives. A leaf
 * both changed keeps this process's value, and one stderr line names the pointer and the version it overrode.
 */

import { merge3, type RdcConfig, resolve } from '@rediacc/shared/config-schema';
import {
  entriesInWords,
  LateResultRefusedError,
  type MergedEntries,
  mergeEntries,
} from '@rediacc/shared/config-slices';
import { t } from '../../i18n/index.js';
import { outputService } from '../core/output.js';
import { EntryTakenError } from './entry-taken.js';

type Bucket = Record<string, unknown>;

/** The three states of one config. */
export interface ConfigVersions {
  /** What this process read. */
  read: RdcConfig;
  /** What it made of it. */
  mine: RdcConfig;
  newest: RdcConfig;
}

/** A bucket without some of its parts, or none when nothing is left. */
function without(bucket: object | undefined, ...names: string[]): Bucket | undefined {
  const rest = Object.entries(bucket ?? {}).filter(([name]) => !names.includes(name));
  return rest.length > 0 ? Object.fromEntries(rest) : undefined;
}

/** The repositories of a document, their runtime and the archive, as wire sections. */
const entriesOf = ({ resources, state }: RdcConfig): Bucket => ({
  repositories: resources?.repositories,
  deletedRepositories: resources?.deletedRepositories,
  ...(state?.repos ? { state: { repos: state.repos } } : {}),
});

const otherPartsOf = (doc: RdcConfig): Bucket => ({
  ...doc,
  resources: without(doc.resources, 'repositories', 'deletedRepositories'),
  state: without(doc.state, 'repos'),
});

function withEntries(others: Bucket, { sections }: MergedEntries): RdcConfig {
  const { repositories, deletedRepositories, state } = sections as ReturnType<typeof entriesOf> & {
    state?: Bucket;
  };
  const known = (parts: Bucket): Bucket =>
    Object.fromEntries(Object.entries(parts).filter(([, value]) => value !== undefined));
  const resources = {
    ...(others.resources as Bucket),
    ...known({ repositories, deletedRepositories }),
  };
  const merged = { ...(others.state as Bucket), ...state };
  return {
    ...others,
    ...(Object.keys(resources).length > 0 ? { resources } : {}),
    ...(Object.keys(merged).length > 0 ? { state: merged } : {}),
  } as RdcConfig;
}

function mergedEntries({ read, mine, newest }: ConfigVersions): MergedEntries {
  const versions = { read: entriesOf(read), mine: entriesOf(mine), newest: entriesOf(newest) };
  try {
    return mergeEntries(versions, 'mine');
  } catch (error) {
    if (!(error instanceof LateResultRefusedError)) throw error;
    const { subject, fields } = error;
    throw new EntryTakenError(
      t('services.resourceState.entryChanged', {
        name: subject,
        fields: fields.length > 0 ? ` (${fields.join(', ')})` : '',
        wanted: entriesInWords(versions.read, versions.mine).join('; '),
      })
    );
  }
}

/** The document to write. Throws {@link EntryTakenError}, and then nothing is to be written. */
export function rebaseDocument(
  configName: string,
  versions: ConfigVersions,
  /** The version `newest` has, where the document does not say it itself. */
  version: number | undefined = versions.newest.version
): RdcConfig {
  const entries = mergedEntries(versions);
  const { read, mine, newest } = versions;
  const others = merge3(otherPartsOf(read), otherPartsOf(mine), otherPartsOf(newest));
  const pointers = others.conflicts.map(({ pointer }) => pointer);
  const kept = entries.kept.map((at) => (at.startsWith('/state/') ? at : `/resources${at}`));
  for (const pointer of [...pointers, ...kept]) {
    outputService.warn(
      t('commands.vault.mergeKeptLocal', {
        config: configName,
        pointer,
        version: version === undefined ? '?' : String(version),
      })
    );
  }
  if (entries.leftOut.length > 0) {
    const names = entries.leftOut.join(', ');
    outputService.warn(t('services.resourceState.notesLeftOut', { names }));
  }
  for (const names of entries.stayed) {
    outputService.warn(t('services.resourceState.nameTaken', names));
  }
  const choices = Object.fromEntries(pointers.map((pointer) => [pointer, 'local' as const]));
  return withEntries(resolve(others, choices) as Bucket, entries);
}
