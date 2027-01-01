/** Which files of a repository tell how its program is installed with Docker. */

const TEXT = /\.(?:md|mdx|ya?ml)$/i;
const ABOUT_DOCKER = /docker|compose/i;
const README = /^readme(?:\.md)?$/i;
/** Places of examples for something else than the program itself. */
const ASIDE =
  /(?:^|\/)(?:node_modules|vendor|tests?|__tests__|\.devcontainer|\.github|(?:developers?|dev|contribut\w*)(?:-\w+)?)(?:\/|$)/i;
const MAX_DEPTH = 6;
const MAX_PATH = 200;

export const MAX_PROJECT_FILES = 8;
const OTHER_RANK = 2000;

const depthOf = (path: string): number => path.split('/').length;

/** At most eight paths: the README at the top first, then what lies nearest to it. */
export function projectFiles(paths: readonly string[]): string[] {
  const isRead = (path: string): boolean =>
    path.length <= MAX_PATH &&
    depthOf(path) <= MAX_DEPTH &&
    !ASIDE.test(path) &&
    (README.test(path) || (TEXT.test(path) && ABOUT_DOCKER.test(path)));
  // The README first, then the files with which a program is run, then the rest.
  const rank = (path: string): number =>
    README.test(path) ? 0 : (sampleRank(path) ?? OTHER_RANK + depthOf(path));
  return paths
    .filter(isRead)
    .sort((one, other) => rank(one) - rank(other) || one.localeCompare(other, 'en'))
    .slice(0, MAX_PROJECT_FILES);
}

export interface SampleFile {
  file: string;
  /** The file with the example of the settings, beside a compose file. */
  settings?: string;
}

/** The form in which the summary for the person names a file. */
const PLAIN_PATH = /^[\w./-]{1,120}$/;
const COMPOSE = /^(?:docker-)?compose(?:[._-][\w.-]*)?\.ya?ml$/i;
const WHOLE_NAME = /^(?:docker-)?compose\.ya?ml$/i;
/** Compose files with which the makers build and test, not run. One named `override` is taken: compose joins it by itself. */
const FOR_MAKERS = /[._-](?:build|ci|debug|dev|devel|development|local|tests?|testing)[._-]/i;
const SETTINGS = /^(?:\.?env[._-](?:dist|example|sample|template)|(?:example|sample)\.env|\.env)$/i;
const GUIDE = /(?:docker|compose|container|install)[\w.-]*\.mdx?$/i;
export const MAX_SAMPLE_FILES = 4;

const lastOf = (path: string): string => path.split('/').at(-1) ?? '';
const folderOf = (path: string): string => path.slice(0, path.length - lastOf(path).length);

/** Compose files first, then the README at the top, then the guides about installing; undefined for every other file. */
function sampleRank(path: string): number | undefined {
  const name = lastOf(path);
  if (COMPOSE.test(name))
    return FOR_MAKERS.test(name) ? undefined : 10 * depthOf(path) + (WHOLE_NAME.test(name) ? 0 : 1);
  if (README.test(path)) return 1000;
  return GUIDE.test(name) ? 1000 + depthOf(path) : undefined;
}

/** At most four files that can show how the makers run their program, the likeliest first. */
export function sampleFiles(paths: readonly string[]): SampleFile[] {
  const plain = paths.filter(
    (path) =>
      PLAIN_PATH.test(path) &&
      !path.includes('..') &&
      !ASIDE.test(path) &&
      depthOf(path) <= MAX_DEPTH
  );
  const ranked = plain
    .map((file) => ({ file, rank: sampleRank(file) }))
    .filter((one): one is { file: string; rank: number } => one.rank !== undefined)
    .sort(
      (one, other) =>
        one.rank - other.rank ||
        one.file.length - other.file.length ||
        one.file.localeCompare(other.file, 'en')
    );
  return ranked.slice(0, MAX_SAMPLE_FILES).map(({ file }) => {
    const beside = COMPOSE.test(lastOf(file))
      ? plain
          .filter((path) => folderOf(path) === folderOf(file) && SETTINGS.test(lastOf(path)))
          .sort((one, other) => other.length - one.length)[0]
      : undefined;
    return { file, ...(beside ? { settings: beside } : {}) };
  });
}
