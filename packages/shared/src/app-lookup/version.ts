/** The version of an image to install: the highest stable one of all its tags. */

/** Two to four numbers and nothing behind them. A longer number is a date or a build, never a version. */
const STABLE = /^v?(\d{1,4}(?:\.\d{1,4}){1,3})$/;
const LATEST = 'latest';

const numbersOf = (tag: string): number[] | undefined =>
  STABLE.exec(tag)?.[1].split('.').map(Number);

/** Above zero when `one` is the higher one; of `4.0` and `4.0.1` the fuller one names less that can change. */
function compare(one: readonly number[], other: readonly number[]): number {
  for (let at = 0; at < Math.max(one.length, other.length); at++) {
    const difference = (one[at] ?? -1) - (other[at] ?? -1);
    if (difference !== 0) return difference;
  }
  return 0;
}

export interface ChosenVersion {
  tag: string;
  /** The newest release of the project, when it is another version. */
  release?: string;
}

interface Version {
  tag: string;
  numbers: number[];
}

function highestOf(tags: readonly string[]): Version | undefined {
  let highest: Version | undefined;
  for (const tag of tags) {
    const numbers = numbersOf(tag);
    if (numbers && (!highest || compare(numbers, highest.numbers) > 0)) highest = { tag, numbers };
  }
  return highest;
}

/** The version among `tags`, which have to be all of them; `latest` only where there is no version. */
export function chooseVersion(tags: readonly string[], release = ''): ChosenVersion | undefined {
  const highest = highestOf(tags);
  if (!highest) return tags.includes(LATEST) ? { tag: LATEST } : undefined;
  const released = numbersOf(release);
  const isOther = released !== undefined && compare(released, highest.numbers) !== 0;
  return { tag: highest.tag, ...(isOther ? { release } : {}) };
}

/** A tag as Docker Hub lists it: what it means now, and since when. */
export interface ListedTag {
  name: string;
  digest?: string;
  /** Milliseconds since 1970. */
  updated: number;
}

/** A version with a word behind it, such as `1.7.7-apache`: another build of the same version. */
const BUILD = /^v?(\d{1,4}(?:\.\d{1,4}){1,3})-[a-z][\w.-]{0,60}$/i;
const NEAR_MS = 90 * 24 * 60 * 60 * 1000;

/** The version that the makers' own `latest` is, by its digest. The highest number of all tags can be years old. */
export function versionOfLatest(tags: readonly ListedTag[]): string | undefined {
  const latest = tags.find(({ name }) => name === LATEST);
  if (!latest) return undefined;
  const same = tags
    .filter(({ digest }) => digest !== undefined && digest === latest.digest)
    .map(({ name }) => name);
  const plain = highestOf(same);
  if (plain) return plain.tag;
  const builds = same
    .map((tag) => ({ tag, numbers: BUILD.exec(tag)?.[1].split('.').map(Number) }))
    .filter((one): one is Version => one.numbers !== undefined)
    .sort((one, other) => compare(other.numbers, one.numbers) || one.tag.length - other.tag.length);
  if (builds.length > 0) return builds[0].tag;
  // `latest` is no version here, a build of every day at times. A version of the same weeks is better.
  const near = tags.filter(({ updated }) => latest.updated - updated < NEAR_MS);
  return highestOf(near.map(({ name }) => name))?.tag ?? LATEST;
}

const RELEASE_OF = /^(.{1,60}?)[@/_-]v?(\d{1,4}(?:\.\d{1,4}){1,3})$/;
const plainWord = (text: string): string => text.toLowerCase().replaceAll(/[^a-z0-9]/g, '');

/** The version in the name of a release: `v1.2`, and `notes@1.2` of the project `notes`. Another part of a project is none. */
export function versionOfRelease(name: string, project: string): string | undefined {
  if (numbersOf(name)) return name;
  const [, of = '', version] = RELEASE_OF.exec(name) ?? [];
  return [plainWord(project), 'release', 'version'].includes(plainWord(of)) ? version : undefined;
}
