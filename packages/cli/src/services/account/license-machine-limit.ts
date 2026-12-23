/**
 * The machine limits as the CLI prints them (operator rulings 2026-12-21): the notice of a renewal that went over the
 * plan's machine limit, and the refusal of a machine past the monthly limit of different machines. The server judges
 * both; the CLI only shows what comes back, so nothing here can refuse work.
 */
import { MACHINE_AUTO_RELEASE_HOURS } from '@rediacc/shared/subscription';
import { t } from '../../i18n/index.js';
import { expectedAccountServerOrigin } from '../backup/backup-store-universe.js';
import { outputService } from '../core/output.js';

/** The refusal code of a machine not yet counted this month once the monthly limit is full. */
export const MONTHLY_MACHINES_REACHED = 'MONTHLY_MACHINES_REACHED';

/** The `overLimit` block of a batch response whose proven renewal went over the machine limit. */
export interface MachineOverLimit {
  machineId: string;
  activeMachines: number;
  maxMachines: number;
}

/**
 * The portal page where licenses are added, under the account server's public address (inside the hosted executor the
 * config names an internal host). With no public address known, the page's path alone: a dead link helps nobody.
 */
function addLicensesUrl(): string {
  return `${expectedAccountServerOrigin() ?? ''}/account/subscription`;
}

/** The over-limit notice line; nothing when the response carries no block. */
export function warnMachineOverLimit(overLimit: MachineOverLimit | undefined): void {
  if (!overLimit) return;
  outputService.warn(
    t('warnings.machinesOverLimitNotice', {
      active: overLimit.activeMachines,
      max: overLimit.maxMachines,
      slotHoldHours: MACHINE_AUTO_RELEASE_HOURS,
      url: addLicensesUrl(),
    })
  );
}

/**
 * The refusal text of a machine past the monthly limit, from the refusal's details, or null for any other code. The
 * server's own message is replaced rather than extended: it carries no figures for the limit or the reset.
 */
export function monthlyMachinesRefusal(
  code: string | undefined,
  details: Record<string, unknown> | undefined
): string | null {
  if (code !== MONTHLY_MACHINES_REACHED) return null;
  const url =
    typeof details?.addLicensesUrl === 'string' && details.addLicensesUrl
      ? details.addLicensesUrl
      : addLicensesUrl();
  return t('errors.subscription.monthlyMachineLimit', {
    used: typeof details?.count === 'number' ? details.count : '?',
    max: typeof details?.limit === 'number' ? details.limit : '?',
    url,
  });
}
