/**
 * Executor background tasks (AX6 of agent/plans/PLAN-console-ai-in-pages.md, D5): an AI loop the
 * executor runs detached from the HTTP stream that started it.
 *
 * A task is a plan-4 run with the path key {@link TASK_PATH_KEY}, so it holds keep-awake and shows
 * as a pill; the run ends `succeeded`, `failed` or `cancelled`. The task's abort signal is its own:
 * the client that started it disconnecting never reaches it, only {@link BackgroundTasks.cancel}
 * and the end of the session do. A task uses its chat's mode and gate unchanged, so a destructive
 * proposal ends the step with an `approval_required` event, and the task then waits as
 * `needs_approval` rather than running the command: only {@link BackgroundTasks.approve} runs the
 * next step, and {@link BackgroundTasks.reject} ends the task. At most {@link MAX_TASKS_PER_USER}
 * tasks are live per user (running, or waiting for an approval, an answer or an approver), a
 * third is refused, and a task whose session key is gone ends `failed` with
 * {@link SESSION_EXPIRED_REASON}.
 *
 * A fix task (FX4 of agent/plans/PLAN-ai-security-fixes-mobile.md, Design H2-H4) is a task
 * started by "Fix with AI" with the case id and the plan hash it works. It also pauses on a question
 * card (`needs_answer`, resumed by {@link BackgroundTasks.answer}), and on a fix hold
 * (`AI_HOLD_TEAM_ADMIN`, `AI_HOLD_DATA_LOSS`) it waits as `needs_approver`: an approval never
 * releases it, only {@link BackgroundTasks.resumeFix} with a fix run context the account rebuilt
 * after a team admin answered. When its session key lapses it is `suspended`, not failed: it keeps
 * the case id and the plan hash and counts against no live cap (the oldest beyond
 * MAX_SUSPENDED_PER_USER is ended as cancelled). {@link BackgroundTasks.resume} continues it on a
 * new session with the same plan hash and no second approval; another hash is refused.
 *
 * The manager knows nothing about models or routes: the host passes the step that runs one turn.
 */

import type { FixRunContext } from '@rediacc/shared/advisory';
import { questionAnswerText } from '@rediacc/shared/ai/question';
import type { AiEvent } from '@rediacc/shared/cli-contract/wire';
import { UNGRANTABLE_HOLDS } from './autonomy.js';
import { isJudgedAnswer, type JudgedAnswer } from './fix-question-cards.js';

/** The plan-4 run path key every task is recorded under. */
export const TASK_PATH_KEY = 'ai.task';

/** D5: live tasks (running or waiting for an approval) per user. */
export const MAX_TASKS_PER_USER = 2;

/** The error code of a start the cap refused. */
export const AI_TASK_LIMIT = 'AI_TASK_LIMIT';

/** The reason a task ends `failed` once its session key is gone. */
export const SESSION_EXPIRED_REASON = 'The session key expired, so the task ended.';

/**
 * What a task is doing: `needs_approval` is a task paused on a held command, `needs_answer` on a
 * question card, `needs_approver` on a fix hold only a team admin's answer releases, and
 * `suspended` a fix task whose session key lapsed, kept to be resumed.
 */
type TaskState =
  | 'running'
  | 'needs_approval'
  | 'needs_answer'
  | 'needs_approver'
  | 'suspended'
  | 'succeeded'
  | 'failed'
  | 'cancelled';

/** The fix a fix task works: the case and the plan hash its approval binds. */
export interface TaskFix {
  caseId: string;
  planHash: string;
}

/** An answer to the card a task waits on: who answered, and the answer as one `header: answer` line per question. */
export interface TaskAnswer {
  answeredBy: string;
  text: string;
}

/** The question card a task is paused on. */
export interface AskedCard {
  toolCallId: string;
  /** Only a team admin may answer it (shared ai/question.ts `isApproverCard`). */
  approver: boolean;
}

/** The end of a task's plan-4 run. */
export interface TaskEnd {
  state: 'succeeded' | 'failed' | 'cancelled';
  errorCode?: string;
}

/** The slice of a plan-4 run handle (run-index.ts) a task reports through. */
export interface TaskRun {
  end(outcome: TaskEnd): Promise<void>;
}

/** The command a task is paused on: what the resumed turn tells the model it approved. */
export interface HeldCall {
  toolCallId: string;
  name: string;
  input: unknown;
  /** The hold's code, when the event named one. */
  code?: string;
}

/** D5: finished tasks kept per user for the result card; the oldest finished one goes first. */
export const MAX_FINISHED_PER_USER = 20;

/** Suspended fix tasks kept per user to be resumed; the oldest one beyond it ends `cancelled`. */
export const MAX_SUSPENDED_PER_USER = 20;

/** What one turn of a task is given. */
export interface TaskStep {
  /** The task's own signal: aborted by a cancel or a session end, never by a client leaving. */
  signal: AbortSignal;
  emit: (event: AiEvent) => void;
  /** True for the turn that follows an approved command. */
  resumed: boolean;
  /** The command the approval released, on a resumed turn. */
  held?: HeldCall;
  /** The question card the answer released, on a resumed turn, with who answered and what. */
  answered?: AskedCard & TaskAnswer;
  /** The fix run context a team admin's answer rebuilt, on a turn {@link BackgroundTasks.resumeFix} started. */
  fix?: FixRunContext;
}

export interface TaskStart {
  /** Whose task this is: org, user and the like, joined into one key by the host. */
  owner: string;
  taskId: string;
  /** Runs one turn; a thrown error ends the task `failed`. */
  step: (input: TaskStep) => Promise<void>;
  /** Opens the task's run record; called only once the start is accepted, so a refused start leaves no run behind. */
  beginRun: () => TaskRun;
  /** False once the session key behind the task is gone. */
  sessionAlive: () => boolean;
  /** Set for a "Fix with AI" task: the case and the plan hash it works. */
  fix?: TaskFix;
}

/** A task as the routes report it. */
export interface TaskView {
  taskId: string;
  state: TaskState;
  /** Why a task ended `failed`. */
  reason?: string;
  events: number;
  /** A fix task's case and plan hash. */
  fix?: TaskFix;
  /** The question card a `needs_answer` task waits on. */
  asked?: AskedCard;
  /** The call a `needs_approval` or `needs_approver` task waits on, with the hold's code. */
  heldCall?: { toolCallId: string; code?: string };
}

interface Task extends TaskStart {
  run: TaskRun;
  state: TaskState;
  reason?: string;
  abort: AbortController;
  events: AiEvent[];
  /** The command the task is paused on. */
  held?: HeldCall;
  /** The question card the task is paused on. */
  asked?: AskedCard;
  /** Resolves when the task's current step has ended; used by tests and shutdown. */
  settled: Promise<void>;
}

const LIVE: ReadonlySet<TaskState> = new Set<TaskState>([
  'running',
  'needs_approval',
  'needs_answer',
  'needs_approver',
]);

/** A finished-looking task that is not finished: kept, never pruned, resumable. */
const KEPT: ReadonlySet<TaskState> = new Set<TaskState>([...LIVE, 'suspended']);

export type StartResult =
  | { ok: true; task: TaskView }
  | { ok: false; code: string; message: string };

export class BackgroundTasks {
  private readonly tasks = new Map<string, Task>();

  /** Start a task detached from the caller; refused when the owner already has the cap live. */
  start(input: TaskStart): StartResult {
    this.sweep();
    if (this.tasks.has(input.taskId)) {
      return { ok: false, code: 'AI_TASK_EXISTS', message: 'That task already exists.' };
    }
    if (this.liveOf(input.owner) >= MAX_TASKS_PER_USER) {
      return {
        ok: false,
        code: AI_TASK_LIMIT,
        message: `At most ${MAX_TASKS_PER_USER} background tasks run at once.`,
      };
    }
    const task: Task = {
      ...input,
      run: input.beginRun(),
      state: 'running',
      abort: new AbortController(),
      events: [],
      settled: Promise.resolve(),
    };
    this.tasks.set(input.taskId, task);
    this.advance(task, false);
    // The cap is for what stays finished: the new task is usually live here, so finish() prunes again once it ends. One
    // whose session is already gone ends before this line (finish() sets the state synchronously), and this prune counts it.
    this.pruneFinished(input.owner);
    return { ok: true, task: viewOf(task) };
  }

  /** The owner's tasks, newest last; a task whose session ended is closed first. */
  list(owner: string): TaskView[] {
    this.sweep();
    return [...this.tasks.values()].filter((t) => t.owner === owner).map(viewOf);
  }

  get(owner: string, taskId: string): TaskView | undefined {
    this.sweep();
    const task = this.owned(owner, taskId);
    return task ? viewOf(task) : undefined;
  }

  /** The events a task has emitted, for the result card; undefined for a task the owner does not hold. */
  eventsOf(owner: string, taskId: string): AiEvent[] | undefined {
    return this.owned(owner, taskId)?.events;
  }

  /** The user approved the held command: the task runs its next step. False when it was not waiting, or `toolCallId` is another call's. */
  approve(owner: string, taskId: string, toolCallId: string): boolean {
    const task = this.owned(owner, taskId);
    if (task?.state !== 'needs_approval' || !this.holds(task, toolCallId)) return false;
    task.state = 'running';
    this.advance(task, true);
    return true;
  }

  /**
   * A team admin answered what a fix hold waits for, and the account rebuilt the fix run context:
   * the task runs its next step with it. False unless the task waits as `needs_approver` on this
   * call and the context names the task's case; a revised plan carries its new hash on.
   */
  resumeFix(owner: string, taskId: string, toolCallId: string, fix: FixRunContext): boolean {
    const task = this.owned(owner, taskId);
    if (task?.state !== 'needs_approver' || !this.holds(task, toolCallId)) return false;
    if (!task.fix || fix.caseId !== task.fix.caseId) return false;
    task.fix = { caseId: task.fix.caseId, planHash: fix.planHash };
    task.state = 'running';
    this.advance(task, true, { fix });
    return true;
  }

  /**
   * The question card a task waits on was answered: the task runs its next step. The answer is the
   * verdict `FixQuestionCards.judge` (fix-question-cards.ts) returned for it, and nothing else: a look-alike object a
   * caller built without the judge is refused (`isJudgedAnswer`), so a future answer route cannot
   * skip the check of the answer against the card the executor asked. False unless the task waits
   * on exactly the judged card, and, for an approver card (read from the card this task's own step
   * streamed, never from the answer), unless the account attested the answerer's approver role on
   * its own leg token (`attestedApprover`, serve/auth.ts `attested`).
   */
  answer(owner: string, taskId: string, judged: JudgedAnswer, answeredBy: string): boolean {
    if (!isJudgedAnswer(judged) || judged.conversationId !== taskId) return false;
    const task = this.owned(owner, taskId);
    const { toolCallId } = judged.record;
    if (task?.state !== 'needs_answer' || task.asked?.toolCallId !== toolCallId) return false;
    if (task.asked.approver && !judged.attestedApprover) return false;
    const given: TaskAnswer = { answeredBy, text: questionAnswerText(judged.record) };
    const answered = { ...task.asked, ...given };
    task.asked = undefined;
    task.state = 'running';
    this.advance(task, true, { answered });
    return true;
  }

  /**
   * Continue a suspended fix task on a new session key. The plan hash must be the one the task was
   * approved under, so the same plan resumes with no second approval and a changed plan never does.
   */
  resume(
    owner: string,
    taskId: string,
    input: { planHash: string; sessionAlive: () => boolean }
  ): boolean {
    const task = this.owned(owner, taskId);
    if (task?.state !== 'suspended' || task.fix?.planHash !== input.planHash) return false;
    if (this.liveOf(owner) >= MAX_TASKS_PER_USER || !input.sessionAlive()) return false;
    task.sessionAlive = input.sessionAlive;
    task.abort = new AbortController();
    task.reason = undefined;
    // The hold the task was suspended on belongs to the lapsed session; the step starts with none.
    task.held = undefined;
    task.state = 'running';
    this.advance(task, true);
    return true;
  }

  /** The user rejected the held command: the task ends `cancelled` without running it. */
  async reject(owner: string, taskId: string, toolCallId: string): Promise<boolean> {
    const task = this.owned(owner, taskId);
    const waiting = task?.state === 'needs_approval' || task?.state === 'needs_approver';
    if (!task || !waiting || !this.holds(task, toolCallId)) return false;
    await this.finish(task, 'cancelled');
    return true;
  }

  /** Stop a live task now. */
  async cancel(owner: string, taskId: string): Promise<boolean> {
    const task = this.owned(owner, taskId);
    if (!task || !KEPT.has(task.state)) return false;
    task.abort.abort();
    await this.finish(task, 'cancelled');
    return true;
  }

  /** Resolves once the task's current step has ended. */
  async settled(taskId: string): Promise<void> {
    await this.tasks.get(taskId)?.settled;
  }

  /** End every live task whose session key is gone; a fix task is suspended instead. */
  sweep(): void {
    for (const task of this.tasks.values()) {
      if (LIVE.has(task.state) && !task.sessionAlive()) {
        task.abort.abort();
        task.reason = SESSION_EXPIRED_REASON;
        if (task.fix) this.suspend(task);
        else this.finish(task, 'failed', SESSION_EXPIRED_REASON).catch(() => undefined);
      }
    }
  }

  /** A fix task whose session key lapsed: kept with its case and plan hash, to be resumed. */
  private suspend(task: Task): void {
    task.state = 'suspended';
    task.reason = SESSION_EXPIRED_REASON;
    // A suspended task counts against no live cap, so its own cap keeps the map bounded: the oldest
    // suspended task of the owner beyond it is ended (cancelled), never kept for ever.
    const suspended = [...this.tasks.values()].filter(
      (t) => t.owner === task.owner && t.state === 'suspended'
    );
    for (const old of suspended.slice(0, Math.max(0, suspended.length - MAX_SUSPENDED_PER_USER))) {
      this.finish(old, 'cancelled').catch(() => undefined);
    }
  }

  /** True when the task is paused on the named call. */
  private holds(task: Task, toolCallId: string): boolean {
    return task.held?.toolCallId === toolCallId;
  }

  /** Drop the owner's oldest finished tasks beyond {@link MAX_FINISHED_PER_USER}; a live task is never dropped. */
  private pruneFinished(owner: string, keep?: string): void {
    const finished = [...this.tasks.values()].filter(
      (t) => t.owner === owner && !KEPT.has(t.state) && t.taskId !== keep
    );
    for (const task of finished.slice(
      0,
      Math.max(
        0,
        finished.length - (keep === undefined ? MAX_FINISHED_PER_USER : MAX_FINISHED_PER_USER - 1)
      )
    )) {
      this.tasks.delete(task.taskId);
    }
  }

  private owned(owner: string, taskId: string): Task | undefined {
    const task = this.tasks.get(taskId);
    return task?.owner === owner ? task : undefined;
  }

  private liveOf(owner: string): number {
    let live = 0;
    for (const task of this.tasks.values()) {
      if (task.owner === owner && LIVE.has(task.state)) live += 1;
    }
    return live;
  }

  private advance(task: Task, resumed: boolean, extra: StepExtra = {}): void {
    task.settled = this.runStep(task, resumed, extra);
  }

  private async runStep(task: Task, resumed: boolean, extra: StepExtra): Promise<void> {
    if (!task.sessionAlive()) {
      await this.lapse(task);
      return;
    }
    const seen: StepSeen = {};
    const released = extra.answered ? undefined : task.held;
    task.held = undefined;
    try {
      await task.step({
        signal: task.abort.signal,
        resumed,
        ...(resumed && released ? { held: released } : {}),
        ...extra,
        emit: (event) => noteEvent(task, event, seen),
      });
    } catch (error) {
      seen.failure = error instanceof Error ? error.message : String(error);
    }
    await this.settleStep(task, seen);
  }

  /** Where a task stands once a step ended: failed, paused on a held command, or done. */
  private async settleStep(task: Task, seen: StepSeen): Promise<void> {
    if (task.state !== 'running') return;
    if (!task.sessionAlive()) await this.lapse(task);
    else if (seen.failure !== undefined) await this.finish(task, 'failed', seen.failure);
    else if (seen.held) {
      task.held = seen.held;
      const fixHold = seen.held.code !== undefined && UNGRANTABLE_HOLDS.has(seen.held.code);
      task.state = fixHold ? 'needs_approver' : 'needs_approval';
    } else if (seen.asked) {
      task.asked = seen.asked;
      task.state = 'needs_answer';
    } else await this.finish(task, 'succeeded');
  }

  /** A task whose session key is gone: a fix task is suspended, any other ends `failed`. */
  private async lapse(task: Task): Promise<void> {
    if (task.fix) this.suspend(task);
    else await this.finish(task, 'failed', SESSION_EXPIRED_REASON);
  }

  private async finish(task: Task, state: TaskEnd['state'], reason?: string): Promise<void> {
    // A suspended task is ended too (cancel); only a finished one is left alone.
    if (!KEPT.has(task.state)) return;
    task.state = state;
    if (reason) task.reason = reason;
    await task.run
      .end({ state, ...(reason ? { errorCode: 'AI_TASK_FAILED' } : {}) })
      .catch(() => undefined);
    this.pruneFinished(task.owner, task.taskId);
  }
}

/** What one step reported: the command or card it paused on, or the failure it ended with. */
interface StepSeen {
  held?: HeldCall;
  asked?: AskedCard;
  failure?: string;
}

/** What a resumed step is handed beside the released call. */
type StepExtra = Pick<TaskStep, 'answered' | 'fix'>;

/** Keep an event of a step and note a hold or a failure it carries. */
function noteEvent(task: Task, event: AiEvent, seen: StepSeen): void {
  task.events.push(event);
  if (event.type === 'approval_required') {
    seen.held = {
      toolCallId: event.toolCallId,
      name: event.name,
      input: event.input,
      ...(event.code ? { code: event.code } : {}),
    };
  }
  if (event.type === 'question') {
    seen.asked = {
      toolCallId: event.toolCallId,
      approver: event.questions.some((q) => q.approver === true),
    };
  }
  if (event.type === 'error') seen.failure = event.message;
}

function viewOf(task: Task): TaskView {
  return {
    taskId: task.taskId,
    state: task.state,
    ...(task.reason ? { reason: task.reason } : {}),
    events: task.events.length,
    ...(task.fix ? { fix: task.fix } : {}),
    ...(task.asked ? { asked: task.asked } : {}),
    ...(task.held
      ? {
          heldCall: {
            toolCallId: task.held.toolCallId,
            ...(task.held.code ? { code: task.held.code } : {}),
          },
        }
      : {}),
  };
}
