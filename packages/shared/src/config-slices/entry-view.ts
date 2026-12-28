/**
 * A document of the settings, repository by repository: what each of them is, and the words and values that the merge of two
 * writers is made of (entries.ts has the rules).
 */

import { type Merge3Result, merge3, resolve } from '../config-schema/merge3.js';
import { archiveKeyOf } from './archive.js';

export interface Json {
  [key: string]: unknown;
}

/** Three states of the settings, as wire sections. None of them is mutated. */
export interface Versions {
  /** What the writer read. */
  read: Json;
  /** What the writer ended with. */
  mine: Json;
  /** The newest settings. */
  newest: Json;
}

/**
 * What happens where the writer and somebody else changed one field in different ways: a run that answers late is refused
 * (`refuse`), a person's own command keeps its value and says so (`mine`).
 */
export type OnConflict = 'refuse' | 'mine';

/** The settings moved on in a way a change cannot be merged into. Nothing of the change was saved. */
export class LateResultRefusedError extends Error {
  constructor(
    /** What the settings call it: an app (`mail:latest`) or a part of the config. */
    readonly subject: string,
    /** The fields the writer wanted to write there. */
    readonly fields: readonly string[] = [],
    /** Everything the change wanted to note, in words: names and places, never a key or a secret. */
    readonly wanted: readonly string[] = [],
    /** The whole sentence, where it is not that the settings were changed. */
    readonly sentence?: string
  ) {
    super(
      sentence ??
        `The settings of "${subject}" were changed while this command ran, so its result was not saved${
          fields.length > 0 ? `: ${fields.join(', ')}` : ''
        }.${wanted.length > 0 ? ` The settings do not say this: ${wanted.join('; ')}.` : ''} Look at "${subject}" in the settings, and run the command again if the note is still needed.`
    );
    this.name = 'LateResultRefusedError';
  }
}

export const refuse = (subject: string, fields?: readonly string[]): never => {
  throw new LateResultRefusedError(subject, fields);
};

// ---------------------------------------------------------------------------------------------------------------------
// Values

export function isPlainObject(value: unknown): value is Json {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export const objectOr = (value: unknown): Json => (isPlainObject(value) ? value : {});

/** A value's JSON with sorted object keys: a document rebuilt in another key order is no change. */
export const canonical = (value: unknown): string =>
  JSON.stringify(value, (_key, inner: unknown) =>
    isPlainObject(inner)
      ? Object.fromEntries(
          Object.keys(inner)
            .sort((a, b) => (a < b ? -1 : 1))
            .map((key) => [key, inner[key]])
        )
      : inner
  );

export const isSame = (a: unknown, b: unknown): boolean => canonical(a) === canonical(b);

export const union = <T>(...lists: Iterable<T>[]): T[] => [
  ...new Set(lists.flatMap((list) => [...list])),
];

/** The keys of `after` that differ from `before`, for a sentence. */
export const changedKeys = (before: unknown, after: unknown): string[] => {
  const [a, b] = [objectOr(before), objectOr(after)];
  return union(Object.keys(a), Object.keys(b)).filter((key) => !isSame(a[key], b[key]));
};

/** A merge with the writer's own value wherever two values contradict each other. */
export const withMine = (result: Merge3Result): unknown =>
  resolve(result, Object.fromEntries(result.conflicts.map(({ pointer }) => [pointer, 'local'])));

/** The first segment of a pointer into an entry: the field it lies in. */
export const fieldOf = (pointer: string): string => pointer.split('/')[1] ?? '';

// ---------------------------------------------------------------------------------------------------------------------
// One document, by repository

export const REPOSITORIES = 'repositories';
export const ARCHIVE = 'deletedRepositories';
export const STATE = 'state';
export const RUNTIMES = 'repos';

export const guidOf = (entry: unknown): unknown => objectOr(entry).repositoryGuid;

/** A disk key as something to compare, or undefined where there is none. */
export const keyOf = (entry: unknown): string | undefined => {
  const key = objectOr(entry).credential;
  return key === undefined || key === null || key === '' ? undefined : canonical(key);
};

/** A live repository: its name, its record, its runtime and where its family lies. */
export interface Live {
  name: string;
  tag: string;
  entry: Json;
  runtime: unknown;
  placement: unknown;
}

/** A runtime under a name that no repository has. */
export interface Loose {
  name: string;
  tag: string;
  runtime: unknown;
}

export interface View {
  families: Json;
  live: Map<string, Live>;
  loose: Map<string, Loose>;
  records: Map<string, Json>;
}

export const placeOf = ({ name, tag }: { name: string; tag: string }): string => `${name}:${tag}`;

export const familiesOf = (sections: Json): Json => objectOr(sections[REPOSITORIES]);
export const runtimesOf = (sections: Json): Json => objectOr(objectOr(sections[STATE])[RUNTIMES]);
export const tagsOf = (family: unknown): Json => objectOr(objectOr(family).tags);
export const recordsOf = (sections: Json): Json[] => {
  const records = sections[ARCHIVE];
  return Array.isArray(records) ? records.filter(isPlainObject) : [];
};
export const recordKey = (record: Json): string =>
  archiveKeyOf({
    repositoryGuid: String(record.repositoryGuid),
    deletedAt: String(record.deletedAt),
  });

/** The GUIDs that stand under two names in one of these documents. An older rdc could leave such a pair. */
export function doubledGuids(...documents: readonly Json[]): ReadonlySet<string> {
  return new Set(
    documents.flatMap((sections) => {
      const guids = Object.values(familiesOf(sections)).flatMap((family) =>
        Object.values(tagsOf(family)).map((entry) => String(guidOf(entry)))
      );
      return guids.filter((guid, i) => guids.indexOf(guid) !== i);
    })
  );
}

/** What a live repository goes by: its GUID, and for a doubled one its name as well, in every document alike. */
export const idOf = (guid: string, place: string, doubled: ReadonlySet<string>): string =>
  doubled.has(guid) ? `${guid} ${place}` : guid;

export function viewOf(sections: Json, doubled: ReadonlySet<string>): View {
  const runtimes = runtimesOf(sections);
  const live = new Map<string, Live>();
  const loose = new Map<string, Loose>();
  for (const [name, tags] of Object.entries(runtimes)) {
    for (const [tag, runtime] of Object.entries(objectOr(tags))) {
      loose.set(placeOf({ name, tag }), { name, tag, runtime });
    }
  }
  for (const [name, family] of Object.entries(familiesOf(sections))) {
    const { placement } = objectOr(family);
    for (const [tag, entry] of Object.entries(tagsOf(family))) {
      const place = placeOf({ name, tag });
      const runtime = loose.get(place)?.runtime;
      live.set(idOf(String(guidOf(entry)), place, doubled), {
        ...{ name, tag, entry: objectOr(entry), runtime, placement },
      });
      loose.delete(place);
    }
  }
  const records = new Map(recordsOf(sections).map((record) => [recordKey(record), record]));
  return { families: familiesOf(sections), live, loose, records };
}

/** The merge under way. */
export interface Merge {
  read: View;
  mine: View;
  newest: View;
  onConflict: OnConflict;
  doubled: ReadonlySet<string>;
  leftOut: Set<string>;
  stayed: { from: string; to: string }[];
  kept: string[];
}

/** One value both sides may have changed, field by field. `at` is its pointer in the settings. */
export function mergeFields(
  merge: Merge,
  subject: string,
  at: string,
  [read, mine, newest]: readonly [unknown, unknown, unknown]
): unknown {
  const result = merge3(read, mine, newest);
  if (result.conflicts.length > 0 && merge.onConflict === 'refuse') {
    refuse(subject, union(result.conflicts.map(({ pointer }) => fieldOf(pointer))));
  }
  merge.kept.push(...result.conflicts.map(({ pointer }) => `${at}${pointer}`));
  return withMine(result);
}
