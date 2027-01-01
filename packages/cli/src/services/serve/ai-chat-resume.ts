/**
 * The resume of a chat turn after an approval (operator report 2026-11-30, bench-eu).
 *
 * A turn that holds a command ends on its `approval_required` event, and an approval only leaves a
 * single-use grant for that exact command (approvals.ts). Nothing re-ran the held call: the page
 * showed the step as running forever, and a second click found the token spent. The page now sends
 * the next turn with `resume`, naming each approved call by its tool call id, tool and input. Each
 * one is run here through the chat's own tool, so `decide()`, the autonomy gate and the grant apply
 * exactly as on the first call, under the same tool call id, so the page's held step turns into the
 * run with its outcome. The grant is consumed by that run, so a held call runs once: a resume whose
 * grant is gone (spent, rejected, expired, or another argv) runs nothing and answers
 * `AI_APPROVAL_SPENT` instead of minting a fresh approval card. A call the autonomy gate allows
 * with no approval has no grant to consume, so a resume that names it runs it again. The model then reads each call and
 * its result as its own tool step and goes on from there.
 *
 * An answered form card resumes the same way, naming its `ask_form` call (agent/plans/PLAN-ai-ask-form.md
 * D5, D8): {@link runFormResume} runs the commands the form route approved (ai-form-routes.ts), in
 * form order, through the chat's own tool path (decide(), the gate, the grant, the audited
 * dispatch), each secret taken once from its handle into the in-process input for that one dispatch,
 * and stops at the first command that does not succeed. Every output, event and error is scrubbed
 * of each secret (raw, base64 and URL-encoded) before the page or the model reads it, a
 * secret-bearing run keeps no stored result, and the model reads one `ask_form` result: each
 * command's masked values (a secret only as `provided` or `empty`), the fields the user edited and
 * how the command ended (shared form.ts `formToolResult`).
 */

import {
  AI_ASK_FORM_TOOL,
  type AiAskedForm,
  type AiFormAnswerRecord,
  type AiFormCommandRun,
  type AskFormInput,
  formLayoutOf,
  formToolResult,
} from '@rediacc/shared/ai/form';
import { layoutAsks } from '@rediacc/shared/ai/form-asks';
import { cliLineOf } from '@rediacc/shared/ai/suggestion';
import { type ContractCommand, getCommand } from '@rediacc/shared/cli-contract';
import type { AiApprovalCommand, AiEvent } from '@rediacc/shared/cli-contract/wire';
import { listProxyTools } from '@rediacc/shared/mcp/registry';
import type { ModelMessage, ToolSet } from 'ai';
import type { AiApprovals } from '../ai/approvals.js';
import { formAsksOf } from '../ai/form-blueprints.js';
import type { AiForms } from '../ai/form-ledger.js';
import { stateOnceMade } from '../ai/guards/state.js';
import { modelOutputOf } from '../ai/tool-results.js';
import {
  type AiToolResult,
  type AiToolSpec,
  approvalResultOf,
  COMMAND_REJECTED,
  toolResultEventOf,
  VIEW_SWITCHES,
} from '../ai/tools.js';
import type { FormIssuer } from '../ai/ui-tools.js';
import { fenceUntrusted } from '../ai/untrusted.js';
import type { RequestProof } from '../core/request-context.js';
import { formSubCallId } from './ai-chat-history-runs.js';
import { type ChatToolHost, runFormCommand } from './ai-chat-tools.js';
import type { AiFormAnswers } from './ai-form-answers.js';
import { createSessionRedactor, scrubSecrets } from './ai-redactor.js';
import { entriesOfForm, secretAnswers } from './form-install.js';
import type { PlannedCommand } from './form-plan.js';
import type { SessionPrincipal } from './sessions.js';
import { currentRunConfig } from './sliced-config.js';

/** The code of a resumed call whose approval grant is gone, so nothing ran. */
export const AI_APPROVAL_SPENT = 'AI_APPROVAL_SPENT';

/** One approved call the page asks the turn to run before the model goes on. */
export interface ResumedCall {
  toolCallId: string;
  tool: string;
  input: Record<string, unknown>;
}

const spent = (tool: string) => ({
  status: 'refused' as const,
  code: AI_APPROVAL_SPENT,
  reason: `The approval of this ${tool} call was already used, rejected or has expired, so nothing ran. An approved command runs once; ask again to run it.`,
});

/** A tool's execute as a resumed call invokes it; a ToolSet types each input as its own. */
type ResumeExecute = (
  input: Record<string, unknown>,
  options: { toolCallId: string; messages: ModelMessage[]; abortSignal?: AbortSignal }
) => unknown;

/** The output of one resumed call: its run, its refusal, or AI_APPROVAL_SPENT when its grant is gone. */
async function outputOf(
  host: { tools: ToolSet; abortSignal?: AbortSignal },
  call: ResumedCall
): Promise<unknown> {
  const { toolCallId, tool: toolName, input } = call;
  // The resumed call's input is checked by the tool itself, as on the first call.
  const execute = host.tools[toolName]?.execute as ResumeExecute | undefined;
  if (!execute) {
    return {
      status: 'refused',
      code: COMMAND_REJECTED,
      reason: `There is no ${toolName} tool to resume.`,
    };
  }
  let output: unknown;
  try {
    output = await execute(input, {
      toolCallId,
      messages: [],
      ...(host.abortSignal ? { abortSignal: host.abortSignal } : {}),
    });
  } catch (error) {
    output = { status: 'failed', error: error instanceof Error ? error.message : String(error) };
  }
  // No grant: the call is not run, and no fresh approval card is minted for it.
  return approvalResultOf(output) ? spent(toolName) : output;
}

/**
 * Run each approved call through `tools`, emitting its `tool_call` and `tool_result` events, and
 * return the model messages that record the calls and their results.
 */
export async function runResumedCalls(
  calls: readonly ResumedCall[],
  host: {
    tools: ToolSet;
    emit: (event: AiEvent) => void;
    commandLineOf?: (name: string, input: unknown) => string | undefined;
    abortSignal?: AbortSignal;
    /** Runs an answered form's `ask_form` call and answers its call and result messages. */
    formResume?: (call: ResumedCall) => Promise<ModelMessage[]>;
  }
): Promise<ModelMessage[]> {
  const messages: ModelMessage[] = [];
  for (const call of calls) {
    if (host.abortSignal?.aborted) break;
    if (call.tool === AI_ASK_FORM_TOOL && host.formResume) {
      messages.push(...(await host.formResume(call)));
      continue;
    }
    const { toolCallId, tool: toolName, input } = call;
    const commandLine = host.commandLineOf?.(toolName, input);
    host.emit({
      type: 'tool_call',
      toolCallId,
      name: toolName,
      input,
      ...(commandLine ? { commandLine } : {}),
    });
    const output = await outputOf(host, call);
    host.emit(toolResultEventOf({ toolCallId, output }));
    messages.push(
      { role: 'assistant', content: [{ type: 'tool-call', toolCallId, toolName, input }] },
      {
        role: 'tool',
        content: [{ type: 'tool-result', toolCallId, toolName, output: modelOutputOf(output) }],
      }
    );
  }
  return messages;
}

/** The code of a resume naming a form this executor holds no answer for. */
export const AI_FORM_NOT_ANSWERED = 'AI_FORM_NOT_ANSWERED';

// ─── Form secrets ─────────────────────────────────────────────────────────────────

/** The one redactor of the executor masks the form path's secrets too (ai-redactor.ts). */
export { scrubSecrets };

/** The command with each secret field filled from `values`, for the one dispatch that runs it. */
export function filledCommandOf(
  masked: AiApprovalCommand,
  values: ReadonlyMap<string, string>
): AiApprovalCommand {
  const fill = (bag: Record<string, unknown>) =>
    Object.fromEntries(Object.entries(bag).map(([k, v]) => [k, values.get(k) ?? v]));
  return { ...masked, params: fill(masked.params), positionals: fill(masked.positionals) };
}

// ─── Form resume ──────────────────────────────────────────────────────────────────

/** The tool spec a form command runs under: its plain registry tool's name when it has one. */
export function formSpecOf(entry: ContractCommand): AiToolSpec {
  const registry = listProxyTools().find(
    (tool) => tool.command === entry.pathKey && VIEW_SWITCHES[tool.name] === undefined
  );
  const names = [
    ...entry.positionals.map((p) => p.name),
    ...entry.options.map((o) => o.long.replaceAll('-', '_')),
  ];
  return {
    name: registry?.name ?? entry.pathKey.replaceAll(' ', '_'),
    command: entry.pathKey,
    attachWindow: false,
    inputSchema: { type: 'object', properties: Object.fromEntries(names.map((n) => [n, {}])) },
  };
}

/** A command as tool input: positionals by name, options by their underscored long name. */
function inputOf(command: AiApprovalCommand): Record<string, unknown> {
  return {
    ...command.positionals,
    ...Object.fromEntries(
      Object.entries(command.params).map(([long, value]) => [long.replaceAll('-', '_'), value])
    ),
  };
}

/** What the resume of one form runs with: the turn's session, the ledgers, and the chat's own tool path. */
export interface FormResumeHost {
  principal: SessionPrincipal;
  conversationId: string;
  forms: AiForms;
  answers: AiFormAnswers;
  /** Run one command through the chat's tool path; `store: false` keeps no stored result of it. */
  run: (
    spec: AiToolSpec,
    input: Record<string, unknown>,
    call: { toolCallId: string; abortSignal?: AbortSignal },
    options: { store: boolean; scrub: <T>(value: T) => T; proof?: RequestProof }
  ) => Promise<AiToolResult>;
  /** Withdraw a grant the run did not spend, so no later call can take it. */
  revokeGrant: (command: AiApprovalCommand) => void;
  emit: (event: AiEvent) => void;
  /** Told the form whose answer the resume runs, so the stored reply keeps it (never its token). */
  onAnswered?: (asked: AiAskedForm) => void;
  /** One command of the form ran to its end: what it made is expected by the ones after it. */
  onRan?: (ran: PlannedCommand, after: readonly PlannedCommand[]) => Promise<void>;
  /** Told which commands of the form did not succeed, by index, so that the next form gets their values back. */
  onSettled?: (toolCallId: string, open: number[]) => void;
  abortSignal?: AbortSignal;
}

const isDone = (run: AiFormCommandRun | undefined): boolean =>
  run?.outcome === 'ok' || run?.outcome === 'warnings';

/** What the model reads beside a form of which something did not succeed. */
const KEPT =
  'What the user entered is kept. If they should try again, call ask_form with only the commands that did not succeed and leave out what they entered: it is filled in for them, all but a secret. Never ask them to type it again.';

/** Beside a list of changes that ran whole. */
const LIST_RAN =
  'The user pressed Start and every step ran. Run none of them again. If the intro names calls that come after the list, make them now; else tell the user how it ended, with what they asked to know.';

/** The same beside a list of changes, which nobody filled in. */
const LIST_STOPPED =
  'The list stopped at the first step that did not succeed. Tell the user which steps ran, which one failed and why, and which did not run. If they want the rest, call change_list with only what is still to do.';

/** How a run ended, as the form's result names it. */
function runOf(result: AiToolResult): AiFormCommandRun {
  switch (result.status) {
    case 'ok':
    case 'warnings':
      return { outcome: result.status, output: result.output };
    case 'failed':
      return {
        outcome: 'failed',
        ...(result.errorCode ? { why: result.errorCode } : {}),
        output: result.output,
      };
    case 'running':
      return { outcome: 'running', why: result.note, output: result.output };
    default:
      return { outcome: 'refused', why: result.reason };
  }
}

/** A result the page and the model may read: a hold's command (which carries the filled argv) never leaves. */
function readable(result: AiToolResult): AiToolResult {
  return result.status === 'approval_required'
    ? { status: 'refused', code: result.code, reason: result.reason }
    : result;
}

/** Run one approved command of the form with its secrets, scrubbed; its run, and whether the form goes on. */
async function runPlanned(
  host: FormResumeHost,
  toolCallId: string,
  index: number,
  planned: PlannedCommand & { masked: AiApprovalCommand }
): Promise<AiFormCommandRun> {
  try {
    return await runWithSecrets(host, toolCallId, index, planned);
  } finally {
    // Every exit, a refused handle and a throw included, withdraws the grant the submit left.
    host.revokeGrant(planned.masked);
  }
}

/** The secrets of a planned command taken once from their handles, or the refusal of the first that is gone. */
function takenSecrets(
  host: FormResumeHost,
  toolCallId: string,
  index: number,
  planned: PlannedCommand & { masked: AiApprovalCommand }
): Map<string, string> | AiFormCommandRun {
  const values = new Map<string, string>();
  for (const { field, handle } of planned.secrets) {
    const taken = host.forms.takeSecret(handle, {
      principal: host.principal,
      conversationId: host.conversationId,
      toolCallId,
      command: index,
      field,
      argv: planned.masked,
    });
    if (!taken.ok) return { outcome: 'refused', why: taken.message };
    values.set(field, taken.value);
  }
  return values;
}

/** One planned command run with its secrets, scrubbed; {@link runPlanned} withdraws its grant. */
async function runWithSecrets(
  host: FormResumeHost,
  toolCallId: string,
  index: number,
  planned: PlannedCommand & { masked: AiApprovalCommand }
): Promise<AiFormCommandRun> {
  const { masked } = planned;
  const values = takenSecrets(host, toolCallId, index, planned);
  if (!(values instanceof Map)) return tellNotRun(host, toolCallId, index, planned, values);
  const entry = getCommand(masked.pathKey) as ContractCommand;
  const secrets = [...values.values()];
  const redactor = createSessionRedactor({
    secrets: [...values].map(([field, value]) => ({ value, label: `form/${field}` })),
  });
  const scrub = <T>(value: T): T => redactor.scrub(value);
  const spec = formSpecOf(entry);
  const subId = formSubCallId(toolCallId, index);
  host.emit({
    type: 'tool_call',
    toolCallId: subId,
    name: spec.name,
    input: inputOf(masked),
    commandLine: cliLineOf(masked),
  });
  let result: AiToolResult;
  try {
    const filled = filledCommandOf(masked, values);
    const answers = secretAnswers(masked.pathKey, values);
    const proof = planned.proof && { ...planned.proof, ...(answers ? { secrets: answers } : {}) };
    result = scrub(
      readable(
        await host.run(
          spec,
          inputOf(filled),
          {
            toolCallId: subId,
            ...(host.abortSignal ? { abortSignal: host.abortSignal } : {}),
          },
          { store: secrets.length === 0, scrub, ...(proof ? { proof } : {}) }
        )
      )
    );
  } catch (error) {
    result = {
      status: 'failed',
      exitCode: 1,
      // A thrown run is still tool output: fenced, through the redactor of this run's secrets.
      output: fenceUntrusted(error instanceof Error ? error.message : String(error), redactor).text,
    };
  }
  host.emit(toolResultEventOf({ toolCallId: subId, output: result }));
  return runOf(result);
}

/** What a resume answers for a form this executor holds no answer for: nothing ran. */
const NOT_ANSWERED = {
  status: 'refused',
  code: AI_FORM_NOT_ANSWERED,
  reason:
    'No answer to this form is waiting, so nothing ran: it was already used, has expired, or the executor restarted. Ask with the form again.',
};

/** The code of a form command that never started: a field is empty, it was refused, or one before it did not succeed. */
const AI_FORM_COMMAND_NOT_RUN = 'AI_FORM_COMMAND_NOT_RUN';

/** Show a command that never started with its reason, live and in the stored reply, as a run shows its end. */
function tellNotRun(
  host: FormResumeHost,
  toolCallId: string,
  index: number,
  { masked, shown = masked }: PlannedCommand,
  run: AiFormCommandRun
): AiFormCommandRun {
  const entry = shown && getCommand(shown.pathKey);
  if (!shown || !entry || !run.why) return run;
  const subId = formSubCallId(toolCallId, index);
  host.emit({
    type: 'tool_call',
    toolCallId: subId,
    name: formSpecOf(entry).name,
    input: inputOf(shown),
    commandLine: cliLineOf(shown),
  });
  const output = { status: 'refused', code: AI_FORM_COMMAND_NOT_RUN, reason: run.why };
  host.emit(toolResultEventOf({ toolCallId: subId, output }));
  return run;
}

/** One planned command's run: its settled outcome, or its run with its secrets. */
function runOne(
  host: FormResumeHost,
  toolCallId: string,
  index: number,
  planned: PlannedCommand
): Promise<AiFormCommandRun> {
  const { masked } = planned;
  if (planned.settled || !masked) {
    const run = planned.settled ?? { outcome: 'not_run' as const };
    return Promise.resolve(tellNotRun(host, toolCallId, index, planned, run));
  }
  return runPlanned(host, toolCallId, index, { ...planned, masked });
}

/** Why the commands after one that did not succeed are not tried. */
function stoppedBy(planned: PlannedCommand, { outcome }: AiFormCommandRun): string {
  const { pathKey } = planned.masked ?? planned.shown ?? {};
  const name = pathKey ? `"rdc ${pathKey}"` : 'the command';
  if (outcome === 'running') return `not run, since ${name} before it still runs`;
  return `not run, since ${name} before it did not ${outcome === 'failed' ? 'succeed' : 'run'}`;
}

/** Withdraw the grant of every command of a plan; withdrawing a spent grant changes nothing. */
function revokeAll(host: FormResumeHost, plan: readonly PlannedCommand[]): void {
  for (const { masked } of plan) if (masked) host.revokeGrant(masked);
}

/** One command of a form when its turn comes: left out by the person, held up by one before it, or run. */
function runInTurn(
  host: FormResumeHost,
  toolCallId: string,
  index: number,
  planned: PlannedCommand,
  stopped: string | undefined
): Promise<AiFormCommandRun> {
  const { skipped, settled } = planned;
  if (skipped && settled) return Promise.resolve(settled);
  if (stopped === undefined) return runOne(host, toolCallId, index, planned);
  // An empty field of its own is the nearer reason.
  const run = settled ?? { outcome: 'not_run' as const, why: stopped };
  return Promise.resolve(tellNotRun(host, toolCallId, index, planned, run));
}

/** Each command of an answered form in order; the first that does not succeed stops the rest. */
async function runAnswered(
  host: FormResumeHost,
  toolCallId: string,
  plan: readonly PlannedCommand[]
): Promise<AiFormCommandRun[]> {
  const runs: AiFormCommandRun[] = [];
  let stopped: string | undefined;
  try {
    for (const [index, planned] of plan.entries()) {
      if (host.abortSignal?.aborted) stopped ??= 'not run, since the turn was stopped';
      const run = await runInTurn(host, toolCallId, index, planned, stopped);
      if (!planned.skipped && !isDone(run)) stopped ??= stoppedBy(planned, run);
      if (isDone(run)) await host.onRan?.(planned, plan.slice(index + 1));
      runs.push(run);
    }
  } finally {
    // A command the form never reached (after a failure, an abort or a throw) leaves no grant behind.
    revokeAll(host, plan);
  }
  return runs;
}

/** What the model reads beside the runs of a submitted form; nothing for a form that ran whole, or a cancelled one. */
export function noteOf(
  { kind }: AskFormInput,
  status: AiFormAnswerRecord['status'],
  open: number
): { note?: string } {
  if (status !== 'submitted') return {};
  if (kind === 'changes') return { note: open > 0 ? LIST_STOPPED : LIST_RAN };
  return open > 0 ? { note: KEPT } : {};
}

/**
 * Run the answered form the `ask_form` call `call` names, and answer the model messages that record
 * the call and its one result. A form this executor holds no answer for (spent, expired, or lost
 * with a restart) runs nothing and says so, so the card asks again.
 */
export async function runFormResume(
  call: ResumedCall,
  host: FormResumeHost
): Promise<ModelMessage[]> {
  const { toolCallId } = call;
  const answered = host.answers.take(host.principal, host.conversationId, toolCallId);
  let output: unknown = NOT_ANSWERED;
  if (answered) {
    const layout = {
      ...formLayoutOf(answered.asked, entriesOfForm(answered.asked)),
      ...layoutAsks(answered.asked, formAsksOf),
    };
    host.onAnswered?.({ toolCallId, form: answered.asked, layout });
    const runs = await runAnswered(host, toolCallId, answered.plan);
    const open = answered.record.commands.flatMap(({ skipped }, index) =>
      skipped || isDone(runs[index]) ? [] : [index]
    );
    host.onSettled?.(toolCallId, open);
    output = {
      ...formToolResult(answered.record, runs),
      ...noteOf(answered.asked, answered.record.status, open.length),
    };
  }
  const input = answered?.asked ?? {};
  return [
    {
      role: 'assistant',
      content: [{ type: 'tool-call', toolCallId, toolName: AI_ASK_FORM_TOOL, input }],
    },
    {
      role: 'tool',
      content: [
        {
          type: 'tool-result',
          toolCallId,
          toolName: AI_ASK_FORM_TOOL,
          output: modelOutputOf(output),
        },
      ],
    },
  ];
}

/**
 * What a command of a form made is no surprise to the ones after it: they were approved together, when it was not there yet.
 * Read right after the command, so that whatever moves later still stops them.
 */
async function expectMade(
  approvals: Pick<AiApprovals, 'expectState'>,
  { session, conversationId }: ChatToolHost,
  { masked }: PlannedCommand,
  after: readonly PlannedCommand[]
): Promise<void> {
  const entry = masked && getCommand(masked.pathKey);
  if (!masked || !entry) return;
  const { principal } = session.handle;
  const config = currentRunConfig(session.handle.config);
  for (const later of after) {
    if (!later.approved || !later.masked) continue;
    const { call, state: seen } = later.approved;
    const now = await stateOnceMade({ entry, command: masked }, { ...call, config }, seen);
    if (now) approvals.expectState?.(principal, conversationId, later.masked, { seen, now });
  }
}

/**
 * The form card's part of one chat turn: whether it offers `ask_form` (a page answers the card, on
 * the caller's own config only), the token issuer of a card it shows, and the resume of an answered
 * form through the turn's own tool host.
 */
export function formTurnOf(
  ledgers: {
    forms: AiForms;
    answers: AiFormAnswers;
    approvals: Pick<AiApprovals, 'revokeGrant' | 'expectState'>;
  },
  streamed: boolean,
  host: ChatToolHost,
  io: Pick<FormResumeHost, 'emit' | 'onAnswered' | 'onSettled' | 'abortSignal'>
) {
  const { forms, answers, approvals } = ledgers;
  const { principal } = host.session.handle;
  const { conversationId } = host;
  const offered = streamed && host.session.handle.grantId === '';
  const resumeHost: FormResumeHost = {
    principal,
    conversationId,
    forms,
    answers,
    run: (spec, input, call, options) => runFormCommand(host, spec, input, call, options),
    revokeGrant: (command) => approvals.revokeGrant(principal, conversationId, command),
    onRan: (ran, after) => expectMade(approvals, host, ran, after),
    ...io,
  };
  const issueForm: FormIssuer = ({ toolCallId, form }) =>
    forms.issueForm(principal, conversationId, toolCallId, form);
  return {
    offered,
    issuer: offered ? { issueForm } : {},
    resume: (call: ResumedCall) => runFormResume(call, resumeHost),
  };
}
