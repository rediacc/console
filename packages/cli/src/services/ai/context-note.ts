/**
 * The executor's AI context note (Design 3 and 4 of agent/plans/PLAN-ai-context-feedback.md).
 *
 * When a used console conversation loses focus, the account worker asks this module for a short,
 * general note on what slowed the session down at the start. The draft comes from the trace, never
 * from content: each run row of the conversation (its contract path, state, exit code, error code
 * and the code's origin in the contract) and each typed refusal (its code and the path it asked
 * for). No command output, no message text and no argument reaches the model. The model answers
 * under the fixed {@link CONTEXT_NOTE_PROMPT} with strict JSON; an empty trace, a reply with
 * nothing to say and a reply outside the shape are all no note.
 *
 * The refusal is deterministic, not redaction: a draft that names anything the executor holds
 * (every resource name of the decrypted config, every non-public sensitive value, the principal's
 * org id, user id, email and team), a draft `scrubText` would change, and a draft citing a command
 * path absent from the contract are refused outright, never patched. The account worker repeats the
 * schema and scrubText rules and adds the names only it holds, and the user reads the exact text
 * before anything is sent.
 */

import {
  AI_CONTEXT_COMMAND_PATH,
  type AiContextDraftRequest,
  type AiContextDraftResponse,
  type AiContextNote,
  type AiContextRunRow,
  aiContextNoteSchema,
  isCommandPathCite,
  scrubText,
} from '@rediacc/shared';
import {
  CLI_CONTRACT,
  type ContractErrorCode,
  type ErrorOrigin,
  getCommand,
} from '@rediacc/shared/cli-contract';
import { type RdcConfig, walkSensitive } from '@rediacc/shared/config-schema';
import { omitKey } from '@rediacc/shared/utils/omit-key';
import { generateText, type LanguageModel } from 'ai';
import { z } from 'zod';
import { toolRequestId } from '../serve/ai-chat-tools.js';
import { SHORT_ANSWER_MAX_OUTPUT_TOKENS, shortAnswerOptions } from './provider.js';

/** One run of the trace: what the row says about the run, and nothing it ran on. */
export interface ContextTraceRun {
  /** The contract path; absent when the row's path is not shaped like one. */
  readonly pathKey?: string;
  /** Whether the contract has the path. */
  readonly known: boolean;
  readonly state: string;
  readonly exitCode?: number;
  readonly errorCode?: string;
  /** The contract's origin of the error code; absent for no code or one the contract does not know. */
  readonly origin?: ErrorOrigin;
}

/** One call refused before it ran. */
export interface ContextTraceRefusal {
  readonly code: string;
  readonly pathKey?: string;
  readonly known: boolean;
}

export interface ContextTrace {
  readonly runs: readonly ContextTraceRun[];
  readonly refusals: readonly ContextTraceRefusal[];
}

export interface ContextNoteDeps {
  /** The contract's error-code table, for each code's origin. */
  readonly errorCodes: readonly ContractErrorCode[];
  /** Whether the contract has a command path. */
  readonly hasCommand: (pathKey: string) => boolean;
  /** The run ids that belong to the caller's conversation start with this prefix. */
  readonly runScope: string;
  /** Every name the executor holds for the caller ({@link contextNoteNames}). */
  readonly names: readonly string[];
  /** The model's raw reply to the trace under {@link CONTEXT_NOTE_PROMPT}. */
  readonly ask: (trace: ContextTrace) => Promise<string>;
}

const ERROR_CODE = /^[A-Z][A-Z0-9_]{1,63}$/;
const STATE = /^[a-z_]{1,32}$/;

/** The path when it is shaped like a contract path, else nothing: a path that is not one may carry a name. */
function pathOf(pathKey: string | undefined): string | undefined {
  return pathKey && pathKey.length <= 128 && AI_CONTEXT_COMMAND_PATH.test(pathKey)
    ? pathKey
    : undefined;
}

function traceRun(row: AiContextRunRow, deps: ContextNoteDeps): ContextTraceRun {
  const pathKey = pathOf(row.pathKey);
  const errorCode = row.errorCode && ERROR_CODE.test(row.errorCode) ? row.errorCode : undefined;
  const origin = errorCode
    ? deps.errorCodes.find((entry) => entry.code === errorCode)?.origin
    : undefined;
  return {
    ...(pathKey ? { pathKey } : {}),
    known: pathKey !== undefined && deps.hasCommand(pathKey),
    state: STATE.test(row.state) ? row.state : 'unknown',
    ...(row.exitCode === undefined ? {} : { exitCode: row.exitCode }),
    ...(errorCode ? { errorCode } : {}),
    ...(origin ? { origin } : {}),
  };
}

/**
 * The trace of one conversation: its run rows that belong to the conversation (once each) and its
 * typed refusals. A row of another conversation is dropped, never read.
 */
export function buildContextTrace(
  request: Pick<AiContextDraftRequest, 'runs' | 'refusals'>,
  deps: ContextNoteDeps
): ContextTrace {
  const seen = new Set<string>();
  const runs: ContextTraceRun[] = [];
  for (const row of request.runs) {
    if (!row.runId.startsWith(deps.runScope) || seen.has(row.runId)) continue;
    seen.add(row.runId);
    runs.push(traceRun(row, deps));
  }
  const refusals = request.refusals.map((refusal): ContextTraceRefusal => {
    const pathKey = pathOf(refusal.pathKey);
    return {
      code: refusal.code,
      ...(pathKey ? { pathKey } : {}),
      known: pathKey !== undefined && deps.hasCommand(pathKey),
    };
  });
  return { runs, refusals };
}

/** The principal fields whose values a note must never carry. */
export interface ContextNotePrincipal {
  readonly orgId: string;
  readonly userId: string;
  readonly userEmail: string;
  readonly teamId?: string | null;
  readonly teamSlug?: string;
}

function stringLeaves(value: unknown, into: Set<string>): void {
  if (typeof value === 'string') {
    into.add(value);
  } else if (Array.isArray(value)) {
    for (const item of value) stringLeaves(item, into);
  } else if (value && typeof value === 'object') {
    for (const child of Object.values(value)) stringLeaves(child, into);
  }
}

function addKeys(record: Record<string, unknown> | undefined, into: Set<string>): void {
  for (const key of Object.keys(record ?? {})) into.add(key);
}

/** Machine keys and everything a machine row names: address, user, mount path, domain, cluster, strategies. */
function addMachines(resources: NonNullable<RdcConfig['resources']>, into: Set<string>): void {
  for (const [name, machine] of Object.entries(resources.machines ?? {})) {
    into.add(name);
    stringLeaves(
      [
        machine.ip,
        machine.user,
        machine.datastore,
        machine.infra?.publicIPv4,
        machine.infra?.publicIPv6,
        machine.infra?.privateAddress,
        machine.infra?.baseDomain,
        machine.cluster?.cluster,
        machine.cluster?.pool,
        machine.backupStrategies,
      ],
      into
    );
  }
}

function addRepositories(resources: NonNullable<RdcConfig['resources']>, into: Set<string>): void {
  for (const [family, entry] of Object.entries(resources.repositories ?? {})) {
    into.add(family);
    for (const tag of Object.keys(entry.tags)) into.add(`${family}:${tag}`);
  }
  for (const archived of resources.deletedRepositories ?? []) {
    into.add(archived.name);
    into.add(`${archived.name}:${archived.tag}`);
  }
}

/** Datastores with their backend names, backup strategies with their destination stores. */
function addStores(resources: NonNullable<RdcConfig['resources']>, into: Set<string>): void {
  for (const [name, store] of Object.entries(resources.datastores ?? {})) {
    into.add(name);
    // The backend `kind` (`local`, `rbd`) is an enum word, not a name the executor holds.
    const backend = omitKey(store.backend, 'kind');
    stringLeaves([backend, store.cluster, store.parent], into);
  }
  for (const [name, strategy] of Object.entries(resources.backupStrategies ?? {})) {
    into.add(name);
    for (const destination of strategy.destinations) {
      stringLeaves([destination.target, destination.from], into);
    }
  }
}

/**
 * Every name the executor holds for the caller (Design 4): machine keys and their addresses and
 * users, datastores, repository and family names, backup strategies and their destination stores,
 * cloud providers, clusters, the team, every non-public sensitive value of the config, and the
 * principal's org id, user id, email and team. The `local` backend kind is a word, not a name, and
 * is left out with the other public enum values the walk yields.
 */
export function contextNoteNames(config: RdcConfig, principal: ContextNotePrincipal): string[] {
  const names = new Set<string>();
  const resources = config.resources ?? {};
  addMachines(resources, names);
  addRepositories(resources, names);
  addStores(resources, names);
  addKeys(resources.cloudProviders, names);
  addKeys(resources.clusters, names);
  stringLeaves([config.account?.team, config.defaults?.machine], names);
  // The enum words (`local`, `rbd`) come out of the walk only: a machine, datastore or repository
  // that is really called `local` stays held, since it was added by name above.
  const walked = new Set<string>();
  for (const { value, meta } of walkSensitive(config)) {
    if (meta.kind !== 'public') stringLeaves(value, walked);
  }
  walked.delete('local');
  walked.delete('rbd');
  for (const name of walked) names.add(name);
  stringLeaves(
    [principal.orgId, principal.userId, principal.userEmail, principal.teamId, principal.teamSlug],
    names
  );
  return [...names].filter((name) => name.trim() !== '');
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Names of this length or more are refused as substrings; shorter ones only as whole tokens. */
const SUBSTRING_MIN = 3;

/** Whether `text` carries any of `names`, ignoring case. */
export function namesAny(text: string, names: readonly string[]): boolean {
  const lower = text.toLowerCase();
  return names.some((raw) => {
    const name = raw.toLowerCase();
    if (name.length >= SUBSTRING_MIN) return lower.includes(name);
    return new RegExp(`(?<![a-z0-9])${escapeRegExp(name)}(?![a-z0-9])`).test(lower);
  });
}

/** The Design 4 refusal of a parsed note, or undefined when the note may be staged. */
export function contextNoteRefusal(
  note: AiContextNote,
  deps: Pick<ContextNoteDeps, 'names' | 'hasCommand'>
): string | undefined {
  const texts = [note.suggestion, ...note.cites];
  if (texts.some((text) => namesAny(text, deps.names))) {
    return 'The draft names something the executor holds for this config or principal.';
  }
  if (texts.some((text) => scrubText(text) !== text)) {
    return 'The draft carries text the feedback scrubber would redact.';
  }
  if (note.cites.some((cite) => isCommandPathCite(cite) && !deps.hasCommand(cite))) {
    return 'The draft cites a command path the contract does not have.';
  }
  return undefined;
}

const ReplySchema = z.strictObject({
  nothing: z.boolean(),
  category: z.string(),
  suggestion: z.string(),
  cites: z.array(z.string()),
});

/** The note a reply carries, or undefined for a reply with nothing to say or outside the shape. */
export function parseContextNoteReply(text: string): AiContextNote | undefined {
  try {
    const reply = ReplySchema.safeParse(JSON.parse(text));
    if (!reply.success || reply.data.nothing) return undefined;
    const { category, suggestion, cites } = reply.data;
    const note = aiContextNoteSchema.safeParse({ category, suggestion, cites });
    return note.success ? note.data : undefined;
  } catch {
    return undefined;
  }
}

const nothing = (reason: string): AiContextDraftResponse => ({ outcome: 'nothing', reason });

/** The executor's answer to one draft request. Never throws: a failure to draft is no note. */
export async function draftContextNote(
  request: Pick<AiContextDraftRequest, 'runs' | 'refusals'>,
  deps: ContextNoteDeps
): Promise<AiContextDraftResponse> {
  const trace = buildContextTrace(request, deps);
  if (trace.runs.length === 0 && trace.refusals.length === 0) {
    return nothing('The conversation has no runs or refusals to learn from.');
  }
  let reply: string;
  try {
    reply = await deps.ask(trace);
  } catch {
    return nothing('The model could not be asked.');
  }
  const note = parseContextNoteReply(reply.trim());
  if (!note) return nothing('The model had nothing general to say, or answered outside the shape.');
  const refused = contextNoteRefusal(note, deps);
  return refused ? { outcome: 'refused', reason: refused } : { outcome: 'note', note };
}

/**
 * The fixed prompt, held byte for byte by its golden test: a change to it is a reviewed change to
 * what every context note is drafted under.
 */
export const CONTEXT_NOTE_PROMPT = [
  'Review how an AI assistant session in the Rediacc console started.',
  'The input is JSON: the commands the session ran (contract path, whether the contract has it, state, exit code, error code and the origin of the code) and the calls refused before they ran (refusal code and the path asked for). It holds no command output and no user content.',
  'Decide whether something general slowed the session down at the start: a missing or unclear doc, a command name or description that misled, an incomplete tool description, or an error that did not say what to do next.',
  "The note is about Rediacc's docs, commands, tools and errors, never about the user's setup. Never name a machine, repository, datastore, team, organization, person, email address, IP address, hostname or path, not even one the input shows.",
  'Answer with JSON only, exactly {"nothing":false,"category":"docs"|"commands"|"tools"|"errors"|"other","suggestion":"<one paragraph of at most 500 characters>","cites":["<a command path such as repo up, or a docs slug such as guides/backups>"]}, with at most 8 cites, and nothing else.',
  'When nothing general slowed the session, answer exactly {"nothing":true,"category":"other","suggestion":"","cites":[]}.',
].join('\n');

/** The one model call: the trace under the fixed prompt. A provider failure throws, which is no note. */
export async function askContextNote(
  model: LanguageModel,
  trace: ContextTrace,
  abortSignal?: AbortSignal
): Promise<string> {
  const result = await generateText({
    model,
    system: CONTEXT_NOTE_PROMPT,
    prompt: JSON.stringify(trace),
    maxOutputTokens: SHORT_ANSWER_MAX_OUTPUT_TOKENS,
    ...shortAnswerOptions(model),
    ...(abortSignal ? { abortSignal } : {}),
  });
  return result.text;
}

/** The route's draft: the bundled contract, the conversation's run scope and the caller's names. */
export function draftContextNoteFor(
  request: AiContextDraftRequest,
  scope: { principal: ContextNotePrincipal; config: RdcConfig; model: LanguageModel },
  abortSignal?: AbortSignal
): Promise<AiContextDraftResponse> {
  return draftContextNote(request, {
    errorCodes: CLI_CONTRACT.errorCodes,
    hasCommand: (pathKey) => getCommand(pathKey) !== undefined,
    runScope: toolRequestId(request.conversationId, ''),
    names: contextNoteNames(scope.config, scope.principal),
    ask: (trace) => askContextNote(scope.model, trace, abortSignal),
  });
}
