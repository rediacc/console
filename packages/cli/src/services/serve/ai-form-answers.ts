import type { AiFormAnswerRecord, AskFormInput } from '@rediacc/shared/ai/form';
import { APPROVAL_TTL_MS } from '../ai/approval-time.js';
import type { PlannedCommand } from './form-plan.js';
import type { SessionPrincipal } from './sessions.js';

/** Answered forms kept at once; the oldest is dropped beyond this. */
const MAX_ANSWERED = 10_000;

interface AnsweredForm {
  asked: AskFormInput;
  record: AiFormAnswerRecord;
  plan: PlannedCommand[];
  expiresAtMs: number;
}

const answerKeyOf = (principal: SessionPrincipal, conversationId: string, toolCallId: string) =>
  [principal.orgId, principal.userId, conversationId, toolCallId].join('\u0000');

/**
 * The answered forms waiting for their resume, RAM only with the approval TTL: the resume takes one
 * once, under the principal, conversation and tool call that answered it.
 */
export class AiFormAnswers {
  private readonly answered = new Map<string, AnsweredForm>();

  constructor(private readonly now: () => number = Date.now) {}

  put(
    principal: SessionPrincipal,
    conversationId: string,
    toolCallId: string,
    form: Omit<AnsweredForm, 'expiresAtMs'>
  ): void {
    const now = this.now();
    for (const [key, entry] of this.answered)
      if (entry.expiresAtMs <= now) this.answered.delete(key);
    if (this.answered.size >= MAX_ANSWERED) {
      const oldest = this.answered.keys().next().value;
      if (oldest !== undefined) this.answered.delete(oldest);
    }
    this.answered.set(answerKeyOf(principal, conversationId, toolCallId), {
      ...form,
      expiresAtMs: now + APPROVAL_TTL_MS,
    });
  }

  take(
    principal: SessionPrincipal,
    conversationId: string,
    toolCallId: string
  ): Omit<AnsweredForm, 'expiresAtMs'> | undefined {
    const key = answerKeyOf(principal, conversationId, toolCallId);
    const entry = this.answered.get(key);
    this.answered.delete(key);
    return entry && entry.expiresAtMs > this.now() ? entry : undefined;
  }
}
