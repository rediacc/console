/**
 * What a chat turn reads of its request before the model runs: the turn as the caller may send it
 * (its answers judged against the cards this executor asked), the fix run context a hold reads,
 * and the step key the turn's sealed slice carries (split out of ai-routes.ts, whose
 * `registerAiRoutes` supplies the cards and the heard conversations).
 */

import { type StepKey } from '@rediacc/shared/advisory';
import { stepKeyOfSlice } from '@rediacc/shared/config-crypto';
import { omitKey } from '@rediacc/shared/utils/omit-key';
import { type FixQuestionCards } from '../ai/fix-question-cards.js';
import { type ChatSession } from './ai-chat-tools.js';
import { type ChatRequest, screenAttestedFields } from './ai-request-schemas.js';
import { type HeardConversations } from './ai-routes-heard.js';
import { heldAnswers, judgeHistory } from './ai-routes-judge.js';
import { sealedContextOf } from './sealed-channel.js';
import { type SessionPrincipal } from './sessions.js';

/** The turn without the commands typed by hand, in all of its messages, where the organization keeps them. */
function withoutKeptRuns<B extends ChatRequest>(body: B): B {
  if (!body.keepsOwnRuns) return body;
  const messages = body.messages.map((message) => omitKey(message, 'userRuns'));
  return { ...body, messages };
}

/**
 * The turn as the caller may send it, its answer to a question card re-read against the card this
 * executor asked, or the refusal that answers it: a field only the account sets is refused or
 * dropped from any other caller, an approver card takes the approver role the account attested,
 * and the model reads the stored card back, never the page's copy (fix-question-cards.ts).
 */
export function answeredTurn<B extends ChatRequest>(
  { cards, heard }: { cards: FixQuestionCards; heard: HeardConversations },
  principal: SessionPrincipal,
  requested: B
): { body: B } | { refusal: { error: string; code: string }; status: 403 | 422 } {
  const attested = principal.attested === true;
  // The fields only the account's own leg sets are screened first (ai-request-schemas.ts).
  const screened = screenAttestedFields(requested, attested);
  if ('refusal' in screened) return screened;
  const body = withoutKeptRuns(screened.body);
  const judged = judgeHistory(cards, principal, body, attested);
  if ('refusal' in judged) return judged;
  // The turn's newest message is what the user says now; an answer or a form answer is not typed text.
  const newest = body.messages.at(-1);
  const typed = newest && !newest.questionAnswer && !newest.formAnswer ? newest.content : undefined;
  heard.hear(principal.orgId, body.conversationId, {
    ...(typed?.trim() ? { text: typed } : {}),
    answers: heldAnswers(cards, principal, body.conversationId, judged.messages),
  });
  return { body: { ...body, messages: judged.messages } };
}

/**
 * The fix run context a hold reads: the account's answered data-loss steps narrowed to those
 * this executor saw an attested approver let run on a card it asked, so a step digest the page
 * wrote clears nothing.
 */
export function confirmedFix(
  cards: FixQuestionCards,
  principal: SessionPrincipal,
  body: ChatRequest
) {
  if (!body.fix) return undefined;
  const confirmed = cards.confirmedSteps(principal.orgId, body.conversationId);
  return {
    ...body.fix,
    dataLossAnswered: body.fix.dataLossAnswered.filter((d) => confirmed.includes(d)),
  };
}

/**
 * The step key the turn's sealed slice carries (AP17): the fix holds match a call against the plan under it. A turn
 * without one (a grant chat, a slice with no key) answers undefined, and the holds clear nothing.
 */
export function chatStepKey(session: ChatSession): StepKey | undefined {
  const request = session.keySource?.request;
  const slice = request ? sealedContextOf(request)?.slice : undefined;
  return slice?.stepKey ? stepKeyOfSlice(slice) : undefined;
}
