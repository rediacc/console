/**
 * `rdc plan machines`: the machines the plan covers, removing one, taking a removal back within its 24 hours, and
 * choosing which one counts as the extra one. The account server decides who may do what.
 */

import type { Command } from 'commander';
import { t } from '../i18n/index.js';
import {
  chooseExtraMachine,
  readPlanMachines,
  removalNote,
  removePlanMachine,
  undoMachineRemoval,
} from '../services/account/licensed-machines.js';
import { machineCodesOf, machineNamesByCode } from '../services/account/machine-codes.js';
import { machineTime, type PlanMachines, shortCode } from '../services/account/machine-view.js';
import { getSubscriptionTokenState } from '../services/account/subscription-auth.js';
import { outputService } from '../services/core/output.js';
import { getOutputFormat, handleError, ValidationError } from '../utils/errors.js';
import { askConfirm } from '../utils/prompt.js';
import { printTable } from './subscription-status-view.js';
import { unreadyTokenDiagnostic } from './subscription-token-guard.js';

type PlanMachine = PlanMachines['machines'][number];

const CODE_PREFIX = /^[a-f0-9]{8,64}$/i;

function assertLoggedIn(): void {
  const state = getSubscriptionTokenState();
  if (state.kind !== 'ready') throw new ValidationError(unreadyTokenDiagnostic(state));
}

/** A machine by its name in the settings, its label on the portal, or the first characters of its code. */
async function findMachine(ref: string): Promise<{ machine: PlanMachine; name: string }> {
  const { machines } = await readPlanMachines();
  const codes = await machineCodesOf(ref);
  const found = [
    machines.filter((m) => codes.includes(m.machineId)),
    machines.filter((m) => m.label === ref),
    CODE_PREFIX.test(ref) ? machines.filter((m) => m.machineId.startsWith(ref.toLowerCase())) : [],
  ].find((matches) => matches.length > 0);
  if (!found) throw new ValidationError(t('commands.plan.machines.notFound', { machine: ref }));
  // A reinstalled machine has several codes, the current one first; any other tie needs more characters.
  const current = codes.length > 0 ? found.find((m) => m.machineId === codes[0]) : undefined;
  if (found.length > 1 && !current) {
    throw new ValidationError(t('commands.plan.machines.ambiguous', { machine: ref }));
  }
  const machine = current ?? found[0];
  return {
    machine,
    name: codes.length > 0 ? ref : (machine.label ?? shortCode(machine.machineId)),
  };
}

function stateText(machine: PlanMachine, overSince: string | null): string {
  switch (machine.state) {
    case 'new':
      return t('commands.plan.machines.stateNew', { until: machineTime(machine.newUntil) });
    case 'covered':
      return t('commands.plan.machines.stateCovered');
    case 'extra':
      return t('commands.plan.machines.stateExtra', { since: machineTime(overSince) });
    case 'removed':
      if (Date.now() >= Date.parse(machine.returnsAt ?? '')) {
        return t('commands.plan.machines.stateRemovedAddable', {
          removed: machineTime(machine.removedAt),
        });
      }
      return t('commands.plan.machines.stateRemoved', {
        removed: machineTime(machine.removedAt),
        from: machineTime(machine.returnsAt),
      });
    case 'lapsed':
      return t('commands.plan.machines.stateLapsed', { since: machineTime(machine.licensedUntil) });
  }
}

/** The machines as a table, under the line with the numbers. */
export async function renderPlanMachines(view: PlanMachines): Promise<void> {
  outputService.report(
    t('commands.plan.status.machines', {
      counted: view.counted,
      covered: view.covered,
      new: view.newMachines,
    })
  );
  if (view.machines.length === 0) return;
  const names = await machineNamesByCode();
  printTable(
    view.machines.map((m) => ({
      machine: names.get(m.machineId) ?? m.label ?? shortCode(m.machineId),
      code: shortCode(m.machineId),
      lastSeen: machineTime(m.lastSeenAt),
      state: stateText(m, view.overSince),
    })),
    [
      { key: 'machine', header: t('commands.plan.status.colMachine') },
      { key: 'code', header: t('commands.plan.machines.colCode') },
      { key: 'lastSeen', header: t('commands.plan.status.colLastSeen') },
      { key: 'state', header: t('commands.plan.status.colState') },
    ]
  );
}

async function show(view: PlanMachines): Promise<void> {
  const format = getOutputFormat();
  if (format === 'table') await renderPlanMachines(view);
  else outputService.print(view, format);
}

async function removeOne(ref: string, yes: boolean): Promise<void> {
  assertLoggedIn();
  const { machine, name } = await findMachine(ref);
  if (
    !yes &&
    !(await askConfirm(`${t('commands.plan.machines.removeConfirm', { name })} ${removalNote()}`))
  ) {
    outputService.info(t('status.cancelled'));
    return;
  }
  await show(await removePlanMachine(machine.machineId));
}

const run =
  <A extends unknown[]>(action: (...args: A) => Promise<void>) =>
  async (...args: A): Promise<void> => {
    try {
      await action(...args);
    } catch (error) {
      handleError(error);
    }
  };

export function registerPlanMachinesCommands(plan: Command): void {
  const machines = plan
    .command('machines')
    .summary(t('commands.plan.machines.descriptionShort'))
    .description(t('commands.plan.machines.description'));

  machines
    .command('list')
    .summary(t('commands.plan.machines.list.descriptionShort'))
    .description(t('commands.plan.machines.list.description'))
    .action(
      run(async () => {
        assertLoggedIn();
        await show(await readPlanMachines());
      })
    );

  machines
    .command('remove')
    .argument('<machine>', t('commands.plan.machines.argMachine'))
    .summary(t('commands.plan.machines.remove.descriptionShort'))
    .description(t('commands.plan.machines.remove.description'))
    .option('-y, --yes', t('options.yes'))
    .action(run((ref: string, options: { yes?: boolean }) => removeOne(ref, options.yes === true)));

  machines
    .command('undo')
    .argument('<machine>', t('commands.plan.machines.argMachine'))
    .summary(t('commands.plan.machines.undo.descriptionShort'))
    .description(t('commands.plan.machines.undo.description'))
    .action(
      run(async (ref: string) => {
        assertLoggedIn();
        const { machine } = await findMachine(ref);
        await show(await undoMachineRemoval(machine.machineId));
      })
    );

  machines
    .command('extra')
    .argument('<machine>', t('commands.plan.machines.argMachine'))
    .summary(t('commands.plan.machines.extra.descriptionShort'))
    .description(t('commands.plan.machines.extra.description'))
    .option('--off', t('commands.plan.machines.extra.optionOff'))
    .action(
      run(async (ref: string, options: { off?: boolean }) => {
        assertLoggedIn();
        const { machine } = await findMachine(ref);
        await show(await chooseExtraMachine(machine.machineId, options.off !== true));
      })
    );
}
