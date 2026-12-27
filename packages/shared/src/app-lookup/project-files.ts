/** Which files of a repository tell how its program is installed with Docker. */

const TEXT = /\.(?:md|mdx|ya?ml)$/i;
const ABOUT_DOCKER = /docker|compose/i;
const README = /^readme(?:\.md)?$/i;
/** Places of examples for something else than the program itself. */
const ASIDE = /(?:^|\/)(?:node_modules|vendor|tests?|__tests__|\.devcontainer|\.github)(?:\/|$)/i;
const MAX_DEPTH = 6;
const MAX_PATH = 200;

export const MAX_PROJECT_FILES = 8;

const depthOf = (path: string): number => path.split('/').length;

/** At most eight paths: the README at the top first, then what lies nearest to it. */
export function projectFiles(paths: readonly string[]): string[] {
  const isRead = (path: string): boolean =>
    path.length <= MAX_PATH &&
    depthOf(path) <= MAX_DEPTH &&
    !ASIDE.test(path) &&
    (README.test(path) || (TEXT.test(path) && ABOUT_DOCKER.test(path)));
  const rank = (path: string): number => (README.test(path) ? 0 : depthOf(path));
  return paths
    .filter(isRead)
    .sort((one, other) => rank(one) - rank(other) || one.localeCompare(other, 'en'))
    .slice(0, MAX_PROJECT_FILES);
}
