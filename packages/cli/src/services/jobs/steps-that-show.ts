/**
 * Steps that only show something: they print what a job found out, and change neither the config nor a machine. They belong to
 * the command that asked, so the finished-while-away notice of another command never runs one. `rdc job wait <id>` does.
 *
 * A step comes onto this list when its handler and all that it calls have been read. Whatever is not on it counts as work.
 */

import { type Scalar, stepNameOf } from './steps-support.js';
import type { TicketStep } from './ticket-store.js';

type Params = Record<string, Scalar>;

const ALWAYS = (): boolean => true;

const ONLY_SHOWS: ReadonlyMap<string, (params: Params) => boolean> = new Map([
  // With --sync-certs it also fetches certificates.
  ['renderMachineStatus', ({ syncCerts }: Params) => syncCerts !== true],
  ['renderMachineHealth', ALWAYS],
  ['renderGpuList', ALWAYS],
  ['renderDatastoreStatus', ALWAYS],
  ['renderAutostartList', ALWAYS],
  ['warnWhatStaysDown', ALWAYS],
  ['renderExactBrowse', ALWAYS],
  ['renderRepoList', ALWAYS],
  ['renderRepoLog', ALWAYS],
  ['renderRepoDiff', ALWAYS],
  ['printRepoCat', ALWAYS],
  ['printRepoStatus', ALWAYS],
  ['printRepoHealth', ALWAYS],
  ['renderBackupStatus', ALWAYS],
  ['renderBackupList', ALWAYS],
  ['renderBackupBrowse', ALWAYS],
]);

export function onlyShows(step: TicketStep): boolean {
  return ONLY_SHOWS.get(stepNameOf(step.name))?.(step.params ?? {}) ?? false;
}

/** The names on the list, for the test that keeps it in step with the registry. */
export const showingSteps = (): string[] => [...ONLY_SHOWS.keys()];
