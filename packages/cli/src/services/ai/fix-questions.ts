/**
 * The approver-routed question cards of a fix run (FX3 of agent/plans/PLAN-ai-security-fixes-mobile.md,
 * Design G1-G4 and H3): the strategy card, the approval scope card, the egress and read-only card,
 * and the data-loss card a step that can lose data gets when it runs. Every one is an approver card
 * (`approver: true`): only a team admin of the conversation's team, or an org owner or admin, may
 * answer it, and the account claims the answer once (a second admin meets `FIX_QUESTION_ANSWERED`).
 *
 * The data-loss card names its step by digest and marks the one option that lets the step run
 * (`proceed`); the account records the digest only when that option is picked, and that record is
 * what the executor's `AI_HOLD_DATA_LOSS` reads (autonomy.ts).
 */

import {
  FIX_COVERAGES,
  type FixCoverage,
  type FixStep,
  type FixStrategy,
} from '@rediacc/shared/advisory';
import {
  AI_QUESTION_DESCRIPTION_MAX,
  AI_QUESTION_OPTIONS_MAX,
  type AiQuestion,
  AskUserInputSchema,
} from '@rediacc/shared/ai/question';

type AskUserInput = { questions: AiQuestion[] };

function clip(text: string, max: number = AI_QUESTION_DESCRIPTION_MAX): string {
  return text.length <= max ? text : `${text.slice(0, max - 1)}…`;
}

/** A card of approver questions, validated against the `ask_user` input schema. */
export function approverCard(questions: readonly AiQuestion[]): AskUserInput {
  return AskUserInputSchema.parse({
    questions: questions.map((q) => ({ ...q, approver: true })),
  }) as AskUserInput;
}

/** The second option of a strategy card that has only one strategy to offer. */
export const STOP_OPTION = 'Stop here, change nothing';

/**
 * The strategy card (Design G1): the eligible strategies, recommended first, at most four options;
 * a strategy beyond the fourth stays reachable through the card's own-answer field, named in the
 * question text.
 */
export function strategyQuestion(eligible: readonly FixStrategy[]): AiQuestion {
  const shown = eligible.slice(0, AI_QUESTION_OPTIONS_MAX);
  const rest = eligible.slice(AI_QUESTION_OPTIONS_MAX).map((s) => `${s.id} ${s.title}`);
  return {
    header: 'Strategy',
    question:
      rest.length > 0
        ? `Which strategy should the fix use? Also possible as an own answer: ${rest.join('; ')}.`
        : 'Which strategy should the fix use?',
    options: [
      ...shown.map((s) => ({
        label: `${s.id} ${s.title}`,
        description: clip(`Data loss ${s.dataLoss.level}: ${s.dataLoss.reason} ${s.notes}`),
        ...(s.recommended ? { recommended: true } : {}),
      })),
      // A card needs two options: with one strategy eligible (only S8) the way out stands beside it.
      ...(shown.length < 2
        ? [{ label: STOP_OPTION, description: 'Change nothing and end the fix here.' }]
        : []),
    ],
    approver: true,
  };
}

/** The option label of each approval coverage (Design G2), in FIX_COVERAGES order. */
export const COVERAGE_LABELS: Record<FixCoverage, string> = {
  step: 'This step only',
  'strategy-repo': 'Every non-data-loss step on this repository',
  'strategy-team': 'This strategy on every affected repository of the team',
  standing: 'A standing allowance for its non-data-loss steps',
};

/** The coverage an answered scope card picked, or null for an own answer or a skip. */
export function coverageOfAnswer(label: string): FixCoverage | null {
  return FIX_COVERAGES.find((c) => COVERAGE_LABELS[c] === label) ?? null;
}

/** The approval scope card (Design G2): what one approval covers; never a data-loss step. */
export function scopeQuestion(strategy: FixStrategy, repo: string): AiQuestion {
  return {
    header: 'Approval scope',
    question: `What should one approval of ${strategy.id} cover? Steps that can lose data are always asked again when they run.`,
    options: FIX_COVERAGES.map((c) => ({
      label: COVERAGE_LABELS[c],
      ...(c === 'step' ? { recommended: true } : {}),
      ...(c === 'strategy-repo' ? { description: clip(`Bound to this plan on ${repo}.`) } : {}),
    })),
    approver: true,
  };
}

/** The egress choices of a rehearsal fork (Design G4), narrowest last. */
export const EGRESS_LABELS = {
  registry: 'Registry only',
  hosts: 'Registry plus the listed hosts',
  open: 'Open internet',
  none: 'No egress (pull on the host and load)',
} as const;

/**
 * The egress card of a rehearsal fork (Design G4), with the read-only question when the fork can
 * mount its data read-only. The narrowest choice that still lets the fix pull its images is
 * recommended: no egress when the images are pulled on the host, the registry otherwise.
 */
export function egressQuestions(args: {
  hosts: readonly string[];
  pullOnHost: boolean;
  readOnly: boolean;
}): AiQuestion[] {
  const recommend = args.pullOnHost ? 'none' : 'registry';
  const options = (['registry', 'hosts', 'open', 'none'] as const)
    .filter((k) => k !== 'hosts' || args.hosts.length > 0)
    .map((k) => ({
      label: EGRESS_LABELS[k],
      ...(k === 'hosts' ? { description: clip(args.hosts.join(', ')) } : {}),
      ...(k === recommend ? { recommended: true } : {}),
    }));
  const egress: AiQuestion = {
    header: 'Fork egress',
    question: 'Which network access should the rehearsal fork get?',
    options,
    approver: true,
  };
  if (!args.readOnly) return [egress];
  return [
    egress,
    {
      header: 'Read-only data',
      question: "Mount the fork's data read-only while it rehearses the fix?",
      options: [
        { label: 'Read-only', recommended: true },
        { label: 'Writable', description: 'The fork may change its own copy of the data.' },
      ],
      approver: true,
    },
  ];
}

/**
 * The data-loss card of one step (Design G3), put when the step runs: the step, the gap in plain
 * words, and the one option that lets it run. A freeze option is offered when the repository can be
 * frozen first.
 */
export function dataLossQuestion(args: {
  step: Pick<FixStep, 'pathKey' | 'repo' | 'dataLoss'>;
  digest: string;
  gap: string;
  freezeAvailable: boolean;
}): AiQuestion {
  const { step } = args;
  return {
    header: 'Data loss',
    question: clip(
      `rdc ${step.pathKey} on ${step.repo} can lose data (${step.dataLoss}): ${args.gap}`,
      500
    ),
    options: [
      { label: 'Run it and accept the loss', proceed: true },
      ...(args.freezeAvailable
        ? [
            {
              label: 'Freeze writes first',
              description: 'rdc repo freeze before the step.',
              recommended: true,
            },
          ]
        : []),
      { label: 'Stop here', ...(args.freezeAvailable ? {} : { recommended: true }) },
    ],
    approver: true,
    stepDigest: args.digest,
  };
}
