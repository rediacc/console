/**
 * An `rdc` command sent into a container (operator ruling of 2026-12-23). `repo exec` runs its command
 * inside a container of the repository, where the CLI is not installed; the model used it for commands the
 * chat has no tool for and then told the user that they had run (scenarios q140 and W26). The call is
 * refused before policy, so no approval card asks for something that cannot work.
 */

import type { GuardCall, GuardStop } from './pipeline.js';

/** The code of a `repo exec` whose command is the CLI itself; nothing ran. */
export const CLI_IN_CONTAINER = 'CLI_IN_CONTAINER';

/** `rdc` where a shell looks for a program: at the start, after an operator, or behind sudo, env or a shell's -c. */
const RUNS_RDC =
  /(?:^|[;&|(\n]|\$\(|`|-c\s+["']?)\s*(?:(?:sudo|exec|env|time|nohup|\w+=\S*)\s+)*(?:\S*\/)?rdc(?:\s+([^;&|)\n`"']*)|$)/;

const textOf = (value: unknown): string =>
  [value]
    .flat()
    .filter((part): part is string => typeof part === 'string')
    .join(' ');

export function cliInContainerStop({ entry, command }: GuardCall): GuardStop | null {
  if (entry.pathKey !== 'repo exec') return null;
  const found = RUNS_RDC.exec(textOf(command.params.cmd ?? command.positionals.cmd));
  if (!found) return null;
  const line = `rdc ${(found[1] ?? '').trim()}`.trim();
  return {
    verdict: 'refused',
    code: CLI_IN_CONTAINER,
    reason: `Nothing ran: rdc is not installed inside a container. Call the tool for this command if you have one. If not, tell the user that you cannot run it, and give this line for their terminal: ${line}`,
  };
}
