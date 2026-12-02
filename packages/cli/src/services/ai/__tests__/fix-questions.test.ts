/**
 * Approver-routed question cards (FX3 of agent/plans/PLAN-ai-security-fixes-mobile.md, Design G1-G4
 * and H3): the `approver` flag and `stepDigest` on ask_user, the answer read with who answered, and
 * the strategy, scope, egress and data-loss card builders. The two-admin race and the refused
 * member answer are the account's (private/account tests/integration/fix-questions.test.ts).
 */

import { eligibleStrategies, FIX_COVERAGES } from '@rediacc/shared/advisory';
import {
  type AiQuestion,
  AskUserInputSchema,
  isApproverCard,
  proceedStepDigest,
  questionToolResult,
} from '@rediacc/shared/ai/question';
import { describe, expect, it } from 'vitest';
import {
  approverCard,
  COVERAGE_LABELS,
  coverageOfAnswer,
  dataLossQuestion,
  EGRESS_LABELS,
  egressQuestions,
  scopeQuestion,
  strategyQuestion,
} from '../fix-questions.js';
import { uiEventOf } from '../ui-tools.js';

const DIGEST = 'b'.repeat(64);

describe('the approver flag on ask_user', () => {
  it('parses an approver card, streams it with the flag, and refuses a step digest off an approver question', () => {
    const card = approverCard([
      dataLossQuestion({
        step: { pathKey: 'repo promote', repo: 'shop', dataLoss: 'certain' },
        digest: DIGEST,
        gap: 'writes after 14:02 are lost unless the repository is frozen first.',
        freezeAvailable: true,
      }),
    ]);
    expect(isApproverCard(card.questions)).toBe(true);
    const event = uiEventOf({ toolCallId: 'q1', toolName: 'ask_user', input: card });
    expect(event).toMatchObject({
      type: 'question',
      questions: [{ approver: true, stepDigest: DIGEST }],
    });
    const stripped = { questions: [{ ...card.questions[0], approver: false }] };
    expect(AskUserInputSchema.safeParse(stripped).success).toBe(false);
  });

  it('marks a plain card as no approver card (control)', () => {
    const plain: AiQuestion = {
      header: 'Target',
      question: 'Which?',
      options: [{ label: 'a' }, { label: 'b' }],
    };
    expect(isApproverCard([plain])).toBe(false);
  });

  it('refuses two proceed options on one question', () => {
    const q = dataLossQuestion({
      step: { pathKey: 'repo promote', repo: 'shop', dataLoss: 'certain' },
      digest: DIGEST,
      gap: 'writes are lost.',
      freezeAvailable: false,
    });
    const doubled = {
      ...q,
      options: q.options.map((o) => ({ ...o, proceed: true as const })),
    };
    expect(AskUserInputSchema.safeParse({ questions: [doubled] }).success).toBe(false);
  });
});

describe('the answered card', () => {
  const question = dataLossQuestion({
    step: { pathKey: 'repo promote', repo: 'shop', dataLoss: 'certain' },
    digest: DIGEST,
    gap: 'writes after 14:02 are lost.',
    freezeAvailable: true,
  });

  it('lets the step run only when the proceed option is picked', () => {
    const answered = (selected: string[], skipped?: true) => ({
      questions: [question],
      answers: [{ selected, ...(skipped ? { skipped } : {}) }],
    });
    expect(proceedStepDigest(answered(['Run it and accept the loss']))).toBe(DIGEST);
    expect(proceedStepDigest(answered(['Freeze writes first']))).toBeNull();
    expect(proceedStepDigest(answered(['Stop here']))).toBeNull();
    expect(proceedStepDigest(answered([], true))).toBeNull();
  });

  it('reads as the tool result with the name of who answered', () => {
    const result = questionToolResult(
      { questions: [question], answers: [{ selected: ['Stop here'] }] },
      'Ada'
    );
    expect(result).toMatchObject({ status: 'answered', answeredBy: 'Ada' });
  });
});

describe('the card builders', () => {
  it('builds the strategy card, recommended first, at most four options, the rest named', () => {
    const eligible = eligibleStrategies(new Set(['fixed-image-available', 'backup-store']));
    const q = strategyQuestion(eligible);
    expect(q.approver).toBe(true);
    expect(q.options).toHaveLength(4);
    expect(q.options[0]).toMatchObject({ label: expect.stringMatching(/^S1 /), recommended: true });
    expect(q.question).toMatch(/S8 Skip/);
    expect(approverCard([q]).questions).toHaveLength(1);
  });

  it('keeps the strategy card at two options when only S8 is eligible', () => {
    const q = strategyQuestion(eligibleStrategies(new Set()));
    expect(q.options.length).toBeGreaterThanOrEqual(2);
    expect(() => approverCard([q])).not.toThrow();
  });

  it('builds the scope card with every coverage and reads the coverage back', () => {
    const [s1] = eligibleStrategies(new Set(['fixed-image-available']));
    if (!s1) throw new Error('S1 not eligible');
    const q = scopeQuestion(s1, 'shop');
    expect(q.options.map((o) => o.label)).toEqual(FIX_COVERAGES.map((c) => COVERAGE_LABELS[c]));
    for (const c of FIX_COVERAGES) expect(coverageOfAnswer(COVERAGE_LABELS[c])).toBe(c);
    expect(coverageOfAnswer('Something else')).toBeNull();
  });

  it('builds the egress card, narrowest workable choice recommended, read-only only when possible', () => {
    const host = egressQuestions({ hosts: [], pullOnHost: true, readOnly: false });
    expect(host).toHaveLength(1);
    expect(host[0]?.options.find((o) => o.recommended)?.label).toBe(EGRESS_LABELS.none);
    expect(host[0]?.options.map((o) => o.label)).not.toContain(EGRESS_LABELS.hosts);
    const pull = egressQuestions({ hosts: ['deb.debian.org'], pullOnHost: false, readOnly: true });
    expect(pull).toHaveLength(2);
    expect(pull[0]?.options.find((o) => o.recommended)?.label).toBe(EGRESS_LABELS.registry);
    expect(pull[0]?.options.map((o) => o.label)).toContain(EGRESS_LABELS.hosts);
    expect(approverCard(pull).questions.every((q) => q.approver)).toBe(true);
  });

  it('builds the data-loss card with one proceed option and stop recommended without a freeze', () => {
    const q = dataLossQuestion({
      step: { pathKey: 'repo merge', repo: 'shop', dataLoss: 'possible' },
      digest: DIGEST,
      gap: 'a conflicting write can be lost.',
      freezeAvailable: false,
    });
    expect(q.options.filter((o) => o.proceed)).toHaveLength(1);
    expect(q.options.find((o) => o.recommended)?.label).toBe('Stop here');
    expect(q.stepDigest).toBe(DIGEST);
  });
});
