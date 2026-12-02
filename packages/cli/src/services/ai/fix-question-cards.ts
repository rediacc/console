/**
 * The executor's own record of the question cards its model asked (review findings 7fe1bb4f.1 and
 * 7fe1bb4f.2 of PLAN-ai-security-fixes-mobile FX3).
 *
 * The account server stores a conversation sealed, so it never sees the card a turn asked: the
 * approver flag and the data-loss step digest it reads come from the page. This executor streamed
 * the card, so it keeps it here and judges each answer against it:
 *
 *   - an approver card is answered only when the account attested the answerer's approver role
 *     (`answerer.approver` on a body whose bearer carries `proxy:attest`, serve/auth.ts), whatever
 *     the page claims about the card;
 *   - the questions the model reads back are the stored ones, so a page that rewrites a card
 *     changes nothing but its own answers, which must fit the stored card;
 *   - the data-loss step an answer lets run is derived from the stored card alone, and a fix hold
 *     clears a data-loss step only when this record holds its digest as well as the account
 *     (autonomy.ts `fixHoldState` reads {@link FixQuestionCards.confirmedSteps}).
 *
 * A card this executor no longer holds (a restart, an evicted entry) takes an attested approver
 * whatever the page says about it: no trusted source then proves the card carried no approver
 * question (the page can strip the flag, and approver cards also reach chats with no fix run), so a
 * member's answer is refused. Its answer clears no data-loss step, so a lost record fails closed.
 */

import {
  type AiAskedQuestions,
  type AiQuestionAnswerRecord,
  AiQuestionAnswerRecordSchema,
  FIX_QUESTION_APPROVER_REQUIRED,
  isApproverCard,
  proceedStepDigest,
} from '@rediacc/shared/ai/question';

/** The most cards held at once; past it the least recently asked goes. */
export const FIX_QUESTION_CARDS_MAX = 2048;

/** How long a card is held after it was asked. */
export const FIX_QUESTION_CARD_TTL_MS = 7 * 24 * 60 * 60 * 1000;

/** The most confirmed data-loss steps one conversation keeps. */
const CONFIRMED_STEPS_MAX = 64;

/** The code of an answer that does not fit the card the executor holds. */
export const FIX_QUESTION_MISMATCH = 'FIX_QUESTION_MISMATCH';

interface HeldCard {
  questions: AiAskedQuestions['questions'];
  askedAt: number;
}

/** Who answers, as the executor may trust it. */
export interface AnswerContext {
  /** The bearer is the account server's own leg (`proxy:attest`), so the body's fields are its. */
  attested: boolean;
  /** The account attested the answerer's approver role on that bearer. */
  attestedApprover: boolean;
  /** The turn belongs to a fix run (the account attached its fix run context). */
  fixRun: boolean;
}

/** An answer {@link FixQuestionCards.judge} accepted. */
export interface JudgedAnswer {
  ok: true;
  /** The answer re-read against the stored card: what the model reads. */
  record: AiQuestionAnswerRecord;
  /** The conversation the answer was judged in: a task answers only for its own conversation. */
  conversationId: string;
  /** The data-loss step the answer lets run, from the stored card only. */
  stepDigest: string | null;
  /** The account attested the answerer's approver role (copied from the judged context). */
  attestedApprover: boolean;
}

export type AnswerVerdict =
  | JudgedAnswer
  | { ok: false; status: 403 | 422; code: string; error: string };

/**
 * Every accepted verdict `judge` returned, by identity. A consumer that acts on an answer (the
 * background task's `BackgroundTasks.answer`, background-task.ts) takes only an
 * object held here, so a caller that skipped the judge, or built the verdict itself, is refused.
 */
const ISSUED = new WeakSet<JudgedAnswer>();

/** Whether `verdict` is one {@link FixQuestionCards.judge} accepted, not a look-alike. */
export function isJudgedAnswer(verdict: unknown): verdict is JudgedAnswer {
  return typeof verdict === 'object' && verdict !== null && ISSUED.has(verdict as JudgedAnswer);
}

function issued(verdict: Omit<JudgedAnswer, 'ok'>): JudgedAnswer {
  const judged: JudgedAnswer = { ok: true, ...verdict };
  ISSUED.add(judged);
  return judged;
}

const keyOf = (orgId: string, conversationId: string, toolCallId?: string) =>
  `${orgId}\u0000${conversationId}${toolCallId === undefined ? '' : `\u0000${toolCallId}`}`;

const APPROVER_REQUIRED: AnswerVerdict = {
  ok: false,
  status: 403,
  code: FIX_QUESTION_APPROVER_REQUIRED,
  error: 'Only a team admin of this team can answer this question',
};

/** The refusal of a member's answer to a card this executor no longer holds (same code, so the page routes it the same way). */
const LOST_CARD_APPROVER_REQUIRED: AnswerVerdict = {
  ok: false,
  status: 403,
  code: FIX_QUESTION_APPROVER_REQUIRED,
  error:
    'This executor no longer holds the question card, so only a team admin of this team can answer it',
};

export class FixQuestionCards {
  private readonly cards = new Map<string, HeldCard>();
  private readonly confirmed = new Map<string, string[]>();

  constructor(private readonly now: () => number = Date.now) {}

  /** Keep a card the model asked in a conversation of `orgId`. */
  remember(orgId: string, conversationId: string, asked: AiAskedQuestions): void {
    const key = keyOf(orgId, conversationId, asked.toolCallId);
    this.cards.delete(key);
    this.cards.set(key, { questions: asked.questions, askedAt: this.now() });
    while (this.cards.size > FIX_QUESTION_CARDS_MAX) {
      const oldest = this.cards.keys().next();
      if (oldest.done) break;
      this.cards.delete(oldest.value);
    }
  }

  /** The card held for `toolCallId`, or undefined when it was never asked here or has aged out. */
  held(orgId: string, conversationId: string, toolCallId: string): HeldCard | undefined {
    const key = keyOf(orgId, conversationId, toolCallId);
    const card = this.cards.get(key);
    if (card && this.now() - card.askedAt > FIX_QUESTION_CARD_TTL_MS) {
      this.cards.delete(key);
      return undefined;
    }
    return card;
  }

  /**
   * Judge an answer against the stored card. On success the step it lets run is kept as confirmed
   * for the conversation, so the fix holds of the turns after it may clear that step.
   */
  judge(
    orgId: string,
    conversationId: string,
    answer: AiQuestionAnswerRecord,
    who: AnswerContext
  ): AnswerVerdict {
    const card = this.held(orgId, conversationId, answer.toolCallId);
    if (!card) {
      // Not held: the page's word about the card is all there is, and the page can strip the approver flag, so nothing trusted proves the card had no approver question.
      // Only an attested approver answers it, and no data-loss step clears from it.
      if (!who.attestedApprover) return LOST_CARD_APPROVER_REQUIRED;
      return issued({
        conversationId,
        record: answer,
        stepDigest: null,
        attestedApprover: who.attestedApprover,
      });
    }
    const reread = AiQuestionAnswerRecordSchema.safeParse({
      toolCallId: answer.toolCallId,
      questions: card.questions,
      answers: answer.answers,
    });
    if (!reread.success) {
      return {
        ok: false,
        status: 422,
        code: FIX_QUESTION_MISMATCH,
        error: 'The answer does not fit the question card the assistant asked',
      };
    }
    if (isApproverCard(card.questions) && !who.attestedApprover) return APPROVER_REQUIRED;
    const stepDigest = isApproverCard(card.questions) ? proceedStepDigest(reread.data) : null;
    if (stepDigest) this.confirm(orgId, conversationId, stepDigest);
    return issued({
      conversationId,
      record: reread.data,
      stepDigest,
      attestedApprover: who.attestedApprover,
    });
  }

  /** The data-loss steps an attested approver let run in this conversation, per this executor's cards. */
  confirmedSteps(orgId: string, conversationId: string): readonly string[] {
    return this.confirmed.get(keyOf(orgId, conversationId)) ?? [];
  }

  private confirm(orgId: string, conversationId: string, digest: string): void {
    const key = keyOf(orgId, conversationId);
    const steps = (this.confirmed.get(key) ?? []).filter((d) => d !== digest);
    steps.push(digest);
    this.confirmed.delete(key);
    this.confirmed.set(key, steps.slice(-CONFIRMED_STEPS_MAX));
    while (this.confirmed.size > FIX_QUESTION_CARDS_MAX) {
      const oldest = this.confirmed.keys().next();
      if (oldest.done) break;
      this.confirmed.delete(oldest.value);
    }
  }
}
