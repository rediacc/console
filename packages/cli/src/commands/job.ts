/**
 * `rdc job`, manage detached machine operations.
 *
 * A detached job survives the connection that started it: the work runs under a
 * transient systemd unit on the machine, so a dropped SSH channel, a closed
 * laptop, or a Ctrl-C on the log tail leaves it running. These commands are how
 * an operator gets back to one afterwards.
 *
 * `logs --follow` re-attaches to a running job and renders it through the SAME
 * event path a live command uses, so watching a job you re-attached to looks
 * exactly like watching one you started. That is the payoff of the line-based
 * offsets: the CLI can leave and come back without losing or repeating a line.
 */

import type { Command } from 'commander';
import { t } from '../i18n/index.js';
import { outputService } from '../services/core/output.js';
import { isMachineReadable } from '../services/core/output-format.js';
import { areNamesHidden, currentExitCode, setExitCode } from '../services/core/request-context.js';
import {
  formatJobDuration,
  isJobId,
  isTerminalState,
  JobLogCursor,
  type JobStatus,
} from '../services/executor/job-client.js';
import {
  cancelJob,
  connectForJobs,
  followJobLogs,
  gcJobs,
  type JobConnection,
  listJobs,
  readJobStatus,
  renderJobEvent,
  replayJobLogs,
} from '../services/executor/job-remote.js';
import type { RenetEvent } from '../services/executor/types.js';
import {
  isJobCovered,
  isJobWithinLimits,
  isStartedHere,
  isTextWithinLimits,
  jobNotCovered,
  jobsWithinLimits,
  jobWithinLimits,
  machineJobsNotCovered,
  textNotCovered,
} from '../services/jobs/covered-jobs.js';
import { formatAge, parseWaitTimeoutMs } from '../services/jobs/duration.js';
import { type WaitOutcome, waitForJob } from '../services/jobs/job-wait.js';
import { openTicketStore, sshWaitDeps } from '../services/jobs/remote-deps.js';
import { outstandingSteps, type StepRunReport } from '../services/jobs/run-job.js';
import { pendingStepNames } from '../services/jobs/steps.js';
import type { Ticket } from '../services/jobs/ticket-store.js';
import type { RenetAccess } from '../services/renet/renet-execution.js';
import { oldCopyRefusal } from '../services/repo/old-copy-refusal.js';
import { EXIT_CODES, type OutputFormat } from '../types/index.js';
import { oneOf, requires, rulesOn } from '../utils/command-rules.js';
import { getOutputFormat, handleError } from '../utils/errors.js';

/** Default GC horizon: one week, matching renet's own default. */
const DEFAULT_GC_HOURS = 168;

interface JobCommandOptions {
  machine?: string;
  timeout?: string;
  id?: string;
  follow?: boolean;
  sinceLine?: string;
  olderThan?: string;
  yes?: boolean;
  debug?: boolean;
  all?: boolean;
  stale?: boolean;
}

/** `rdc job dismiss --stale` without `--older-than` takes tickets a day old. */
const DEFAULT_STALE_MS = 24 * 3_600_000;

/** Options once the target machine is known: required for gc, resolved from `-m` or the ticket elsewhere. */
type MachineJobOptions = JobCommandOptions & { machine: string };

/** Run a job command against a machine, always releasing the connection. */
async function withJobConnection<T>(
  machineName: string,
  access: RenetAccess,
  fn: (conn: JobConnection) => Promise<T>
): Promise<T> {
  const conn = await connectForJobs(machineName, access);
  try {
    return await fn(conn);
  } finally {
    conn.lease.release();
  }
}

/**
 * The machine and job id a command acts on: `-m` wins, otherwise the local ticket
 * for that id supplies the machine. With neither the command cannot know whose
 * spool to read, and says so.
 */
function resolveJobTarget(
  requested: string,
  machineOption: string | undefined
): { machine: string; jobId: string } {
  const ticket = openTicketStore().find(requested);
  if (ticket && !ticket.jobId) throw new Error(joblessTicketMessage(ticket));
  const jobId = ticket?.jobId ?? requested;
  // Checked here, before any machine call: a request id typed by hand used to reach the machine and come back as "The machine returned a job id that renet could not have produced".
  if (!isJobId(jobId)) throw new Error(t('commands.job.notAJobId', { value: requested }));
  const machine = machineOption ?? ticket?.machine;
  if (!machine) throw new Error(t('commands.job.machineRequired', { jobId }));
  return { machine, jobId };
}

/**
 * The job that a connection with limits asks for, or undefined without limits. Whatever is not there for this connection is refused in one
 * way: a job of another app, of no app or of an unknown one, no job at all, and an id that is none. The tickets of this machine are
 * not asked, since they belong to whoever started them.
 */
async function readWithinLimits(
  jobId: string,
  machine: string | undefined,
  may = isJobWithinLimits
): Promise<JobStatus | undefined> {
  if (!areNamesHidden()) return undefined;
  if (!machine || !isJobId(jobId)) throw jobNotCovered(jobId);
  const status = await withJobConnection(machine, 'read-only', (conn) =>
    readJobStatus(conn.lease.sftp, conn.remoteRenetPath, jobId, machine).catch((error: unknown) => {
      throw may({ job_id: jobId }) ? error : jobNotCovered(jobId);
    })
  );
  if (!may(status)) throw jobNotCovered(jobId);
  return status;
}

/** Refuse what a job wrote, unless this request may read it. */
async function assertTextWithinLimits(jobId: string, machine: string | undefined): Promise<void> {
  const status = await readWithinLimits(jobId, machine);
  if (status && !isTextWithinLimits(status)) throw textNotCovered(jobId);
}

function ticketStateLabel(ticket: Ticket): string {
  return ticket.expiredReason ? `expired:${ticket.expiredReason}` : ticket.state;
}

/**
 * A ticket whose start never confirmed a job id (`rdc job list` shows its request id): the
 * machine has no job to ask about, so the answer comes from the ticket alone.
 */
function joblessTicketMessage(ticket: Ticket): string {
  return t('commands.job.noJobId', {
    requestId: ticket.requestId,
    machine: ticket.machine ?? '-',
    state: ticketStateLabel(ticket),
  });
}

/** The rows `rdc job list` prints without `-m`: this config's tickets. */
function toTicketRow(ticket: Ticket) {
  return {
    id: ticket.jobId ?? ticket.requestId,
    state: ticketStateLabel(ticket),
    verb: ticket.verb ?? ticket.function ?? '-',
    repo: ticket.repo ?? '-',
    machine: ticket.machine ?? '-',
    age: formatAge(ticket.startedAt),
    stepsPending: pendingStepNames(ticket).length,
  };
}

/** `rdc job list` without -m: this config's pending and unacknowledged tickets. */
function listTickets(format: OutputFormat, all = false): void {
  const store = openTicketStore();
  const every = all ? store.all() : store.pending();
  const tickets = areNamesHidden() ? every.filter(({ jobId }) => isStartedHere(jobId)) : every;
  store.compactIfNeeded();
  if (tickets.length === 0 && format === 'table') {
    outputService.info(t('commands.job.list.emptyTickets'));
    return;
  }
  outputService.print(tickets.map(toTicketRow), format);
}

/** The rows `rdc job list -m` prints. */
function toListRow(status: JobStatus) {
  return {
    id: status.job_id,
    state: status.state,
    function: status.function,
    repo: status.repo_guid ?? '-',
    started: status.started_at,
    duration: formatJobDuration(status),
  };
}

/**
 * Parse `--older-than`. Accepts a Go-ish duration in hours ("168h") or a bare
 * number of hours, because an operator who types `--older-than 24` means 24
 * hours and should not have to discover that the `h` was mandatory.
 */
function parseOlderThanHours(raw: string | undefined): number {
  if (!raw) return DEFAULT_GC_HOURS;

  const match = /^(\d+)\s*h?$/.exec(raw.trim());
  if (!match) {
    throw new Error(t('commands.job.gc.invalidOlderThan', { value: raw }));
  }

  return Number.parseInt(match[1], 10);
}

/** Parse `--since-line`, rejecting anything that is not a line count. */
function parseSinceLine(raw: string | undefined): number {
  if (!raw) return 0;

  const parsed = Number.parseInt(raw, 10);
  if (Number.isNaN(parsed) || parsed < 0) {
    throw new Error(t('commands.job.logs.invalidSinceLine', { value: raw }));
  }

  return parsed;
}

export function registerJobCommands(program: Command): void {
  const job = program
    .command('job')
    .summary(t('commands.job.summary'))
    .description(t('commands.job.description'));

  job
    .command('list')
    .summary(t('commands.job.list.descriptionShort'))
    .description(t('commands.job.list.description'))
    .option('-m, --machine <name>', t('commands.job.list.machineOption'))
    .option('--all', t('commands.job.list.allOption'))
    .action(async (options: JobCommandOptions) => {
      try {
        const format = getOutputFormat();

        if (!options.machine) {
          listTickets(format, options.all);
          return;
        }

        const jobs = jobsWithinLimits(
          await withJobConnection(options.machine, 'read-only', listJobs)
        );

        if (jobs.length === 0 && format === 'table') {
          outputService.info(t('commands.job.list.empty', { machine: options.machine }));
          return;
        }

        outputService.print(jobs.map(toListRow), format);
      } catch (error) {
        handleError(error);
      }
    });

  job
    .command('status')
    .summary(t('commands.job.status.descriptionShort'))
    .description(t('commands.job.status.description'))
    .argument('<job-id>', t('commands.job.idOption'))
    .option('-m, --machine <name>', t('commands.job.ticketMachineOption'))
    .action(async (requested: string, options: JobCommandOptions) => {
      try {
        const within = await readWithinLimits(requested, options.machine);
        if (within) {
          if (!isTextWithinLimits(within)) outputService.warn(t('commands.job.textOfMachine'));
          outputService.print(jobWithinLimits(within), getOutputFormat());
          return;
        }
        const ticket = openTicketStore().find(requested);
        if (ticket && !ticket.jobId) {
          // No job id was ever confirmed: report the ticket itself and make no machine call.
          outputService.print(toTicketRow(ticket), getOutputFormat());
          outputService.warn(joblessTicketMessage(ticket));
          return;
        }
        const { machine, jobId } = resolveJobTarget(requested, options.machine);
        const status = await withJobConnection(machine, 'read-only', (conn) =>
          readJobStatus(conn.lease.sftp, conn.remoteRenetPath, jobId, machine)
        );

        outputService.print(status, getOutputFormat());
      } catch (error) {
        handleError(error);
      }
    });

  job
    .command('logs')
    .summary(t('commands.job.logs.descriptionShort'))
    .description(t('commands.job.logs.description'))
    .argument('<job-id>', t('commands.job.idOption'))
    .option('-m, --machine <name>', t('commands.job.ticketMachineOption'))
    .option('-f, --follow', t('commands.job.logs.followOption'))
    .option('--since-line <n>', t('commands.job.logs.sinceLineOption'))
    .option('--debug', t('options.debug'))
    .action(async (requested: string, options: JobCommandOptions) => {
      try {
        await assertTextWithinLimits(requested, options.machine);
        const { machine, jobId } = resolveJobTarget(requested, options.machine);
        await runJobLogs(jobId, { ...options, machine });
      } catch (error) {
        handleError(error);
      }
    });

  job
    .command('cancel')
    .summary(t('commands.job.cancel.descriptionShort'))
    .description(t('commands.job.cancel.description'))
    .argument('<job-id>', t('commands.job.idOption'))
    .option('-m, --machine <name>', t('commands.job.ticketMachineOption'))
    .option('-y, --yes', t('options.yes'))
    .action(async (requested: string, options: JobCommandOptions) => {
      try {
        await readWithinLimits(requested, options.machine, isJobCovered);
        const { machine, jobId } = resolveJobTarget(requested, options.machine);
        await runJobCancel({ ...options, machine, id: jobId }, getOutputFormat());
      } catch (error) {
        handleError(error);
      }
    });

  job
    .command('wait')
    .summary(t('commands.job.wait.descriptionShort'))
    .description(t('commands.job.wait.description'))
    .argument('<job-id>', t('commands.job.idOption'))
    .option('-m, --machine <name>', t('commands.job.ticketMachineOption'))
    .option('--timeout <duration>', t('commands.job.wait.timeoutOption'))
    .action(async (requested: string, options: JobCommandOptions) => {
      try {
        await assertTextWithinLimits(requested, options.machine);
        await runJobWait(requested, options);
      } catch (error) {
        handleError(error);
      }
    });

  job
    .command('dismiss')
    .summary(t('commands.job.dismiss.summary'))
    .description(t('commands.job.dismiss.description'))
    .argument('[job-id...]', t('commands.job.dismiss.idArg'))
    .option('--stale', t('commands.job.dismiss.staleOption'))
    .option('--older-than <duration>', t('commands.job.dismiss.olderThanOption'))
    .option('-y, --yes', t('options.yes'))
    .action(async (ids: string[], options: JobCommandOptions) => {
      try {
        await runJobDismiss(ids, options);
      } catch (error) {
        handleError(error);
      }
    });
  rulesOn(job, 'dismiss', [
    oneOf(['job-id', 'stale'], { required: true }),
    requires('older-than', 'stale'),
  ]);

  job
    .command('gc')
    .summary(t('commands.job.gc.descriptionShort'))
    .description(t('commands.job.gc.description'))
    .requiredOption('-m, --machine <name>', t('commands.job.machineOption'))
    .option('--older-than <duration>', t('commands.job.gc.olderThanOption'))
    .option('-y, --yes', t('options.yes'))
    .action(async (options: JobCommandOptions) => {
      try {
        await runJobGc(options as MachineJobOptions, getOutputFormat());
      } catch (error) {
        handleError(error);
      }
    });
}

/**
 * Replay, and optionally follow, a job's event stream.
 *
 * Ctrl-C during a follow DETACHES. It does not cancel: the job is running under
 * systemd, not under this terminal, and a user stopping a scrolling log is not
 * asking to destroy a half-finished migration.
 */
async function runJobLogs(jobId: string, options: MachineJobOptions): Promise<void> {
  const cursor = new JobLogCursor(parseSinceLine(options.sinceLine));

  await withJobConnection(options.machine, 'read-only', async (conn) => {
    const followOptions = { onEvent: renderJobEvent, debug: options.debug };

    if (!options.follow) {
      const format = getOutputFormat();
      if (!isMachineReadable(format)) {
        await replayJobLogs(conn, jobId, followOptions, cursor);
        return;
      }
      // Under a machine-readable -o the replayed events ARE the answer, one per spool line, so a reader counts them as `--since-line` counts lines (the console's job page resumes on that count).
      // The terminal renderer printed step text to stderr and dropped info logs, which left the job page with no log and no steps (bench-eu 2026-11-30).
      const events: RenetEvent[] = [];
      await replayJobLogs(
        conn,
        jobId,
        { ...followOptions, onEvent: (e) => events.push(e) },
        cursor
      );
      outputService.print(events, format);
      return;
    }

    const interrupted = await followJobLogs(
      conn.lease,
      conn.remoteRenetPath,
      jobId,
      followOptions,
      cursor,
      options.machine
    );

    if (interrupted) {
      outputService.warn(t('commands.job.logs.detached', { jobId, machine: options.machine }));
      setExitCode(EXIT_CODES.DETACHED);
      return;
    }

    // The stream ended because the job did. Report how it went, so a follow leaves the operator knowing the outcome rather than just a stopped log.
    const status = await readJobStatus(
      conn.lease.sftp,
      conn.remoteRenetPath,
      jobId,
      options.machine
    );
    await reportTerminalState(status);
  });
}

/** The ticket `job wait` follows; a job started elsewhere is adopted so the wait leaves a resumable record. */
function findOrAdoptTicket(
  store: ReturnType<typeof openTicketStore>,
  requested: string,
  machine: string | undefined
): Ticket {
  const found = store.find(requested);
  if (found) return found;
  // Adopting a non-job id would reach the machine and come back blaming it for the id.
  if (!isJobId(requested)) throw new Error(t('commands.job.notAJobId', { value: requested }));
  if (!machine) throw new Error(t('commands.job.machineRequired', { jobId: requested }));
  store.append('started', `adopted-${requested}`, {
    jobId: requested,
    machine,
    via: { kind: 'ssh' },
    startedAt: new Date().toISOString(),
  });
  const adopted = store.find(requested);
  if (!adopted) throw new Error(t('commands.job.machineRequired', { jobId: requested }));
  return adopted;
}

/**
 * Resume following a ticketed job from its last seen line, then acknowledge it
 * and exit with the job's own exit code. `--timeout` stops the WAIT, not the job.
 */
async function runJobWait(requested: string, options: JobCommandOptions): Promise<void> {
  const timeoutMs = options.timeout === undefined ? undefined : parseWaitTimeoutMs(options.timeout);
  if (options.timeout !== undefined && timeoutMs === undefined) {
    throw new Error(t('commands.job.wait.invalidTimeout', { value: options.timeout }));
  }

  const store = openTicketStore();
  const ticket = findOrAdoptTicket(store, requested, options.machine);
  const target = ticket.jobId ?? ticket.requestId;
  const outcome = await waitForJob(store, ticket, sshWaitDeps(renderJobEvent), {
    timeoutMs,
    onEvent: renderJobEvent,
  });
  await reportWaitOutcome(outcome, target, ticket.machine ?? options.machine ?? '');
  store.compactIfNeeded();
}

/**
 * What the steps behind a job that succeeded make of the exit code. A script goes on after a 0, so one that is still owed
 * is no 0 but the code it failed with, and neither is what a step has found out itself, such as a check that failed.
 */
function stepsExitCode(steps: StepRunReport, jobId: string): number {
  // An open step has said itself what it waits for, and a job that is gone from its machine has been named too.
  const left = [...steps.failed, ...steps.heldElsewhere, ...steps.deferred];
  if (left.length > 0) {
    outputService.warn(t('commands.job.wait.stepsLeft', { jobId, steps: left.join(', ') }));
  }
  if (outstandingSteps(steps).length > 0 || steps.abandoned) {
    return steps.exitCode ?? EXIT_CODES.GENERAL_ERROR;
  }
  return currentExitCode() ?? 0;
}

/** Says how a job ended that did not succeed. A refusal that names repositories by GUID is said with the names of this config. */
async function sayUnsuccessful(
  jobId: string,
  { state, error }: Pick<JobStatus, 'state' | 'error'>
): Promise<void> {
  const reason = (await oldCopyRefusal({ error })) ?? error ?? '';
  outputService.warn(t('commands.job.finished.other', { jobId, state, error: reason }));
}

async function reportWaitOutcome(
  outcome: WaitOutcome,
  jobId: string,
  machine: string
): Promise<void> {
  switch (outcome.kind) {
    case 'finished':
      if (outcome.status.state === 'succeeded') {
        outputService.success(t('commands.job.finished.succeeded', { jobId }));
      } else {
        await sayUnsuccessful(jobId, outcome.status);
      }
      setExitCode(outcome.exitCode || stepsExitCode(outcome.steps, jobId));
      return;
    case 'timeout':
      outputService.warn(t('commands.job.wait.timedOut', { jobId, machine }));
      setExitCode(EXIT_CODES.FOLLOW_LOST);
      return;
    case 'interrupted':
      outputService.warn(t('commands.job.wait.detached', { jobId, machine }));
      setExitCode(EXIT_CODES.DETACHED);
      return;
    case 'unresolved':
      throw new Error(t('commands.job.wait.startingUnresolved', { jobId }));
    case 'never-started':
      throw new Error(t('commands.job.wait.neverStarted', { jobId, machine }));
    case 'proxy-unsupported':
      throw new Error(t('commands.job.wait.proxyUnsupported', { jobId }));
  }
}

/** Print (and exit-code) a job's final outcome after a follow. */
async function reportTerminalState(status: JobStatus): Promise<void> {
  if (status.state === 'succeeded') {
    outputService.success(t('commands.job.finished.succeeded', { jobId: status.job_id }));
    return;
  }

  await sayUnsuccessful(status.job_id, status);
  setExitCode(status.exit_code ?? 1);
}

/** Cancel a running job, confirming first: it stops real work. */
async function runJobCancel(options: MachineJobOptions, format: OutputFormat): Promise<void> {
  const jobId = options.id as string;

  await withJobConnection(options.machine, 'provision', async (conn) => {
    const current = await readJobStatus(
      conn.lease.sftp,
      conn.remoteRenetPath,
      jobId,
      options.machine
    );

    // Cancelling a finished job is a no-op machine-side, so do not make the operator confirm something that will not happen.
    if (isTerminalState(current.state)) {
      outputService.info(t('commands.job.cancel.alreadyFinished', { jobId, state: current.state }));
      return;
    }

    if (!options.yes) {
      const { askConfirm } = await import('../utils/prompt.js');
      const confirmed = await askConfirm(
        t('commands.job.cancel.confirm', {
          jobId,
          function: current.function,
          machine: options.machine,
        })
      );
      if (!confirmed) {
        outputService.info(t('status.cancelled'));
        return;
      }
    }

    const status = await cancelJob(conn, jobId);
    outputService.success(t('commands.job.cancel.requested', { jobId }));
    outputService.print(status, format);
  });
}

/**
 * Give up on tickets locally: no machine call. By id, or `--stale` for every
 * unacknowledged ticket older than `--older-than` (default 24h).
 */
function staleTickets(store: ReturnType<typeof openTicketStore>, olderThan?: string): Ticket[] {
  const olderMs = olderThan === undefined ? DEFAULT_STALE_MS : parseWaitTimeoutMs(olderThan);
  if (olderMs === undefined) {
    throw new Error(t('commands.job.dismiss.invalidOlderThan', { value: olderThan }));
  }
  const now = Date.now();
  return store.pending().filter((ticket) => {
    const from = Date.parse(ticket.startedAt ?? '');
    return !Number.isNaN(from) && now - from >= olderMs;
  });
}

function ticketsById(store: ReturnType<typeof openTicketStore>, ids: string[]): Ticket[] {
  if (ids.length === 0) throw new Error(t('commands.job.dismiss.needsTarget'));
  return ids.map((id) => {
    const ticket = store.find(id);
    if (!ticket) throw new Error(t('commands.job.dismiss.notFound', { jobId: id }));
    return ticket;
  });
}

async function runJobDismiss(ids: string[], options: JobCommandOptions): Promise<void> {
  // --stale picks its own tickets and --older-than only narrows --stale; either alone with the other form would be ignored silently.
  if (options.stale ? ids.length > 0 : options.olderThan !== undefined) {
    throw new Error(t('commands.job.dismiss.conflictingTargets'));
  }
  const store = openTicketStore();
  // A ticket already given up on keeps the reason it was given up for.
  const targets = (
    options.stale ? staleTickets(store, options.olderThan) : ticketsById(store, ids)
  ).filter((ticket) => ticket.expiredReason === undefined);

  if (targets.length === 0) {
    outputService.info(t('commands.job.dismiss.none'));
    return;
  }

  if (options.stale && !options.yes) {
    const { askConfirm } = await import('../utils/prompt.js');
    if (!(await askConfirm(t('commands.job.dismiss.confirm', { count: targets.length })))) {
      outputService.info(t('status.cancelled'));
      return;
    }
  }

  for (const ticket of targets) {
    store.append('expired', ticket.requestId, { reason: 'dismissed' });
  }
  store.compactIfNeeded();
  outputService.success(t('commands.job.dismiss.dismissed', { count: targets.length }));
}

/** Remove finished jobs and their logs. Running jobs are never collected. */
async function runJobGc(options: MachineJobOptions, format: OutputFormat): Promise<void> {
  // It removes the records of every app on the machine, so no limit covers it.
  if (areNamesHidden()) throw machineJobsNotCovered(options.machine);
  const hours = parseOlderThanHours(options.olderThan);

  await withJobConnection(options.machine, 'provision', async (conn) => {
    if (!options.yes) {
      const { askConfirm } = await import('../utils/prompt.js');
      const confirmed = await askConfirm(
        t('commands.job.gc.confirm', { hours, machine: options.machine })
      );
      if (!confirmed) {
        outputService.info(t('status.cancelled'));
        return;
      }
    }

    const result = await gcJobs(conn, hours);
    outputService.success(t('commands.job.gc.removed', { count: result.count }));

    if (result.count > 0) {
      outputService.print(
        result.removed.map((id) => ({ id })),
        format
      );
    }
  });
}
