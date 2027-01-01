/**
 * The executor's AI conversation recorder (D7 and D8 of agent/plans/PLAN-console-ai-assistant.md).
 *
 * Each message of a console AI chat is sealed here, in the executor, under the session's config
 * key (packages/shared/src/ai/seal.ts) and posted with the executor token to the account server's
 * `POST /console/ai/messages`, which stores ciphertext only. A message carries its parent id and its
 * seq, so an edit or a regeneration is a sibling in the tree rather than an overwrite. The first
 * message of a conversation may carry its sealed title.
 *
 * Delivery never fails a turn: a missing key, a message the store would refuse, an unreachable
 * account server and every refusal are reported to `onFailure` and dropped, and `record` always
 * resolves. Messages of one conversation are posted in order, so a child never reaches the account
 * server before its parent. Delivery retries twice on a network failure, a 5xx or a 429, the same
 * budget as the run recorder (serve/run-index.ts).
 *
 * {@link AiTranscripts} is what the chat route (serve/ai-routes.ts) records through. The chat body
 * carries the transcript as role and content pairs with no message ids, so each message's id is a
 * digest of its conversation, its parent's id, its role and its text: a chain, where the parent is
 * the message before it and the seq is its position. Recording the same transcript again yields
 * the same ids, which the store answers as no-ops; an edited message, or a regenerated reply, has
 * a new id under the same parent at the same seq, so the store keeps it as a sibling, and every
 * message after an edit follows on that new branch. The route waits for a turn's opening messages
 * before the model runs, so a page that reloads mid-turn finds the turn's question stored; the
 * account's approval route does not depend on the row (a full store never blocks an approval).
 * A reply carries the commands it ran (run refs, never output) and, when its turn failed, the
 * error, so the "Used in this session" panel and the failure both read the same after a reload; a
 * failed reply is recorded even with no text, and the page sends it back so the next question
 * chains under it.
 */

import { createHmac, hkdfSync, randomUUID } from 'node:crypto';
import { isSecretField } from '@rediacc/shared/ai/form-base';
import { type AiMessageBody, sealAiMessage, sealAiTitle } from '@rediacc/shared/ai/seal';
import { getCommand } from '@rediacc/shared/cli-contract';
import { deadlineFetch, describeFetchError } from '../serve/account-fetch.js';
import type { SessionPrincipal } from '../serve/sessions.js';
import { type AiUsageReport, createAiUsageReporter } from './usage.js';

/** Why a message cannot be sealed when the session's config holds no key. */
const NO_CONFIG_KEY =
  'the turn carries no conversation key for this conversation, so the message cannot be sealed';

/** The undelivered reason reported when the outcome carries none. */
const UNDELIVERED_REASON = 'the message was not delivered';

/** Where the executor posts sealed messages, relative to the account server. */
const AI_MESSAGES_PATH = '/account/api/v1/console/ai/messages';

/** Deliveries per message: the first attempt and two retries. */
export const AI_MESSAGE_ATTEMPTS = 3;

export interface AiMessageRecord {
  principal: SessionPrincipal;
  conversationId: string;
  /**
   * The conversation's owner when the principal writes into a conversation shared with them
   * read+reply: the sealed values' AAD names the owner, so every reader opens them alike.
   */
  ownerUserId?: string;
  /** Minted when absent. */
  messageId?: string;
  /** The message this one answers or replaces a sibling under; null for a conversation's root. */
  parentId: string | null;
  seq: number;
  body: AiMessageBody;
  /** The conversation title, sealed beside the message; sent with the first message only. */
  title?: string;
  /** The CEK generation the conversation key was derived at. */
  cekGeneration: number;
  /**
   * The conversation key (shared config-crypto scoped-keys.ts), read at sealing time so the
   * recorder never holds key material; never the CEK.
   */
  key: () => Promise<Uint8Array | undefined>;
}

interface AiRecordOutcome {
  messageId: string;
  /** Whether the account server accepted the message. */
  delivered: boolean;
  /** Why it was not delivered; absent once delivered. */
  reason?: string;
}

export interface AiRecorder {
  /** Seal and post one message. Resolves once it was delivered or given up on; never rejects. */
  record(message: AiMessageRecord): Promise<AiRecordOutcome>;
  /** Conversations with a delivery still in flight; a settled conversation is not counted. */
  pendingConversations(): number;
  /** The bound on reading a session's config key, in ms (the recorder's `keyTimeoutMs`); the transcript path reads the key under it too. */
  keyTimeoutMs?: number;
  /** Post one turn's model-call usage (usage.ts); resolves true once delivered, never rejects. */
  usage(report: AiUsageReport, onBehalfOfTokenId: string): Promise<boolean>;
}

/** How long a delivery waits for the session's config key before it gives up on the message. */
const AI_KEY_TIMEOUT_MS = 30_000;

/** The conversation key read through `read` within `timeoutMs`, or why there is none. */
async function readSessionKey(
  read: () => Promise<Uint8Array | undefined>,
  timeoutMs: number
): Promise<Uint8Array | string> {
  let timer: NodeJS.Timeout | undefined;
  try {
    const limit = new Promise<string>((resolve) => {
      timer = setTimeout(
        () => resolve('the conversation key read timed out, so the message cannot be sealed'),
        timeoutMs
      );
    });
    const answer = read().then((key) => key ?? NO_CONFIG_KEY);
    return await Promise.race([answer, limit]);
  } catch (error) {
    return `the session's config key could not be read: ${describeFetchError(error)}`;
  } finally {
    clearTimeout(timer);
  }
}

export interface AiRecorderOptions {
  /** Bound on reading the config key, so a stuck key read settles its chain entry. */
  keyTimeoutMs?: number;
  accountUrl: string;
  executorToken: string;
  fetchImpl?: typeof globalThis.fetch;
  /** Called for a message that was not delivered, with why. */
  onFailure?: (reason: string, message: { conversationId: string; messageId: string }) => void;
  /** Called for a usage report that was not delivered, with why. */
  onUsageFailure?: (reason: string, report: { conversationId: string; calls: number }) => void;
}

/**
 * What to do about a refusal whose account sentence names no action, by the account's error code;
 * the chat's warning card shows it after that sentence (serve/ai-turn-record.ts).
 */
const REFUSAL_HINTS: Readonly<Record<string, string>> = {
  AI_STALE_CEK_GENERATION:
    'Unlock the config again to save this conversation under the current key.',
  AI_CONFIG_STORE_MISSING: 'Set up config storage for the organization to save this conversation.',
};

/**
 * Why the account server did not take a message, as a sentence for the chat's warning card: the
 * account's own `error` sentence, a hint for a refusal the page can act on, and the code, rather
 * than the raw response body. A body that is not the account's JSON error shape, or whose
 * sentence is empty, is quoted, cut.
 */
function refusalReason(status: number, detail: string): string {
  let parsed: unknown;
  try {
    parsed = JSON.parse(detail);
  } catch {
    parsed = undefined;
  }
  const { error, code } = (parsed ?? {}) as { error?: unknown; code?: unknown };
  const said = typeof error === 'string' ? error.slice(0, 300).trim() : '';
  if (said === '' || typeof code !== 'string') {
    return `the account server answered ${status}${detail ? `: ${detail.slice(0, 200)}` : ''}`;
  }
  // Own keys only, so a code such as `toString` never reads an inherited member.
  const hint = Object.hasOwn(REFUSAL_HINTS, code) ? REFUSAL_HINTS[code] : undefined;
  const sentence = said.endsWith('.') ? said : `${said}.`;
  return `${sentence}${hint ? ` ${hint}` : ''} (${code}, HTTP ${status})`;
}

interface AttemptFailure {
  reason: string;
  retry: boolean;
}

/** The body `POST /console/ai/messages` takes: the message and its title sealed, ids in the clear. */
async function sealedWrite(
  message: AiMessageRecord,
  messageId: string,
  key: Uint8Array,
  onBehalfOfTokenId: string
) {
  const ctx = {
    orgId: message.principal.orgId,
    userId: message.ownerUserId ?? message.principal.userId,
    conversationId: message.conversationId,
    cekGeneration: message.cekGeneration,
  };
  const titleSealed =
    message.title === undefined ? undefined : await sealAiTitle(key, ctx, message.title);
  return {
    conversationId: message.conversationId,
    messageId,
    parentId: message.parentId,
    seq: message.seq,
    body: await sealAiMessage(
      key,
      ctx,
      { messageId, parentId: message.parentId, seq: message.seq },
      message.body
    ),
    cekGeneration: message.cekGeneration,
    ...(titleSealed === undefined ? {} : { titleSealed }),
    onBehalfOfTokenId,
  };
}

export function createAiRecorder(options: AiRecorderOptions): AiRecorder {
  const fetchImpl = deadlineFetch(options.fetchImpl ?? globalThis.fetch);
  const url = `${options.accountUrl.replace(/\/+$/, '')}${AI_MESSAGES_PATH}`;
  const chains = new Map<string, Promise<unknown>>();
  const usageReporter = createAiUsageReporter({
    accountUrl: options.accountUrl,
    executorToken: options.executorToken,
    ...(options.fetchImpl ? { fetchImpl: options.fetchImpl } : {}),
    ...(options.onUsageFailure ? { onFailure: options.onUsageFailure } : {}),
  });

  const report = (reason: string, conversationId: string, messageId: string): void => {
    try {
      options.onFailure?.(reason, { conversationId, messageId });
    } catch {
      // A reporter that throws must not reach the turn.
    }
  };

  async function attempt(body: string): Promise<AttemptFailure | undefined> {
    try {
      const response = await fetchImpl(url, {
        method: 'POST',
        headers: {
          authorization: `Bearer ${options.executorToken}`,
          'content-type': 'application/json',
        },
        body,
      });
      if (response.ok) return undefined;
      const detail = await response.text().catch(() => '');
      return {
        reason: refusalReason(response.status, detail),
        retry: response.status >= 500 || response.status === 429,
      };
    } catch (error) {
      return { reason: describeFetchError(error), retry: true };
    }
  }

  /** The session's config key, or why there is none. */
  function readKey(message: AiMessageRecord): Promise<Uint8Array | string> {
    return readSessionKey(message.key, options.keyTimeoutMs ?? AI_KEY_TIMEOUT_MS);
  }

  /** Seal the message; a reason string when it cannot be sealed. */
  async function seal(message: AiMessageRecord, messageId: string) {
    const tokenId = message.principal.tokenId;
    if (!tokenId) return 'the principal carries no token id to write on behalf of';
    const key = await readKey(message);
    if (typeof key === 'string') return key;
    try {
      return await sealedWrite(message, messageId, key, tokenId);
    } catch (error) {
      return `the message could not be sealed: ${error instanceof Error ? error.message : String(error)}`;
    }
  }

  async function deliver(message: AiMessageRecord, messageId: string): Promise<AiRecordOutcome> {
    const sealed = await seal(message, messageId);
    if (typeof sealed === 'string') {
      report(sealed, message.conversationId, messageId);
      return { messageId, delivered: false, reason: sealed };
    }
    const body = JSON.stringify(sealed);
    let failed: AttemptFailure | undefined;
    for (let n = 1; n <= AI_MESSAGE_ATTEMPTS; n++) {
      failed = await attempt(body);
      if (!failed?.retry) break;
    }
    if (!failed) return { messageId, delivered: true };
    report(failed.reason, message.conversationId, messageId);
    return { messageId, delivered: false, reason: failed.reason };
  }

  return {
    pendingConversations: () => chains.size,
    keyTimeoutMs: options.keyTimeoutMs ?? AI_KEY_TIMEOUT_MS,
    usage: (report, onBehalfOfTokenId) => usageReporter.report(report, onBehalfOfTokenId),
    record(message) {
      const messageId = message.messageId ?? randomUUID();
      const previous = chains.get(message.conversationId) ?? Promise.resolve();
      const next = previous.then(() => deliver(message, messageId));
      chains.set(message.conversationId, next);
      // A chain is kept while its delivery is pending, so ordering never depends on a size cap, and
      // dropped once it settles and is still the newest, so the map holds only in-flight work.
      const settle = (): void => {
        if (chains.get(message.conversationId) === next) chains.delete(message.conversationId);
      };
      next.then(settle, settle);
      return next.catch((error: unknown) => {
        const reason = describeFetchError(error);
        report(reason, message.conversationId, messageId);
        return { messageId, delivered: false, reason };
      });
    },
  };
}

/** How the messages of one turn are sealed: the CEK generation and a reader for the conversation key. */
export interface TranscriptKey {
  cekGeneration: number;
  key: () => Promise<Uint8Array | undefined>;
}

/** One message of a turn's transcript; an assistant reply may carry its runs and its failure. */
export interface TranscriptMessage {
  role: 'user' | 'assistant';
  content: string;
  runs?: AiMessageBody['runs'];
  error?: AiMessageBody['error'];
  suggestions?: AiMessageBody['suggestions'];
  /** Who wrote a user message, when the turn named its sender. */
  author?: AiMessageBody['author'];
  /** The commands the user ran from the console prompt before a user message, without output. */
  userRuns?: AiMessageBody['userRuns'];
  /** The question card an assistant reply asked. */
  question?: AiMessageBody['question'];
  /** The answers a user message gave to a question card. */
  questionAnswer?: AiMessageBody['questionAnswer'];
  /**
   * The reply's model steps: its tool calls, how each ended and the head of each output the model
   * read (shared ai/seal.ts, bounded per call and per reply), rebuilt as tool messages on the next
   * turn, so the next turn reads what a command answered after the executor's result store is gone.
   */
  steps?: AiMessageBody['steps'];
  /** The form card an assistant reply asked (never its token; PLAN-ai-ask-form D8). */
  form?: AiMessageBody['form'];
  /** The answer a user message gave to a form card: masked values; the recorder drops any secret value (see maskedAnswer). */
  formAnswer?: AiMessageBody['formAnswer'];
}

/** One chat turn as the route received it. */
export interface TranscriptTurn {
  principal: SessionPrincipal;
  conversationId: string;
  /** The owner of a conversation shared read+reply with the principal; absent for the principal's own. */
  ownerUserId?: string;
  /** The transcript so far, the user's message last. */
  messages: readonly TranscriptMessage[];
  key: TranscriptKey;
}

/**
 * What a reply carries beside its text: the commands it ran, why it failed, the guard's mark, and
 * the next commands it offered.
 */
export interface ReplyExtras {
  runs?: AiMessageBody['runs'];
  error?: AiMessageBody['error'];
  unverified?: true;
  cutShort?: true;
  suggestions?: AiMessageBody['suggestions'];
  /** The question card the reply put to the user; the turn ended on it. */
  question?: AiMessageBody['question'];
  /** The reply's model steps (see TranscriptMessage.steps). */
  steps?: AiMessageBody['steps'];
  /** The form card the reply asked, or whose answer its resume ran (see TranscriptMessage.form). */
  form?: AiMessageBody['form'];
}

/**
 * The sealed body of one transcript message: its role and text, a user message's author, and an
 * assistant's runs, failure and offers.
 */
function bodyOf(message: TranscriptMessage): AiMessageBody {
  const base = { role: message.role, text: message.content };
  return message.role === 'user'
    ? { ...base, ...userExtrasOf(message) }
    : { ...base, ...assistantExtrasOf(message) };
}

/**
 * A form answer with no secret value: the recorder does not trust its caller, so a value under a
 * secret field (the contract's `sensitive` flag or the name rule) leaves `values` and is kept as
 * provided, exactly as the answer record builder does.
 */
export function maskedAnswer(
  answer: NonNullable<AiMessageBody['formAnswer']>
): NonNullable<AiMessageBody['formAnswer']> {
  return {
    ...answer,
    commands: answer.commands.map((command) => {
      const entry = getCommand(command.pathKey);
      const leaked = Object.keys(command.values).filter((field) => isSecretField(entry, field));
      if (leaked.length === 0) return command;
      return {
        ...command,
        values: Object.fromEntries(
          Object.entries(command.values).filter(([field]) => !leaked.includes(field))
        ),
        secrets: {
          ...command.secrets,
          ...Object.fromEntries(leaked.map((field) => [field, 'provided' as const])),
        },
      };
    }),
  };
}

/** What a user message's body carries beside its text: its author, its runs, its answers. */
function userExtrasOf(message: TranscriptMessage): Partial<AiMessageBody> {
  return {
    ...(message.author ? { author: message.author } : {}),
    ...(message.userRuns && message.userRuns.length > 0 ? { userRuns: message.userRuns } : {}),
    ...(message.questionAnswer ? { questionAnswer: message.questionAnswer } : {}),
    ...(message.formAnswer ? { formAnswer: maskedAnswer(message.formAnswer) } : {}),
  };
}

/** What an assistant message's body carries beside its text: runs, failure, offers, question. */
function assistantExtrasOf(message: TranscriptMessage): Partial<AiMessageBody> {
  return {
    ...(message.runs && message.runs.length > 0 ? { runs: message.runs } : {}),
    ...(message.error ? { error: message.error } : {}),
    ...(message.suggestions && message.suggestions.length > 0
      ? { suggestions: message.suggestions }
      : {}),
    ...(message.question ? { question: message.question } : {}),
    ...(message.steps && message.steps.length > 0 ? { steps: message.steps } : {}),
    ...(message.form ? { form: message.form } : {}),
  };
}

/** The cards a reply put to the user: the next commands it offered, a question card, a form card. */
function replyCards(extras: ReplyExtras): Partial<AiMessageBody> {
  const { suggestions, question, form } = extras;
  return {
    ...(suggestions && suggestions.length > 0 ? { suggestions } : {}),
    ...(question ? { question } : {}),
    ...(form ? { form } : {}),
  };
}

/** The sealed body of an assistant reply: its text and model, and whichever extras it carries. */
function replyBody(text: string, model: string | undefined, extras: ReplyExtras): AiMessageBody {
  const { runs, error, unverified, cutShort, steps } = extras;
  return {
    role: 'assistant',
    text,
    ...(model ? { model } : {}),
    ...(runs && runs.length > 0 ? { runs } : {}),
    ...(error ? { error } : {}),
    ...(unverified ? { unverified: true as const } : {}),
    ...(cutShort ? { cutShort: true as const } : {}),
    ...replyCards(extras),
    ...(steps && steps.length > 0 ? { steps } : {}),
  };
}

/** The longest title taken from a conversation's first message, in characters. */
const TITLE_CHARS = 120;

/** Conversations whose delivered messages this executor remembers before it forgets the oldest. */
const REMEMBERED_CONVERSATIONS = 1000;

/** HKDF info of the transcript id key, so it is never the key a body or title is sealed under. */
const TRANSCRIPT_ID_INFO = 'rediacc ai transcript message id v1';

/** The key transcript message ids are computed under: an HKDF subkey of the conversation key. */
export function transcriptIdKey(conversationKey: Uint8Array): Uint8Array {
  return new Uint8Array(
    hkdfSync('sha256', conversationKey, new Uint8Array(0), TRANSCRIPT_ID_INFO, 32)
  );
}

/**
 * The id of a transcript message: an HMAC, under {@link transcriptIdKey}, of its conversation,
 * its parent's id (null for the root), its role and its text. Keyed, because the id travels in
 * the clear: the account server, which never holds the config key, cannot test a guessed text
 * against it. Only what the page sends back is covered (never the model name), so a reply recorded
 * at the end of one turn has the id the next turn computes for it. A config key rotation changes
 * every id, so a transcript recorded again after one starts a new branch from its root.
 */
export function transcriptMessageId(
  idKey: Uint8Array,
  conversationId: string,
  parentId: string | null,
  role: 'user' | 'assistant',
  text: string
): string {
  const digest = createHmac('sha256', idKey)
    .update(`${conversationId}\u0000${parentId ?? ''}\u0000${role}\u0000${text}`)
    .digest('hex');
  return `m${digest.slice(0, 32)}`;
}

/** The ids of a turn's transcript, in order: each chained to the one before it. */
function transcriptIds(turn: TranscriptTurn, idKey: Uint8Array): string[] {
  const ids: string[] = [];
  for (const message of turn.messages) {
    ids.push(
      transcriptMessageId(
        idKey,
        turn.conversationId,
        ids.at(-1) ?? null,
        message.role,
        message.content
      )
    );
  }
  return ids;
}

/** The first line of a conversation's first message, as its title. */
function titleOf(text: string): string {
  return (text.split('\n')[0] ?? '').trim().slice(0, TITLE_CHARS);
}

/**
 * The transcripts of the chats this executor hosts (see the module doc). It remembers which
 * message ids of each conversation were delivered, so a turn posts only the messages from the
 * first one no previous turn on this executor delivered. A restarted executor replays the whole
 * transcript once, and the store answers each replay as a no-op.
 */
export class AiTranscripts {
  constructor(
    private readonly recorder: AiRecorder,
    private readonly remembered = REMEMBERED_CONVERSATIONS,
    /** `${orgId}\0${userId}\0${conversationId}` -> message ids known delivered. */
    private readonly delivered = new Map<string, Set<string>>(),
    /** Told why a message of a turn was not delivered, so the turn can say so to its page. */
    private readonly onUndelivered?: (reason: string) => void
  ) {}

  /** The same transcripts (one delivered map) with every undelivered message of a turn reported to `report`. */
  reporting(report: (reason: string) => void): AiTranscripts {
    return new AiTranscripts(this.recorder, this.remembered, this.delivered, report);
  }

  private undelivered(outcome: AiRecordOutcome): void {
    if (outcome.delivered) return;
    try {
      this.onUndelivered?.(outcome.reason ?? UNDELIVERED_REASON);
    } catch {
      // A reporter that throws must not reach the turn.
    }
  }

  private keyOf(turn: TranscriptTurn): string {
    return `${turn.principal.orgId}\u0000${turn.principal.userId}\u0000${turn.conversationId}`;
  }

  private isDelivered(turn: TranscriptTurn, id: string): boolean {
    return this.delivered.get(this.keyOf(turn))?.has(id) ?? false;
  }

  /** Remember `ids` as delivered, the conversation moving to the newest end of the bound. */
  private remember(turn: TranscriptTurn, ids: readonly string[]): void {
    if (ids.length === 0) return;
    const key = this.keyOf(turn);
    const known = this.delivered.get(key) ?? new Set<string>();
    for (const id of ids) known.add(id);
    this.delivered.delete(key);
    this.delivered.set(key, known);
    while (this.delivered.size > this.remembered) {
      const oldest = this.delivered.keys().next().value;
      if (oldest === undefined) break;
      this.delivered.delete(oldest);
    }
  }

  private record(
    turn: TranscriptTurn,
    place: { id: string; parentId: string | null; seq: number },
    body: AiMessageBody,
    firstText: string | undefined
  ): Promise<AiRecordOutcome> {
    return this.recorder.record({
      principal: turn.principal,
      conversationId: turn.conversationId,
      ...(turn.ownerUserId ? { ownerUserId: turn.ownerUserId } : {}),
      messageId: place.id,
      parentId: place.parentId,
      seq: place.seq,
      body,
      ...(place.seq === 0 && firstText !== undefined ? { title: titleOf(firstText) } : {}),
      cekGeneration: turn.key.cekGeneration,
      key: turn.key.key,
    });
  }

  /**
   * Record the turn's messages from the first one this executor has not delivered. Resolves once
   * each was delivered or given up on; never rejects.
   */
  async opening(turn: TranscriptTurn): Promise<void> {
    const idKey = await this.idKeyOf(turn);
    if (!idKey) return;
    const ids = transcriptIds(turn, idKey);
    let from = ids.findIndex((id) => !this.isDelivered(turn, id));
    if (from === -1) from = ids.length;
    const first = turn.messages[0]?.content;
    const pending = turn.messages.slice(from).map((message, offset) => {
      const seq = from + offset;
      return this.record(
        turn,
        { id: ids[seq] as string, parentId: ids[seq - 1] ?? null, seq },
        bodyOf(message),
        first
      );
    });
    const outcomes = await Promise.all(pending);
    const failed = outcomes.findIndex((outcome) => !outcome.delivered);
    for (const outcome of outcomes) this.undelivered(outcome);
    this.remember(turn, ids.slice(from, failed === -1 ? ids.length : from + failed));
  }

  /**
   * Post one turn's usage for `principal`, fire and forget: the turn never waits on it, and a
   * principal with no token id to count the calls on behalf of reports nothing.
   */
  usage(principal: SessionPrincipal, report: AiUsageReport | undefined): void {
    if (!report || !principal.tokenId) return;
    void this.recorder.usage(report, principal.tokenId).catch(() => undefined);
  }

  /**
   * Record the assistant's reply after the turn's messages; never rejects. A reply with no text is
   * recorded when it failed or when a command of it finished, so the failure or the run (a fork the
   * page left in the middle of, bench report 2026-11-30) is still on screen after a reload; a
   * stopped turn with no text and no finished command records nothing.
   */
  async reply(
    turn: TranscriptTurn,
    text: string,
    model: string | undefined,
    extras: ReplyExtras = {}
  ): Promise<void> {
    const ran = extras.runs?.some((run) => run.ok !== undefined) === true;
    // A reply that only asked a question or a form is kept, so a reload still shows the card.
    if (
      text === '' &&
      !extras.error &&
      !ran &&
      !extras.question &&
      !extras.form &&
      !extras.steps?.length
    ) {
      return;
    }
    const idKey = await this.idKeyOf(turn);
    if (!idKey) return;
    const parentId = transcriptIds(turn, idKey).at(-1) ?? null;
    const id = transcriptMessageId(idKey, turn.conversationId, parentId, 'assistant', text);
    const outcome = await this.record(
      turn,
      { id, parentId, seq: turn.messages.length },
      replyBody(text, model, extras),
      undefined
    );
    this.undelivered(outcome);
    if (outcome.delivered) this.remember(turn, [id]);
  }

  /** The turn's transcript id key, or undefined once the reason there is none was reported. */
  private async idKeyOf(turn: TranscriptTurn): Promise<Uint8Array | undefined> {
    const key = await readSessionKey(turn.key.key, this.recorder.keyTimeoutMs ?? AI_KEY_TIMEOUT_MS);
    if (typeof key !== 'string') return transcriptIdKey(key);
    this.undelivered({ messageId: '', delivered: false, reason: key });
    return undefined;
  }
}
