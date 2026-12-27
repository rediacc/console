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
