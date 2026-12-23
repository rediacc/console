/**
 * The one rule for what a command would destroy on the user's own disk, such as a file at the destination it was given:
 * nothing there is replaced or deleted without a word. A person is asked, with what would be lost; `--force` answers beforehand. `--yes` does not:
 * scripts and the MCP server pass it on every call, and a recovery bundle overwritten that way is gone.
 *
 * Asked before the command does its work, since the work can be long or, for a minted certificate, not repeatable.
 */

import { readdirSync, type Stats, statSync } from 'node:fs';
import { t } from '../i18n/index.js';
import { yesGiven } from '../services/core/request-context.js';
import { ValidationError } from './errors.js';

function statOf(target: string): Stats | undefined {
  try {
    return statSync(target);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined;
    throw error;
  }
}

/** Whether something at `target` would be lost: a file, or a directory that is not empty. */
function occupied(target: string): Stats | undefined {
  const stat = statOf(target);
  if (stat?.isDirectory() && readdirSync(target).length === 0) return undefined;
  return stat;
}

/**
 * Return when something the user has may be lost; throw `refusal` otherwise. Only a terminal is asked, and only a plain
 * yes there goes on.
 */
export async function askBeforeLoss(
  question: string,
  refusal: string,
  options: { force?: boolean }
): Promise<void> {
  if (options.force) return;
  if (process.stdin.isTTY === true && !yesGiven()) {
    const { askConfirm } = await import('./prompt.js');
    if (await askConfirm(question)) return;
  }
  throw new ValidationError(refusal);
}

/** Return when `target` may be written: nothing is there, or its loss was agreed to (`askBeforeLoss`). */
export async function claimOutput(target: string, options: { force?: boolean }): Promise<void> {
  const found = options.force ? undefined : occupied(target);
  if (!found) return;
  const about = {
    path: target,
    modified: found.mtime.toISOString().slice(0, 16).replace('T', ' '),
  };
  await askBeforeLoss(
    t('errors.output.replaceQuestion', about),
    t('errors.output.exists', about),
    options
  );
}
