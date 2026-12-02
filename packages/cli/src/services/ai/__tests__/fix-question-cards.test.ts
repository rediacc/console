/**
 * The executor's record of the cards its model asked (review findings 7fe1bb4f.1 and 7fe1bb4f.2 of
 * PLAN-ai-security-fixes-mobile FX3): an approver card is answered only by an attested approver
 * whatever the page says about the card, the step digest comes from the stored card, and a card the
 * executor no longer holds takes an attested approver for any answer. Each refusal has a control
 * that passes.
 */

import {
  type AiAskedQuestions,
  type AiQuestionAnswerRecord,
  FIX_QUESTION_APPROVER_REQUIRED,
} from '@rediacc/shared/ai/question';
import { describe, expect, it } from 'vitest';
import {
  FIX_QUESTION_CARD_TTL_MS,
  FIX_QUESTION_CARDS_MAX,
  FIX_QUESTION_MISMATCH,
  FixQuestionCards,
} from '../fix-question-cards.js';

const ORG = 'org-1';
const CONV = 'conv-fix';
const DIGEST = 'a'.repeat(64);
const FORGED = 'b'.repeat(64);
const PROCEED = 'Run it and accept the loss';

const DATA_LOSS: AiAskedQuestions = {
  toolCallId: 'q1',
  questions: [
    {
      header: 'Data loss',
      question: 'rdc repo promote on shop can lose data (certain).',
      options: [
        { label: PROCEED, proceed: true },
        { label: 'Stop here', recommended: true },
      ],
      approver: true,
      stepDigest: DIGEST,
    },
  ],
};

const PLAIN: AiAskedQuestions = {
  toolCallId: 'q2',
  questions: [
    {
      header: 'Target',
      question: 'Which fork?',
      options: [{ label: 'shop:a' }, { label: 'shop:b' }],
    },
  ],
};

/** The page's answer to `card`, picking `label`, with the card as the page sends it. */
function answer(
  card: AiAskedQuestions,
  label: string,
  questions = card.questions
): AiQuestionAnswerRecord {
  return { toolCallId: card.toolCallId, questions, answers: [{ selected: [label] }] };
}

/** The data-loss card as a member's page rewrites it: no approver flag, no step digest. */
const STRIPPED = DATA_LOSS.questions.map(({ approver: _a, stepDigest: _d, ...rest }) => rest);

const MEMBER = { attested: true, attestedApprover: false, fixRun: true };
const ADMIN = { attested: true, attestedApprover: true, fixRun: true };

describe('FixQuestionCards', () => {
  it("refuses a member's answer to a held approver card the page stripped of its approver flag", () => {
    const cards = new FixQuestionCards();
    cards.remember(ORG, CONV, DATA_LOSS);
    const verdict = cards.judge(ORG, CONV, answer(DATA_LOSS, PROCEED, STRIPPED), MEMBER);
    expect(verdict).toMatchObject({ ok: false, status: 403, code: FIX_QUESTION_APPROVER_REQUIRED });
    expect(cards.confirmedSteps(ORG, CONV)).toEqual([]);
  });

  it('control: an attested approver answers it, and the model reads the stored card back', () => {
    const cards = new FixQuestionCards();
    cards.remember(ORG, CONV, DATA_LOSS);
    const verdict = cards.judge(ORG, CONV, answer(DATA_LOSS, PROCEED, STRIPPED), ADMIN);
    expect(verdict.ok).toBe(true);
    if (!verdict.ok) return;
    expect(verdict.record.questions).toEqual(DATA_LOSS.questions);
    expect(verdict.stepDigest).toBe(DIGEST);
    expect(cards.confirmedSteps(ORG, CONV)).toEqual([DIGEST]);
  });

  it('derives the step digest from the stored card, never from the digest the page wrote', () => {
    const cards = new FixQuestionCards();
    cards.remember(ORG, CONV, DATA_LOSS);
    const forged = DATA_LOSS.questions.map((q) => ({ ...q, stepDigest: FORGED }));
    const verdict = cards.judge(ORG, CONV, answer(DATA_LOSS, PROCEED, forged), ADMIN);
    expect(verdict).toMatchObject({ ok: true, stepDigest: DIGEST });
    expect(cards.confirmedSteps(ORG, CONV)).toEqual([DIGEST]);
  });

  it('confirms no step when the approver declined, and refuses an answer that fits no stored option', () => {
    const cards = new FixQuestionCards();
    cards.remember(ORG, CONV, DATA_LOSS);
    expect(cards.judge(ORG, CONV, answer(DATA_LOSS, 'Stop here'), ADMIN)).toMatchObject({
      ok: true,
      stepDigest: null,
    });
    expect(cards.confirmedSteps(ORG, CONV)).toEqual([]);
    const rewritten = [{ ...DATA_LOSS.questions[0], options: [{ label: 'Yes' }, { label: 'No' }] }];
    expect(cards.judge(ORG, CONV, answer(DATA_LOSS, 'Yes', rewritten), ADMIN)).toMatchObject({
      ok: false,
      status: 422,
      code: FIX_QUESTION_MISMATCH,
    });
  });

  it('control: a member answers a held plain card', () => {
    const cards = new FixQuestionCards();
    cards.remember(ORG, CONV, PLAIN);
    expect(cards.judge(ORG, CONV, answer(PLAIN, 'shop:a'), MEMBER)).toMatchObject({
      ok: true,
      stepDigest: null,
    });
  });

  it('fails closed on a card it no longer holds: every answer takes an attested approver', () => {
    const cards = new FixQuestionCards();
    // A fix run: the page calls the card plain, and the member is still refused.
    expect(cards.judge(ORG, CONV, answer(DATA_LOSS, PROCEED, STRIPPED), MEMBER)).toMatchObject({
      ok: false,
      code: FIX_QUESTION_APPROVER_REQUIRED,
    });
    // Past the account: no attestation, so nothing about the answerer is known.
    const direct = { attested: false, attestedApprover: false, fixRun: false };
    expect(cards.judge(ORG, CONV, answer(PLAIN, 'shop:a'), direct)).toMatchObject({ ok: false });
    // An attested approver's answer goes on, and still clears no data-loss step.
    expect(cards.judge(ORG, CONV, answer(DATA_LOSS, PROCEED), ADMIN)).toMatchObject({
      ok: true,
      stepDigest: null,
    });
    expect(cards.confirmedSteps(ORG, CONV)).toEqual([]);
    // Review finding b1e631b5.2: an ordinary chat through the account, the page stripping the
    // approver flag from a lost data-loss card, is still refused for a member.
    const plainChat = { attested: true, attestedApprover: false, fixRun: false };
    expect(cards.judge(ORG, CONV, answer(DATA_LOSS, PROCEED, STRIPPED), plainChat)).toMatchObject({
      ok: false,
      status: 403,
      code: FIX_QUESTION_APPROVER_REQUIRED,
    });
    // Nothing trusted tells a stripped card from a plain one, so a lost plain card is refused too.
    expect(cards.judge(ORG, CONV, answer(PLAIN, 'shop:a'), plainChat)).toMatchObject({
      ok: false,
      code: FIX_QUESTION_APPROVER_REQUIRED,
    });
    // Control: the same plain card, still held, is answered by the member.
    cards.remember(ORG, CONV, PLAIN);
    expect(cards.judge(ORG, CONV, answer(PLAIN, 'shop:a'), plainChat)).toMatchObject({ ok: true });
  });

  it('keeps cards per org and conversation, ages them out and bounds how many it holds', () => {
    let now = 0;
    const cards = new FixQuestionCards(() => now);
    cards.remember(ORG, CONV, DATA_LOSS);
    expect(cards.held('org-2', CONV, 'q1')).toBeUndefined();
    expect(cards.held(ORG, 'conv-other', 'q1')).toBeUndefined();
    expect(cards.held(ORG, CONV, 'q1')).toBeDefined();
    now = FIX_QUESTION_CARD_TTL_MS + 1;
    expect(cards.held(ORG, CONV, 'q1')).toBeUndefined();
    for (let i = 0; i <= FIX_QUESTION_CARDS_MAX; i++) {
      cards.remember(ORG, `conv-${i}`, PLAIN);
    }
    expect(cards.held(ORG, 'conv-0', 'q2')).toBeUndefined();
    expect(cards.held(ORG, `conv-${FIX_QUESTION_CARDS_MAX}`, 'q2')).toBeDefined();
  });
});
