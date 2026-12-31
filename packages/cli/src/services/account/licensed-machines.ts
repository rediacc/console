/**
 * The machines a plan covers, as the CLI shows and changes them (PLAN-license-machines.md). The account server judges
 * every case; the CLI prints its answer with the machine's own name, and nothing here can refuse work by itself.
 */

import {
  NEW_MACHINE_FREE_DAYS,
  REMOVED_MACHINE_RETURN_DAYS,
  REMOVED_MACHINE_UNDO_HOURS,
} from '@rediacc/shared/subscription';
import { t } from '../../i18n/index.js';
import { isAgentEnvironment } from '../../utils/agent-guard.js';
import { expectedAccountServerOrigin } from '../backup/backup-store-universe.js';
import { rdcCommand } from '../config/config-name.js';
import { configService } from '../config/config-resources.js';
import { outputService } from '../core/output.js';
import { accountServerFetch } from './account-client.js';
import { currentExecutorPrincipal } from './executor-principal.js';
import { machineCodesOf, otherNamesOf } from './machine-codes.js';
import {
  type MachinesOverPlan,
  machineTime,
  overPlanNotice,
  type PlanMachines,
  shortCode,
} from './machine-view.js';
import { getSubscriptionTokenState } from './subscription-auth.js';

const LICENSES = '/account/api/v1/licenses';

/**
 * The portal page where licenses are added, under the account server's public address (inside the hosted executor the
 * config names an internal host). With no public address known, the page's path alone: a dead link helps nobody.
 */
const plansUrl = (): string => `${expectedAccountServerOrigin() ?? ''}/account/subscription`;

/** The text of a refusal of the machine rule, with the machine's name, or null for any other code. */
export function machineRefusal(
  code: string | undefined,
  details: Record<string, unknown> | undefined,
  machineName: string
): string | null {
  const url = typeof details?.addLicensesUrl === 'string' ? details.addLicensesUrl : plansUrl();
  const numbers = { counted: details?.counted, covered: details?.covered, url };
  const from = machineTime(details?.from);
  switch (code) {
    case 'NEW_MACHINES_REACHED':
      return t('errors.license.newMachinesReached', {
        count: details?.newMachines,
        days: NEW_MACHINE_FREE_DAYS,
        from,
        url,
      });
    case 'MACHINE_OVER_PLAN':
      return t('errors.license.machineOverPlan', { name: machineName, ...numbers });
    case 'ACCOUNT_OVER_PLAN':
      return t('errors.license.accountOverPlan', { from, ...numbers });
    case 'MACHINE_REMOVED':
      return t('errors.license.machineRemoved', {
        name: machineName,
        removed: machineTime(details?.removedAt),
        undo: machineTime(details?.undoUntil),
        from,
      });
    default:
      return null;
  }
}

/** The notice of an issuance that went through while the subscription is over its machines. */
export function warnOverPlan(over: MachinesOverPlan | undefined): void {
  if (over) outputService.warn(overPlanNotice(over, plansUrl()));
}

/** Rethrow a refusal of the machine rule in the CLI's words; every other error as it is. */
export function rethrowForMachine(error: unknown, machineName: string): never {
  const { code, details } = error as { code?: string; details?: Record<string, unknown> };
  const text = machineRefusal(code, details, machineName);
  if (error instanceof Error && text) error.message = text;
  throw error;
}

/** Marks a request the CLI makes for an AI agent: what the agent adds is its own to give back, not the person's. */
export function agentMark(): { agent?: true } {
  const principal = currentExecutorPrincipal();
  return (principal ? principal.agent : isAgentEnvironment()) ? { agent: true } : {};
}

export function readPlanMachines(): Promise<PlanMachines> {
  return accountServerFetch<{ machines: PlanMachines }>(`${LICENSES}/status`).then(
    (status) => status.machines
  );
}

function changeMachine(
  code: string,
  action: 'remove' | 'undo-removal' | 'extra',
  body: Record<string, unknown> = {}
): Promise<PlanMachines> {
  return accountServerFetch<PlanMachines>(
    `${LICENSES}/machines/${encodeURIComponent(code)}/${action}`,
    { method: 'POST', body: { ...body, ...agentMark() } }
  );
}

export const removePlanMachine = (code: string): Promise<PlanMachines> =>
  changeMachine(code, 'remove');
export const undoMachineRemoval = (code: string): Promise<PlanMachines> =>
  changeMachine(code, 'undo-removal');
export const chooseExtraMachine = (code: string, extra: boolean): Promise<PlanMachines> =>
  changeMachine(code, 'extra', { extra });

/**
 * Ask whether an app may move to a machine, before its first byte is copied. Only the server's refusal stops the move:
 * when the server does not answer, the license decides after the copy as it does for any new work.
 */
export async function assertMayMoveTo(
  machineName: string,
  code: string,
  repositoryGuid: string
): Promise<void> {
  try {
    await accountServerFetch(
      `${LICENSES}/machines/${encodeURIComponent(code)}/new-work?repository=${repositoryGuid}`
    );
  } catch (error) {
    const { code: refusal, details } = error as {
      code?: string;
      details?: Record<string, unknown>;
    };
    if (machineRefusal(refusal, details, machineName)) rethrowForMachine(error, machineName);
  }
}

/**
 * Ask whether an image copied from `sourceGuid` comes back as own data, before its first byte is sent. False: the
 * account does not know its origin, so its licence is new work, and the refusal that work would get is thrown here.
 * Undefined when the server does not answer.
 */
export async function askOwnData(
  machineName: string,
  code: string,
  sourceGuid: string
): Promise<boolean | undefined> {
  try {
    const answer = await accountServerFetch<{ ownData?: boolean }>(
      `${LICENSES}/machines/${encodeURIComponent(code)}/new-work?repository=${sourceGuid}&restore=1`
    );
    return answer.ownData;
  } catch (error) {
    const { code: refusal, details } = error as {
      code?: string;
      details?: Record<string, unknown>;
    };
    if (machineRefusal(refusal, details, machineName)) rethrowForMachine(error, machineName);
    return undefined;
  }
}

/** What stays to be said about a machine that left the settings but not the plan. */
function placeKept(name: string, error: unknown): string {
  const { code } = error as { code?: string };
  return code === 'MACHINE_ADMIN_REQUIRED'
    ? t('commands.machine.remove.placeNeedsAdmin', { name, url: plansUrl() })
    : t('commands.machine.remove.placeKept', {
        name,
        reason: error instanceof Error ? error.message : String(error),
        url: plansUrl(),
      });
}

/**
 * Free a machine's place in the plan, under every code it had.
 * Its removal here is done already, so a failure warns and never throws.
 */
async function freePlanPlace(name: string, codes: readonly string[]): Promise<void> {
  if (getSubscriptionTokenState().kind !== 'ready') return;
  for (const code of new Set(codes)) {
    try {
      const { machines } = await removePlanMachine(code);
      const machine = machines.find((m) => m.machineId === code);
      outputService.info(
        t('commands.machine.remove.placeFreed', {
          name,
          undo: machineTime(machine?.undoUntil),
          command: rdcCommand(`plan machines undo ${shortCode(code)}`),
        })
      );
    } catch (error) {
      // Only the route's own 404 (it carries a code) says the plan never counted this code.
      const failure = error as { status?: number; code?: string };
      if (failure.status === 404 && failure.code) continue;
      outputService.warn(placeKept(name, error));
    }
  }
}

/** What removing a machine means for the plan, for the question before it. */
export const removalNote = (): string =>
  t('commands.machine.remove.placeNote', {
    days: REMOVED_MACHINE_RETURN_DAYS,
    hours: REMOVED_MACHINE_UNDO_HOURS,
  });

const placeStays = (name: string, others: readonly string[]): string =>
  t('commands.machine.remove.placeStays', { name, others: others.join(', ') });

/** The same note for a name of the config: the server keeps its place while the config has it under another name. */
export async function removalNoteFor(name: string): Promise<string> {
  const others = await otherNamesOf(name);
  return others.length > 0 ? placeStays(name, others) : removalNote();
}

/**
 * Take a machine out of the settings and off the plan. Its codes and its other names are read first, since they leave with it. With
 * `liveCode` the server itself is gone, so its place is free under every name.
 */
export async function removeMachineAndPlace(name: string, liveCode?: string): Promise<void> {
  const codes = await machineCodesOf(name);
  const others = liveCode === undefined ? await otherNamesOf(name) : [];
  await configService.removeMachine(name);
  if (others.length > 0) {
    outputService.info(placeStays(name, others));
    return;
  }
  await freePlanPlace(name, liveCode ? [...codes, liveCode] : codes);
}
