/** The account server's view of the machines, as `licenses/status` and `licenses/report` carry it. */
import type { PlanMachines } from '../machine-view.js';

type Machine = PlanMachines['machines'][number];

export function planMachine(machineId: string, over: Partial<Machine> = {}): Machine {
  return {
    machineId,
    label: null,
    state: 'covered',
    newUntil: null,
    lastSeenAt: '2026-12-20T08:00:00.000Z',
    licensedUntil: '2027-01-20T08:00:00.000Z',
    removedAt: null,
    undoUntil: null,
    returnsAt: null,
    ...over,
  };
}

export function planMachines(over: Partial<PlanMachines> = {}): PlanMachines {
  return {
    covered: 5,
    newAtOnce: 5,
    counted: 1,
    newMachines: 0,
    extra: 0,
    overSince: null,
    allWaitFrom: null,
    allWait: false,
    disputedAt: null,
    machines: [],
    ...over,
  };
}
