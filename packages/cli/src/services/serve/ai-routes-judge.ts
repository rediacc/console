import { type AiQuestionAnswerRecord } from '@rediacc/shared/ai/question';
import { type FixQuestionCards } from '../ai/fix-question-cards.js';
import { type ChatRequest } from './ai-request-schemas.js';
import { type SessionPrincipal } from './sessions.js';

/** One history message: passed as it stands unless it answers a card this executor holds (or a new answer to a lost card), which is judged. */
export function judgeMessage(
  cards: FixQuestionCards,
  principal: SessionPrincipal,
  body: ChatRequest,
  attested: boolean,
  m: ChatRequest['messages'][number],
  pastTurn: boolean
):
  | { message: ChatRequest['messages'][number] }
  | { refusal: { error: string; code: string }; status: 403 | 422 } {
  if (!m.questionAnswer) return { message: m };
  const lost = !cards.held(principal.orgId, body.conversationId, m.questionAnswer.toolCallId);
  if (pastTurn && lost) return { message: m };
  const verdict = cards.judge(principal.orgId, body.conversationId, m.questionAnswer, {
    attested,
    attestedApprover: attested && body.answerer?.approver === true,
    fixRun: body.fix !== undefined,
  });
  if (!verdict.ok) {
    return { status: verdict.status, refusal: { error: verdict.error, code: verdict.code } };
  }
  return { message: { ...m, questionAnswer: verdict.record } };
}

/**
 * Every answer in the page-supplied history is judged, not only the last: an earlier message
 * carrying a forged answer to a card this executor holds would otherwise reach the model unjudged
 * in the same request. An earlier answer to a card no longer held (aged out) is past the turn: the
 * conversation moved on after it, it clears no step, and judging it would refuse every later turn,
 * so it passes as it stands. A new answer (no assistant message after it) to a lost card is still
 * judged and refused unless an attested approver gave it.
 */
export function judgeHistory(
  cards: FixQuestionCards,
  principal: SessionPrincipal,
  body: ChatRequest,
  attested: boolean
):
  | { messages: ChatRequest['messages'] }
  | { refusal: { error: string; code: string }; status: 403 | 422 } {
  const messages: ChatRequest['messages'] = [];
  const lastAssistant = body.messages.findLastIndex((m) => m.role === 'assistant');
  for (const [index, m] of body.messages.entries()) {
    const judged = judgeMessage(cards, principal, body, attested, m, index < lastAssistant);
    if ('refusal' in judged) return judged;
    messages.push(judged.message);
  }
  return { messages };
}

/**
 * The judged answers of a history whose card this executor still holds: each was re-read against
 * that stored card (fix-question-cards.ts), so it carries the card's own questions, never the page's.
 */
export function heldAnswers(
  cards: FixQuestionCards,
  principal: SessionPrincipal,
  conversationId: string,
  messages: ChatRequest['messages']
): AiQuestionAnswerRecord[] {
  return messages.flatMap(({ questionAnswer: answer }) =>
    answer && cards.held(principal.orgId, conversationId, answer.toolCallId) ? [answer] : []
  );
}
