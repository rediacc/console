import { type AiQuestionAnswerRecord } from '@rediacc/shared/ai/question';
import { type AiConversationFacts, type SubmittedCommand } from '../ai/guards/pipeline.js';
import { formSubCallId } from './ai-chat-history-runs.js';
import { toolRequestId } from './ai-chat-tools.js';
import { type ChatRequest } from './ai-request-schemas.js';

/** The most conversations whose user texts and card answers this executor keeps (oldest dropped first). */
const HEARD_CONVERSATIONS_MAX = 2048;
/** The most user texts, and the most answered cards, kept of one conversation (oldest dropped first). */
const HEARD_ENTRIES_MAX = 200;

/** What one conversation said to this executor: the user messages it received and the answers it judged. */
interface Heard {
  texts: string[];
  /** The words of each answered card, by the card's tool call id. */
  answers: Map<string, string[]>;
  /** The targets in each form the user sent, by the call that a command of it runs under. */
  submitted: Map<string, string[]>;
  /** The last form that was sent, and which commands of it did not succeed. */
  lastForm?: { toolCallId: string; commands: SubmittedCommand[]; open: number[] };
}

/** A form as the user sent it, command by command (ai-form-routes.ts). */
export interface HeardForm {
  toolCallId: string;
  commands: (SubmittedCommand & {
    /** The targets that stood in the command when it was sent. */
    targets: string[];
    /** Those of them that the user typed or changed. */
    typed: string[];
  })[];
}

/**
 * The conversation facts the guard pipeline reads (guards/pipeline.ts `AiConversationFacts`), kept by
 * this executor and never read from a request body: the page sends the whole history on every turn,
 * and a client could write into it an earlier user message the user never sent. Each turn adds only
 * its newest user message (the one the turn opens with), and a card answer counts only once it was
 * judged against the card this executor's model asked (fix-question-cards.ts), with that card's own
 * questions. Kept in memory, keyed like the cards by org and conversation: after a restart a
 * conversation's facts start again from its next turn, so a guard then finds fewer targets named and
 * asks rather than lets a call through.
 */
export class HeardConversations {
  private readonly heard = new Map<string, Heard>();

  hear(
    orgId: string,
    conversationId: string,
    said: { text?: string; answers: readonly AiQuestionAnswerRecord[] }
  ): void {
    const entry = this.entryOf(orgId, conversationId);
    // A resumed turn sends the same newest message again; it is heard once.
    if (said.text !== undefined && entry.texts.at(-1) !== said.text) entry.texts.push(said.text);
    entry.texts.splice(0, Math.max(0, entry.texts.length - HEARD_ENTRIES_MAX));
    for (const record of said.answers) {
      entry.answers.delete(record.toolCallId);
      entry.answers.set(record.toolCallId, answerWords(record));
    }
    dropOldest(entry.answers, HEARD_ENTRIES_MAX);
    dropOldest(this.heard, HEARD_CONVERSATIONS_MAX);
  }

  /** The entry of a conversation, the newest one now. */
  private entryOf(orgId: string, conversationId: string): Heard {
    const key = `${orgId}\u0000${conversationId}`;
    const entry: Heard = this.heard.get(key) ?? {
      texts: [],
      answers: new Map(),
      submitted: new Map(),
    };
    this.heard.delete(key);
    this.heard.set(key, entry);
    return entry;
  }

  /** A form the user sent, as this executor received it. What they typed there they have said in this conversation. */
  hearForm(orgId: string, conversationId: string, { toolCallId, commands }: HeardForm): void {
    const entry = this.entryOf(orgId, conversationId);
    entry.answers.set(
      toolCallId,
      commands.flatMap(({ typed }) => typed)
    );
    for (const [index, { targets }] of commands.entries()) {
      entry.submitted.set(formSubCallId(toolCallId, index), targets);
    }
    entry.lastForm = {
      ...{ toolCallId, open: [] },
      commands: commands.map(({ pathKey, values }) => ({ pathKey, values })),
    };
    dropOldest(entry.answers, HEARD_ENTRIES_MAX);
    dropOldest(entry.submitted, HEARD_ENTRIES_MAX);
    dropOldest(this.heard, HEARD_CONVERSATIONS_MAX);
  }

  /** The commands of a sent form that did not succeed, by index: the next form gets their values back. */
  leaveOpen(
    orgId: string,
    conversationId: string,
    toolCallId: string,
    open: readonly number[]
  ): void {
    const last = this.heard.get(`${orgId}\u0000${conversationId}`)?.lastForm;
    if (last?.toolCallId === toolCallId) last.open = [...open];
  }

  factsOf(orgId: string, conversationId: string, turnId: string): AiConversationFacts {
    const entry = this.heard.get(`${orgId}\u0000${conversationId}`);
    return {
      userTexts: [...(entry?.texts ?? [])],
      answers: [...(entry?.answers.values() ?? [])].flat(),
      submittedFor: (toolCallId) => entry?.submitted.get(toolCallId) ?? [],
      unfinished:
        entry?.lastForm?.commands.filter((_, at) => entry.lastForm?.open.includes(at)) ?? [],
      turnId,
      // The id the dispatcher runs each call under (runChatTool), which the repeat ledger is keyed over.
      requestIdOf: (toolCallId) => toolRequestId(conversationId, toolCallId),
      now: () => Date.now(),
    };
  }
}

/** Drop the oldest entries of an insertion-ordered map until it holds at most `max`. */
function dropOldest(map: Map<string, unknown>, max: number): void {
  for (const key of map.keys()) {
    if (map.size <= max) return;
    map.delete(key);
  }
}

/** The labels picked and the free text of each answered question of a card; a skipped question says nothing. */
function answerWords(record: AiQuestionAnswerRecord): string[] {
  return record.answers.flatMap((answer) =>
    answer.skipped
      ? []
      : [...answer.selected, ...(answer.other === undefined ? [] : [answer.other])]
  );
}

/**
 * The id of the question card a guard asked for a stopped call: its own id, apart from the call's,
 * so the card's answer reads as its own `ask_user` call and the refused call keeps its result.
 */
export function guardCardIdOf(toolCallId: string): string {
  return `${toolCallId}-which`;
}

/** A turn's id: the ordinal of its user message, the same on every resume of the turn. */
export function turnIdOf(body: ChatRequest): string {
  return String(body.messages.filter((m) => m.role === 'user').length);
}
