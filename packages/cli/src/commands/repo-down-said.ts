/** What a stop says at its end: whether the machine starts the app again by itself. */

import { t } from '../i18n/index.js';
import { outputService } from '../services/core/output.js';
import { objectsIn } from '../services/repo/deleted-week.js';

/** The answer of the machine. Null when it cannot tell; undefined for a renet that does not say it. */
export function readAutostart(stdout: string | undefined): boolean | null | undefined {
  for (const { down_result: said } of objectsIn(stdout)) {
    if (typeof said !== 'object' || said === null || !('autostart' in said)) continue;
    const { autostart } = said;
    if (typeof autostart === 'boolean' || autostart === null) return autostart;
  }
  return undefined;
}

/** A stop holds only for minutes while autostart is on, and nothing else would tell. */
export function warnOfAutostart(
  { ref, machine }: { ref: string; machine: string },
  autostart: boolean | null | undefined
): void {
  if (autostart !== true) return;
  const command = `rdc repo admin autostart disable ${ref}`;
  outputService.warn(t('commands.repo.down.startsAgain', { ref, machine, command }));
}
