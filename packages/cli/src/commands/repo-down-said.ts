/** What a stop says at its end: whether the machine starts the app again by itself. */

import { t } from '../i18n/index.js';
import { outputService } from '../services/core/output.js';
import type { OrderNotNoted } from '../services/repo/deleted-contract.js';
import { objectsIn } from '../services/repo/deleted-week.js';
import { sayOrderNotNoted } from '../services/repo/open-moves.js';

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

/** The order of a person that the machine could not write down, as a warning and for the answer. */
export interface OrderLost {
  orderNotNoted?: { text: string; commands: string[] };
}

export async function warnOfOrderNotNoted(
  said: OrderNotNoted | undefined,
  machine: string
): Promise<OrderLost> {
  if (!said) return {};
  const orderNotNoted = await sayOrderNotNoted(said, machine);
  outputService.warn(orderNotNoted.text);
  return { orderNotNoted };
}

/** The line of it that a stop of one app prints. It comes before the stop, so a stop that fails has it too. */
export function readOrderNotNoted(stdout: string | undefined): OrderNotNoted | undefined {
  for (const { order_not_noted: said } of objectsIn(stdout)) {
    if (typeof said === 'object' && said !== null && 'cut' in said) return said as OrderNotNoted;
  }
  return undefined;
}
