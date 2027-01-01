import type { ContractCommand } from '@rediacc/shared/cli-contract';

/** Commands whose stdout is a file, a protocol or the output of another program: every byte of it is what was asked for. */
const NOT_ITS_OWN_OUTPUT: ReadonlySet<string> = new Set([
  'completion',
  'mcp serve',
  'repo cat',
  'repo exec',
  'repo logs',
]);

/** Whether the command answers in its own words, so that what a program writes beside it is progress. */
export const answersItself = (entry: ContractCommand): boolean =>
  !entry.interactive && !NOT_ITS_OWN_OUTPUT.has(entry.pathKey);
