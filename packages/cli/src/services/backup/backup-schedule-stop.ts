/**
 * Who may stop scheduled backups. Taking a timer off a machine deletes nothing, and still it is the end of the backups of whatever that
 * timer covered, originals included, and nobody notices until the day a backup is needed. So a person reads what stops and agrees:
 *
 *   a person at a terminal    is asked
 *   a script                  says it with --adopt-origin
 *   an AI agent               refused, with the command for the person
 *   a served request          refused: the page of the assistant does not say yet what stops
 *   a development VM          nobody is asked
 *
 * That is for the last timers of a machine (backup-schedule-clear.ts). A deploy that takes the backup off some originals
 * asks here too (backup-schedule-cover.ts), and there a person or a script is not asked: the result names them.
 */

import { isAgentEnvironment } from '../../utils/agent-guard.js';
import { ValidationError } from '../../utils/errors.js';
import { isOpsVmMachine } from '../../utils/ops-vm.js';
import { personConfirms } from '../../utils/person-here.js';
import { currentRequestContext } from '../core/request-context.js';

export interface StopOfBackups {
  machineName: string;
  /** What ends, as a whole sentence without its full stop. */
  stops: string;
  /** What the person types to do it. */
  command: string;
  /** Said on the command line already, by whoever typed it. */
  isSaid: boolean;
  /** The caller names what stops in its result, so nobody but an agent and a served request is held up. */
  personIsTold?: boolean;
}

export async function assertMayStopBackups(stop: StopOfBackups): Promise<void> {
  const { machineName, stops, command, isSaid } = stop;
  if (await isOpsVmMachine(machineName)) return;
  const refused = (why: string) => new ValidationError(`${stops}. Nothing was changed. ${why}`);
  if (isAgentEnvironment()) {
    throw refused(
      `This is for a person to decide. Give them the command, to run in a terminal of their own: ${command}`
    );
  }
  if (currentRequestContext()) {
    throw refused(`A person decides that, at a terminal: ${command}`);
  }
  if (stop.personIsTold) return;
  const answer = await personConfirms(`${stops}. Go on?`);
  if (answer || (answer === undefined && isSaid)) return;
  throw refused(
    answer === undefined
      ? `Run it at a terminal, where it asks: ${command}. A script says it with --adopt-origin`
      : 'The timers run on as before'
  );
}
