/**
 * The finished-while-away notice (Design 8).
 *
 * preAction starts a bounded check of this config's pending tickets: at most
 * NOTICE_MAX_TICKETS, in parallel, inside NOTICE_BUDGET_MS, one status read
 * each, and only tickets not checked in the last NOTICE_THROTTLE_MS. postAction
 * prints one stderr line per ticket that finished and acknowledges it, so each
 * ticket is announced once (a ticket still owing a step gets the pending line
 * with it, is marked announced, and prints nothing afterwards). With no tickets
 * the check makes no machine call.
 *
 * Steps (section 18): in an interactive text run the notice runs the steps a
 * finished ticket owes, for up to NOTICE_STEPS_BUDGET_MS after the command's
 * own output. Under `-o json`, `-q` or MCP (which runs `rdc` with both) it
 * runs nothing and makes no machine call: it prints `steps pending: rdc job
 * wait <id> (drop them: rdc job dismiss <id>)` on stderr once for each
 * finished ticket that still owes a step. A ticket that owes a step stays
 * unacknowledged, so `rdc job list` keeps showing it until the steps ran, it
 * is dismissed, or it expires by age.
 *
 * A step that only shows something (steps-that-show.ts) belongs to the command
 * that asked. The notice never runs it, and its ticket is closed with the one
 * line. A step that does work runs for any machine, but only the machine of the
 * command itself may say that it cannot be reached: of another one the ticket
 * keeps the reason, `rdc job list` keeps the ticket, and a later command tries
 * again. The line that gives such a ticket up names the machine and the reason.
 * A machine that is only slow to answer is reached by the first command that is
 * about it: that one waits longer, and does not wait for the hour to pass.
 */

import { t } from '../../i18n/index.js';
import { personIsHere } from '../../utils/person-here.js';
import { getEffectiveConfigName } from '../config/config-name.js';
import { uncut } from '../core/closed-output.js';
import { currentRequestContext, writeStderr } from '../core/request-context.js';
import type { ConnectLimit } from '../machine/machine-connection.js';
import { formatAge } from './duration.js';
import { openEndOf } from './open-end.js';
import { runTicketSteps, type StepRunnerDeps, type StepRunReport } from './run-job.js';
import { liveStepRunnerDeps } from './run-job-live.js';
import { owesWork, pendingStepNames } from './steps.js';
import {
  type ExpiredReason,
  isTerminalTicketState,
  mayReachAgain,
  mayRetrySteps,
  type Ticket,
  TicketStore,
  type UnreachedReason,
} from './ticket-store.js';
import { abandonedLine, ELSEWHERE_WAIT_MS, unreachedReason } from './unreached.js';

export const NOTICE_MAX_TICKETS = 5;
const NOTICE_BUDGET_MS = 2_000;
const NOTICE_THROTTLE_MS = 60_000;
/** How long the notice may spend starting steps after the command's own output. */
const NOTICE_STEPS_BUDGET_MS = 20_000;

/** A ticket still `starting` after this long is resolved through `job list --request-id`. */
const STARTING_CHECK_AFTER_MS = 10 * 60_000;
/** A ticket that owes something for this long is given up on: nothing resolved it in a week. */
const TICKET_EXPIRE_AFTER_MS = 7 * 24 * 3_600_000;

/** What one status read learned about a ticket. */
export interface TicketObservation {
  state: Ticket['state'];
  exitCode?: number;
  finishedAt?: string;
  lastSeenLine?: number;
}

export interface NoticeDeps {
  store: TicketStore;
  /** Read one ticket's status: an SSH exec, or one proxy poll with maxLines=0. Undefined = could not tell. `limit` bounds the wait for its machine. */
  observe(ticket: Ticket, limit: ConnectLimit): Promise<TicketObservation | undefined>;
  /** stderr only. */
  write(line: string): void;
  now?: () => number;
  /** The step runner; built live only when a finished ticket owes a step. */
  steps?: StepRunnerDeps;
  /**
   * Resolve a ticket stuck at `starting` through `renet job list --request-id`: the job id,
   * null when renet answered that no job has that request id, undefined when it could not be asked.
   */
  resolveStarting?(ticket: Ticket, limit: ConnectLimit): Promise<string | null | undefined>;
  /** Whether this is an interactive run (steps run only then). Defaults to stderr being a TTY. */
  interactive?: boolean;
  /** Whether a ticket's repository is still in the config: false drops the ticket, undefined (could not tell) keeps it. Absent, nothing is dropped. */
  repoExists?(repo: string): Promise<boolean | undefined>;
  /** Whether a ticket's machine is still in the config; as `repoExists`. */
  machineExists?(machine: string): Promise<boolean | undefined>;
  /** The machine that the running command is about. Undefined counts every ticket as one of another machine. */
  commandMachine?(): Promise<string | undefined>;
}

/**
 * - `full`: an ordinary text run. Check the tickets, announce, run owed steps.
 * - `pending-only`: `-o json` or `-q` (MCP runs both). No machine call, no step; print the pending line.
 * - `off`: `rdc job *` (which shows tickets itself) and a command served for an executor request.
 */
export type NoticeMode = 'full' | 'pending-only' | 'off';

interface NoticeParams {
  commandPath: string;
  quiet: boolean;
  format: string;
  inExecutorRequest: boolean;
}

export function noticeMode(params: NoticeParams): NoticeMode {
  if (params.inExecutorRequest) return 'off';
  if (params.commandPath === 'job' || params.commandPath.startsWith('job ')) return 'off';
  if (params.quiet || params.format === 'json') return 'pending-only';
  return 'full';
}

let recordedMode: NoticeMode = 'off';

/**
 * Whether the full notice (the machine check) should start for this invocation.
 * It also records the invocation's mode, so `finishNotice` prints the pending
 * line for a `pending-only` run that never started a check.
 */
export function shouldRunNotice(params: NoticeParams): boolean {
  if (params.inExecutorRequest) return false;
  recordedMode = noticeMode(params);
  return recordedMode === 'full';
}

function ageMs(ticket: Ticket, now: number): number | undefined {
  const from = Date.parse(ticket.finishedAt ?? ticket.startedAt ?? '');
  return Number.isNaN(from) ? undefined : now - from;
}

function startingTooLong(ticket: Ticket, now: number): boolean {
  if (ticket.state !== 'starting') return false;
  // A starting ticket whose time cannot be read is asked about too: it could otherwise never come due.
  const age = ageMs(ticket, now);
  return age === undefined || age >= STARTING_CHECK_AFTER_MS;
}

/** A silent machine is left alone for a while, but not by a command that is about it. */
function dueForCheck(ticket: Ticket, now: number, elsewhere: boolean): boolean {
  if (isTerminalTicketState(ticket.state)) return false;
  if (ticket.state === 'starting' && !startingTooLong(ticket, now)) return false;
  if (!ticket.jobId && ticket.state !== 'starting') return false;
  const asked = [ticket.lastCheckedAt, elsewhere ? ticket.unreached?.at : undefined].map((at) =>
    at ? Date.parse(at) : 0
  );
  return now - Math.max(...asked) >= NOTICE_THROTTLE_MS;
}

function expire(
  deps: Pick<NoticeDeps, 'store' | 'write'>,
  ticket: Ticket,
  reason: ExpiredReason
): void {
  deps.store.append('expired', ticket.requestId, { reason });
  if (reason === 'no-machine') {
    const { machine } = ticket;
    deps.write(
      t('commands.job.notice.noMachine', {
        jobId: ticket.jobId ?? ticket.requestId,
        what: whatOf(ticket),
        machine,
      })
    );
    return;
  }
  const unreached = ticket.unreached?.reason ?? (ticket.open?.reason === 'silent' && 'no-answer');
  const last = unreached && ticket.machine ? { machine: ticket.machine, unreached } : undefined;
  deps.write(abandonedLine(ticket.jobId ?? ticket.requestId, reason, last));
}

/** A finished ticket whose steps only show something: its one line is all that another command says of it. */
const onlyToldOf = (ticket: Ticket): boolean =>
  pendingStepNames(ticket).length > 0 && !owesWork(ticket);

/** Resolve a ticket whose start was never confirmed. */
async function resolveStartingTicket(
  deps: NoticeDeps,
  ticket: Ticket,
  now: number,
  limit: ConnectLimit
): Promise<void> {
  const answer = await deps.resolveStarting?.(ticket, limit).catch(() => undefined);
  if (typeof answer === 'string') {
    deps.store.append('started', ticket.requestId, { jobId: answer });
  } else if (answer === null) {
    expire(deps, ticket, 'never-started');
  } else if ((ageMs(ticket, now) ?? 0) >= TICKET_EXPIRE_AFTER_MS) {
    expire(deps, ticket, 'age');
  } else {
    // Could not tell: note the attempt so the next command does not retry within the throttle.
    deps.store.append('seen', ticket.requestId);
  }
}

/** The preAction half. Never rejects: a notice must not break the command it rides on. */
export async function checkPendingTickets(
  deps: NoticeDeps,
  signal: AbortSignal = new AbortController().signal
): Promise<void> {
  try {
    const now = (deps.now ?? Date.now)();
    const pending = deps.store.pending();
    if (pending.length === 0) return;
    const own = await deps.commandMachine?.().catch(() => undefined);
    const elsewhere = ({ machine }: Ticket) => own === undefined || machine !== own;
    const limitFor = (ticket: Ticket): ConnectLimit =>
      elsewhere(ticket) ? { signal, withinMs: ELSEWHERE_WAIT_MS } : { signal };
    const due = pending
      .filter((ticket) => dueForCheck(ticket, now, elsewhere(ticket)))
      .slice(0, NOTICE_MAX_TICKETS);
    if (due.length === 0) return;

    const noteSilence = ({ requestId }: Ticket, unreached: UnreachedReason) =>
      deps.store.append('unreached', requestId, { unreached });
    const unanswered = new Set(due.filter((ticket) => ticket.jobId));
    const checks = due.map(async (ticket) => {
      if (!ticket.jobId) {
        await resolveStartingTicket(deps, ticket, now, limitFor(ticket));
        return;
      }
      const seen = await deps.observe(ticket, limitFor(ticket)).catch((error: unknown) => {
        const reason = unreachedReason(error);
        if (reason) noteSilence(ticket, reason);
        return undefined;
      });
      unanswered.delete(ticket);
      if (!seen) return;
      if (isTerminalTicketState(seen.state)) {
        deps.store.append('finished', ticket.requestId, { ...seen });
      } else {
        deps.store.append('seen', ticket.requestId, {
          state: seen.state,
          lastSeenLine: seen.lastSeenLine,
        });
      }
    });

    let timer: NodeJS.Timeout | undefined;
    const budget = new Promise<void>((resolve) => {
      timer = setTimeout(resolve, NOTICE_BUDGET_MS);
      timer.unref();
    });
    await Promise.race([Promise.all(checks), budget]);
    if (timer) clearTimeout(timer);
    // The check goes on beside a longer command, and an answer that comes later counts.
    for (const ticket of unanswered) noteSilence(ticket, 'no-answer');
  } catch {
    // swallowed on purpose
  }
}

/** A finished ticket that owes something, or a start that never confirmed a job id. */
function expiresByAge(ticket: Ticket): boolean {
  if (ticket.jobId) return isTerminalTicketState(ticket.state);
  return ticket.state === 'starting';
}

/**
 * Give up on tickets nothing resolved in a week: finished ones that owe something, and starts
 * that never confirmed a job id. No machine call, so it runs in `pending-only` mode too, which is
 * the only mode a scripted (non-TTY, so JSON) run ever takes: a starting ticket whose machine
 * could not be asked used to reach the age expiry only through the machine check, which such a
 * run never makes, so it stayed in `rdc job list` for good. Never rejects.
 */
function expireOldTickets(deps: Pick<NoticeDeps, 'store' | 'write' | 'now'>): void {
  try {
    const now = (deps.now ?? Date.now)();
    const old = deps.store
      .pending()
      .filter((tk) => expiresByAge(tk) && (ageMs(tk, now) ?? 0) >= TICKET_EXPIRE_AFTER_MS);
    for (const ticket of old) {
      if (onlyToldOf(ticket)) tellAndClose(deps, ticket, now);
      else expire(deps, ticket, 'age');
    }
  } catch {
    // swallowed on purpose
  }
}

function finishedTickets(store: TicketStore): Ticket[] {
  return store.pending().filter((ticket) => ticket.jobId && isTerminalTicketState(ticket.state));
}

function tellAndClose(
  deps: Pick<NoticeDeps, 'store' | 'write'>,
  ticket: Ticket,
  now: number
): void {
  if (!ticket.announced) deps.write(formatNotice(ticket, now));
  deps.store.append('acknowledged', ticket.requestId);
}

function pendingLine(ticket: Ticket): string {
  return t('commands.job.steps.pending', { jobId: ticket.jobId ?? ticket.requestId });
}

/**
 * The finished tickets that still have something to print or to acknowledge: a ticket already
 * shown that still owes a step has neither, so it never takes the place of a newer one.
 */
function unannouncedOrSettled(store: TicketStore): Ticket[] {
  return finishedTickets(store)
    .filter((ticket) => !ticket.announced || !owesWork(ticket))
    .slice(0, NOTICE_MAX_TICKETS);
}

/**
 * The postAction half: print once per newly finished ticket, then acknowledge
 * it. A ticket that still owes a step is not acknowledged: it gets the pending
 * line once, naming `rdc job wait` and `rdc job dismiss`, and is marked
 * announced. Later runs print nothing for it (the same three lines on every
 * command of a session, 2026-11-20); an interactive run, `rdc job wait` or
 * `rdc job dismiss` settles it, `rdc job list` keeps showing it, and it
 * expires by age after a week. `unsaid` holds the tickets whose machine could
 * not be reached and is not the command's own: they get no pending line.
 */
export function printFinishedNotices(
  deps: Pick<NoticeDeps, 'store' | 'write' | 'now'>,
  unsaid: ReadonlySet<string> = new Set()
): void {
  try {
    const now = (deps.now ?? Date.now)();
    for (const ticket of unannouncedOrSettled(deps.store)) {
      if (!owesWork(ticket)) {
        tellAndClose(deps, ticket, now);
        continue;
      }
      if (!ticket.announced) deps.write(formatNotice(ticket, now));
      if (!unsaid.has(ticket.requestId)) deps.write(pendingLine(ticket));
      deps.store.append('announced', ticket.requestId);
    }
    deps.store.compactIfNeeded();
  } catch {
    // swallowed on purpose
  }
}

/**
 * Acknowledge the finished tickets whose repository left the config. Their steps have nothing left to act on, since each one works on the repository's config entry (settleRepoDelete refuses outright without one), so the ticket used to print `steps pending: rdc job wait <id>` on every later command forever (a deleted fork on bench, 2026-11-05). Never rejects.
 */
async function dropOrphanedTickets(
  deps: Pick<NoticeDeps, 'store' | 'write' | 'repoExists' | 'machineExists'>
): Promise<void> {
  await dropTicketsWithoutMachine(deps);
  const repoExists = deps.repoExists;
  if (!repoExists) return;
  try {
    const owing = deps.store.pending().filter((tk) => tk.repo && owesWork(tk));
    for (const ticket of owing) {
      const exists = await repoExists(ticket.repo as string).catch(() => undefined);
      if (exists === false) deps.store.append('acknowledged', ticket.requestId);
    }
  } catch {
    // swallowed on purpose
  }
}

/**
 * Give up on the tickets whose machine left the config: nothing can ask about the job any more, and nobody knows what it does.
 * One with a finished job that owes no work keeps its own line. A ticket of a proxy names a machine that the proxy knows.
 */
async function dropTicketsWithoutMachine(
  deps: Pick<NoticeDeps, 'store' | 'write' | 'machineExists'>
): Promise<void> {
  const { machineExists } = deps;
  if (!machineExists) return;
  try {
    const followed = deps.store
      .pending()
      .filter(
        (tk) => tk.via?.kind !== 'proxy' && (!isTerminalTicketState(tk.state) || owesWork(tk))
      );
    for (const ticket of followed) {
      if (!ticket.machine) continue;
      const exists = await machineExists(ticket.machine).catch(() => undefined);
      if (exists === false) expire(deps, ticket, 'no-machine');
    }
  } catch {
    // swallowed on purpose
  }
}

/** The live machine check, with the same rule as the one of a repository. */
export async function liveMachineExists(machine: string): Promise<boolean | undefined> {
  try {
    const { configService } = await import('../config/config-resources.js');
    if (!(await configService.getCurrent())) return undefined;
    return machine in (await configService.getLocalConfig()).machines;
  } catch {
    return undefined;
  }
}

/** The live repository check: a config that cannot be read answers undefined, so nothing is dropped on a guess. */
export async function liveRepoExists(repo: string): Promise<boolean | undefined> {
  try {
    const { configService } = await import('../config/config-resources.js');
    if (!(await configService.getCurrent())) return undefined;
    return (await configService.getRepository(repo)) !== undefined;
  } catch {
    return undefined;
  }
}

/** The `pending-only` half: no machine call and no step, only the pending line on stderr, once per ticket. */
function printPendingSteps(deps: Pick<NoticeDeps, 'store' | 'write'>): void {
  try {
    for (const ticket of unannouncedOrSettled(deps.store)) {
      if (ticket.announced || !owesWork(ticket)) continue;
      deps.write(pendingLine(ticket));
      deps.store.append('announced', ticket.requestId);
    }
  } catch {
    // swallowed on purpose
  }
}

function sayWhatIsLeft(
  deps: Pick<NoticeDeps, 'write'>,
  ticket: Ticket,
  report: StepRunReport
): void {
  if (report.unreached) return;
  if (ticket.open && report.open.length > 0) deps.write(pendingLine(ticket));
  if (report.gated.length > 0) {
    deps.write(
      t('commands.job.steps.pendingForConfig', {
        count: report.gated.length,
        config: ticket.config ?? '-',
      })
    );
  }
}

interface OwingTicket {
  ticket: Ticket;
  /** It is one of another machine than that of the command. */
  elsewhere: boolean;
}

/** The tickets whose steps this command runs: those of its own machine first, then those of any other one that may be asked again. */
async function owingTickets(
  { store, commandMachine }: NoticeDeps,
  now: number
): Promise<OwingTicket[]> {
  const due = finishedTickets(store).filter(
    (tk) => owesWork(tk) && mayRetrySteps(tk, now, personIsHere())
  );
  if (due.length === 0) return [];
  const own = await commandMachine?.().catch(() => undefined);
  return due
    .map((ticket) => ({ ticket, elsewhere: own === undefined || ticket.machine !== own }))
    .filter(({ ticket, elsewhere }) => !elsewhere || mayReachAgain(ticket, now))
    .sort((one, other) => Number(one.elsewhere) - Number(other.elsewhere))
    .slice(0, NOTICE_MAX_TICKETS);
}

/**
 * Run the steps finished tickets owe, starting none after the budget. A step
 * already started runs to its end. Never rejects. Gives the tickets back whose
 * machine could not be reached and of which nothing is said.
 */
export async function runNoticeSteps(
  deps: NoticeDeps,
  budgetMs: number = NOTICE_STEPS_BUDGET_MS
): Promise<Set<string>> {
  const unsaid = new Set<string>();
  /** Machines that did not answer just now: the wait for one is spent once, not for each of its tickets. */
  const silent = new Map<string | undefined, UnreachedReason>();
  try {
    const now = deps.now ?? Date.now;
    const owing = await owingTickets(deps, now());
    if (owing.length === 0) return unsaid;
    const deadline = now() + budgetMs;
    const stepDeps = { ...(deps.steps ?? (await liveStepRunnerDeps(deps.store))), now };
    const run = async ({
      ticket,
      elsewhere,
    }: OwingTicket): Promise<UnreachedReason | undefined> => {
      const unreached = silent.get(ticket.machine);
      if (unreached) {
        deps.store.append('unreached', ticket.requestId, { unreached });
        return unreached;
      }
      const report = await runTicketSteps(
        deps.store,
        ticket,
        { state: ticket.state, exitCode: ticket.exitCode, finishedAt: ticket.finishedAt },
        stepDeps,
        // Why a step stays open has been said in full once.
        { deadline, brief: ticket.open !== undefined, workOnly: true, elsewhere }
      );
      if (report.noAnswer && report.unreached) silent.set(ticket.machine, report.unreached);
      sayWhatIsLeft(deps, ticket, report);
      return report.unreached;
    };
    for (const one of owing) {
      if (await run(one)) unsaid.add(one.ticket.requestId);
    }
  } catch {
    // swallowed on purpose
  }
  return unsaid;
}

function whatOf(ticket: Ticket): string {
  const target = ticket.repo ? `${ticket.repo}@${ticket.machine}` : (ticket.machine ?? '-');
  return [ticket.verb ?? ticket.function ?? '-', target].join(' ');
}

function formatNotice(ticket: Ticket, now: number): string {
  const params = {
    jobId: ticket.jobId,
    what: whatOf(ticket),
    age: formatAge(ticket.finishedAt ?? ticket.lastCheckedAt, now),
    exitCode: ticket.exitCode ?? 1,
  };
  if (ticket.state === 'succeeded') return t('commands.job.notice.succeeded', params);
  const open = openEndOf(ticket, ticket);
  const isCancelled = ticket.state === 'cancelled';
  const ended = isCancelled
    ? t('commands.job.notice.cancelled', params)
    : t('commands.job.notice.failed', params);
  return open === undefined ? ended : `${ended}\n${open}`;
}

// --- the cli.ts seam ---------------------------------------------------------

let active: { deps: NoticeDeps; check: Promise<void>; over: AbortController } | undefined;

/** preAction: start the check without awaiting it. */
export function startNoticeCheck(deps: NoticeDeps): void {
  const over = new AbortController();
  active = { deps, check: checkPendingTickets(deps, over.signal), over };
}

type PendingDeps = Pick<NoticeDeps, 'store' | 'write' | 'repoExists' | 'machineExists' | 'now'>;

function livePendingDeps(): PendingDeps {
  return {
    store: new TicketStore(getEffectiveConfigName()),
    write: (line) => writeStderr(`${line}\n`),
    repoExists: liveRepoExists,
    machineExists: liveMachineExists,
  };
}

/**
 * postAction: let the check land, run owed steps in an interactive run, then
 * print. With no check started, a `pending-only` run prints the pending lines
 * from the store alone; any other run does nothing.
 */
export async function finishNotice(
  pendingDeps: () => PendingDeps = livePendingDeps
): Promise<void> {
  // A command that a server runs for a request leaves the check of the server alone.
  if (currentRequestContext() !== undefined) return;
  const current = active;
  const mode = recordedMode;
  active = undefined;
  recordedMode = 'off';
  if (!current) {
    if (mode !== 'pending-only') return;
    try {
      const deps = pendingDeps();
      await dropOrphanedTickets(deps);
      expireOldTickets(deps);
      printPendingSteps(deps);
    } catch {
      // a config name the store rejects never breaks the command
    }
    return;
  }
  try {
    await settleNotice(current);
  } finally {
    // Only what the check itself still waits for: a server goes on with the connections of its requests.
    current.over.abort();
  }
}

async function settleNotice(current: NonNullable<typeof active>): Promise<void> {
  await current.check;
  await dropOrphanedTickets(current.deps);
  expireOldTickets(current.deps);
  let unsaid: Set<string> | undefined;
  if (current.deps.interactive ?? Boolean(process.stderr.isTTY)) {
    // The steps belong to an earlier change, so a reading command they ride on does not cut them.
    // Nor does one that fails say anything about the command.
    const { exitCode } = process;
    unsaid = await uncut(() => runNoticeSteps(current.deps));
    process.exitCode = exitCode;
  }
  printFinishedNotices(current.deps, unsaid);
}
