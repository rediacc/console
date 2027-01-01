/** `machine infra set --public-ipv4 none` and `--public-ipv6 none`: a machine loses a public address, and never its last one. */

import { t } from '../../i18n/index.js';
import { outputService } from '../../services/core/output.js';
import { currentRequestContext, yesGiven } from '../../services/core/request-context.js';
import {
  addressesTaken,
  recordsOfTaken,
  type TakenAddress,
  type TakenRecords,
} from '../../services/provision/taken-address.js';
import type { InfraConfig } from '../../types/index.js';
import { isAiAsking } from '../../utils/ai-asking.js';
import { ValidationError } from '../../utils/errors.js';
import { askConfirm } from '../../utils/prompt.js';

const optionOf = ({ type }: TakenAddress): string =>
  type === 'A' ? '--public-ipv4' : '--public-ipv6';

/** Whether the records go too. A person sees them before. An AI never deletes one, and nobody does who cannot be asked and has not said yes. */
async function mayRemove({ found }: TakenRecords, machine: string): Promise<boolean> {
  if (found.length === 0 || isAiAsking()) return false;
  if (yesGiven()) return true;
  if (currentRequestContext() || process.stdin.isTTY !== true) return false;
  outputService.info(t('commands.machine.infra.set.recordsFound'));
  for (const { type, name, content } of found) {
    outputService.info(`  ${type} ${name} -> ${content}`);
  }
  return await askConfirm(t('commands.machine.infra.set.recordsQuestion', { name: machine }));
}

/** The records that stay, and how a person deletes them later: the settings do not know the address any more. */
function sayRecordsLeft(
  machine: string,
  { found, unread }: TakenRecords,
  taken: readonly TakenAddress[]
): void {
  if (unread) {
    const { reason, names } = unread;
    outputService.warn(
      t('commands.machine.infra.set.recordsUnread', { reason, names: names.join(', ') })
    );
  }
  for (const one of taken) {
    const records = found.filter(({ type }) => type === one.type).map(({ name }) => name);
    if (records.length === 0 && !unread) continue;
    if (records.length > 0) {
      outputService.warn(
        t('commands.machine.infra.set.recordsLeft', { ...one, names: records.join(', ') })
      );
    }
    outputService.info(
      t('commands.machine.infra.set.recordsCommand', {
        name: machine,
        option: optionOf(one),
        content: one.content,
      })
    );
  }
}

/**
 * Saves `change`, which takes one or more addresses away when an address in it is there and undefined. The records are read before the
 * settings are saved, and deleted after it: a save that fails has deleted nothing.
 */
export async function saveInfraChange(
  machine: string,
  before: InfraConfig,
  change: Partial<InfraConfig>,
  save: () => Promise<void>
): Promise<void> {
  const taken = addressesTaken(before, change);
  if (taken.length === 0) {
    await save();
    return;
  }
  const after = { ...before, ...change };
  if (!after.publicIPv4 && !after.publicIPv6) {
    throw new ValidationError(t('commands.machine.infra.set.lastAddress', { name: machine }));
  }

  const records = await recordsOfTaken(machine, before, taken);
  const isRemoved = await mayRemove(records, machine);
  await save();
  if (isRemoved) await records.remove();
  else sayRecordsLeft(machine, records, taken);

  if (records.isPublic) {
    outputService.info(t('commands.machine.infra.set.othersLeft', { name: machine }));
    if (!after.publicIPv4) {
      outputService.warn(t('commands.machine.infra.set.noIPv4', { name: machine }));
    }
  }
}
