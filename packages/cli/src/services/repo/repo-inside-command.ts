/**
 * Work that rdc does as root in the folder of a repository.
 *
 * The folder belongs to the repository, so a link in it can lead anywhere. `renet repository inside` runs the program in the sandbox of the repository, where such a link leads nowhere. Every program that rdc starts there as root goes through this one place.
 */

import { posix } from 'node:path';
import { shellQuote } from '../../utils/shell-quote.js';

/** The exit code of the command below when the engine on the machine does not have `repository inside`. */
export const ENGINE_TOO_OLD = 71;

/**
 * One shell command: `program` (its name and its arguments) as root, confined to `dir` (`<datastore>/mounts/<guid>`), and able to read the paths in `read`.
 *
 * An older engine answers a command it does not know with its help and exit 0, so it is asked first, for a flag only this command has.
 */
export function insideCommand(
  renetPath: string,
  dir: string,
  program: readonly string[],
  read: readonly string[] = []
): string {
  const renet = shellQuote(renetPath);
  const target = `--guid ${shellQuote(posix.basename(dir))} --datastore ${shellQuote(posix.dirname(posix.dirname(dir)))}`;
  const reads = read.map((path) => ` --read ${shellQuote(path)}`).join('');
  return (
    `${renet} repository inside --help </dev/null 2>&1 | grep -q -- '--read' || exit ${ENGINE_TOO_OLD}; ` +
    `sudo -n ${renet} repository inside ${target}${reads} -- ${program.map(shellQuote).join(' ')}`
  );
}
