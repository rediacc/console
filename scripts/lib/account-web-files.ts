import { submodulePath } from './submodule-presence.js';
import { trackedGlob } from './tracked-glob.js';

/**
 * The tracked files of the account portal's `web/src` matching `pattern`, as absolute paths.
 *
 * One call for every account gate that scans the portal source: SUBMODULE_PRESENCE_ROOT points at a mirror a control builds, not a repository, so the `fixture` switch has to travel with the root, and a gate that retypes it can forget it.
 */
export function accountWebFiles(
  pattern: string,
  webSrc: string,
  ignore: readonly string[]
): string[] {
  return trackedGlob(pattern, {
    root: submodulePath('private/account'),
    fixture: process.env.SUBMODULE_PRESENCE_ROOT !== undefined,
    cwd: webSrc,
    absolute: true,
    ignore: [...ignore],
  });
}
