/**
 * The machines of a plan as the account server describes them, and how the CLI writes them down. Nothing here asks a
 * server or a machine.
 */

import { t } from '../../i18n/index.js';

type MachineState = 'new' | 'covered' | 'extra' | 'removed' | 'lapsed';

interface PlanMachine {
  machineId: string;
  label: string | null;
  state: MachineState;
  newUntil: string | null;
  lastSeenAt: string;
  licensedUntil: string;
  removedAt: string | null;
  undoUntil: string | null;
  returnsAt: string | null;
}

/** The account server's view of the machines (its `MachinesView`). */
export interface PlanMachines {
  covered: number;
  newAtOnce: number;
  counted: number;
  newMachines: number;
  extra: number;
  overSince: string | null;
  allWaitFrom: string | null;
  allWait: boolean;
  disputedAt: string | null;
  machines: PlanMachine[];
}

/** What an issuance adds while the subscription is over its machines. */
export interface MachinesOverPlan {
  counted: number;
  covered: number;
  allWaitFrom: string | null;
}

/** `2026-12-23 08:00 UTC`, or a dash. */
export const machineTime = (iso: unknown): string =>
  typeof iso === 'string' ? `${iso.slice(0, 16).replace('T', ' ')} UTC` : '-';

/** The first characters of a machine code, enough to name a machine that has no name here. */
export const shortCode = (code: string): string => code.slice(0, 12);

/** The notice while a subscription is over its machines; `url` is the page where licenses are added. */
export function overPlanNotice(over: MachinesOverPlan, url: string): string {
  const numbers = { counted: over.counted, covered: over.covered, url };
  return over.allWaitFrom === null
    ? t('warnings.machinesOverPlan', numbers)
    : t('warnings.machinesOverPlanFrom', { ...numbers, from: machineTime(over.allWaitFrom) });
}
