/** Whether a command may end with its reader (closed-output.ts), told from the generated contract. */

import type { ContractCommand } from '@rediacc/shared/cli-contract';
import type { Command } from 'commander';
import { isReadOnlyCommand } from '../serve/policy.js';
import type { OutputUse } from './closed-output.js';

/** Whether this run sets one of `names` (long option names without dashes) itself. */
function sets(command: Command, names: readonly string[]): boolean {
  return command.options.some((option) => {
    if (!names.includes(option.long?.replace(/^--/, '') ?? '')) return false;
    const source = command.getOptionValueSource(option.attributeName());
    return source !== undefined && source !== 'default';
  });
}

/**
 * `reads` only where the contract says so: a command annotated as a read, or one that changes nothing and never returns
 * on its own (`config audit tail`). An option that raises the level of the run (`--sync-certs`), a job started in the
 * background and a command the contract does not know all count as a change.
 */
export function outputUseOf(
  entry: ContractCommand | undefined,
  command: Command,
  background: boolean
): OutputUse {
  if (!entry || background) return 'changes';
  if (!isReadOnlyCommand(entry) && !(entry.severity === 'none' && entry.interactive)) {
    return 'changes';
  }
  const raised = entry.reversibility?.optionLevels ?? [];
  return raised.some((level) => sets(command, level.options)) ? 'changes' : 'reads';
}
