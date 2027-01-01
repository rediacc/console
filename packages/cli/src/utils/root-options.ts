import type { Command } from 'commander';
import { currentRequestContext } from '../services/core/request-context.js';

const CONFIRMED_WORD = '--yes';

/** The global options that a dispatch sets, in front of the command path. */
export const leadWords = (confirmed: boolean): string[] => [
  '--output',
  'json',
  ...(confirmed ? [CONFIRMED_WORD] : []),
];

/** The options that {@link leadWords} put in front of a call. A word behind them is none. */
export const rootOptionsIn = (argv: readonly string[]): Record<string, unknown> => ({
  output: 'json',
  ...(argv[leadWords(false).length] === CONFIRMED_WORD ? { yes: true } : {}),
});

/**
 * The global options of a run. In a terminal they are what the person typed. A call that the executor serves has the ones
 * its dispatch set and no other, whatever its words are: they are put back here, before the root hook reads the first one.
 */
export function rootOptionsOf(root: Command): ReturnType<Command['opts']> {
  const request = currentRequestContext();
  if (request) {
    for (const option of root.options) {
      const name = option.attributeName();
      const given = request.rootOptions?.[name];
      if (given === undefined) {
        root.setOptionValueWithSource(name, option.defaultValue, 'default');
      } else {
        root.setOptionValueWithSource(name, given, 'cli');
      }
    }
  }
  return root.opts();
}
