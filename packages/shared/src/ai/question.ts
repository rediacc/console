/**
 * The console AI's question card (operator ruling 2026-12-01, worklist 8de41bed): the model's
 * `ask_user` UI tool puts one to four multiple-choice questions to the user, the turn pauses, and
 * the page shows a card above the composer with numbered options, a free-text row and Skip.
 *
 * One definition for every side: the executor validates the tool input and streams the `question`
 * event (wire.ts), the recorder seals the asked questions with the reply and the answers with the
 * user message that answers them (seal.ts), the account route checks the answer and claims it once
 * per question card (a second answer is refused with {@link AI_QUESTION_ANSWERED}), and the page
 * renders the live card and, after a reload, the compact answered card.
 */

import { z } from 'zod';

/** The UI tool that asks the user. */
export const AI_ASK_USER_TOOL = 'ask_user';

/** The code of an answer to a question card another answer already claimed. */
export const AI_QUESTION_ANSWERED = 'AI_QUESTION_ANSWERED';

/**
 * The code of an answer to an approver card another team admin already answered
 * (PLAN-ai-security-fixes-mobile Design H3); a plain card keeps {@link AI_QUESTION_ANSWERED}.
 */
export const FIX_QUESTION_ANSWERED = 'FIX_QUESTION_ANSWERED';

/** The code of an answer to an approver card from someone who is not a team admin of the team. */
export const FIX_QUESTION_APPROVER_REQUIRED = 'FIX_QUESTION_APPROVER_REQUIRED';

/** The most questions one card asks. */
export const AI_QUESTIONS_MAX = 4;

/** The fewest and most options one question offers. */
export const AI_QUESTION_OPTIONS_MIN = 2;
export const AI_QUESTION_OPTIONS_MAX = 4;

/** The longest short header (the chip naming a question), in characters. */
export const AI_QUESTION_HEADER_MAX = 40;

/** The longest question text, in characters. */
export const AI_QUESTION_TEXT_MAX = 500;

/** The longest option label, in characters. */
export const AI_QUESTION_LABEL_MAX = 120;

/** The longest option description, in characters. */
export const AI_QUESTION_DESCRIPTION_MAX = 300;

/** The longest free-text answer ("Something else"), in characters. */
export const AI_QUESTION_OTHER_MAX = 2000;

/** The longest tool call id a question card is named by. */
const TOOL_CALL_ID_MAX = 200;

const AiQuestionOptionSchema = z.strictObject({
  label: z.string().trim().min(1).max(AI_QUESTION_LABEL_MAX),
  description: z.string().max(AI_QUESTION_DESCRIPTION_MAX).optional(),
  /** The option the model recommends; the card marks it. */
  recommended: z.boolean().optional(),
  /** On a data-loss step question, the option that lets the step run (accepting the stated loss). */
  proceed: z.literal(true).optional(),
});

/** One question: a short header, the question, two to four options, one pick or several. */
export const AiQuestionSchema = z
  .strictObject({
    header: z.string().trim().min(1).max(AI_QUESTION_HEADER_MAX),
    question: z.string().trim().min(1).max(AI_QUESTION_TEXT_MAX),
    options: z
      .array(AiQuestionOptionSchema)
      .min(AI_QUESTION_OPTIONS_MIN)
      .max(AI_QUESTION_OPTIONS_MAX),
    /** Several options may be picked together. */
    multiSelect: z.boolean().optional(),
    /**
     * Only a team admin of the conversation's team (or an org owner or admin) may answer: a
     * strategy, an approval scope, a data-loss step or a skip (PLAN-ai-security-fixes-mobile
     * Design H3). A card is an approver card when any of its questions is.
     */
    approver: z.boolean().optional(),
    /**
     * The fix plan step a data-loss question asks about (shared advisory `fixStepDigest`); its
     * answer is what clears that step's data-loss hold. Only an approver question carries one.
     */
    stepDigest: z
      .string()
      .regex(/^[0-9a-f]{64}$/)
      .optional(),
  })
  .refine((q) => new Set(q.options.map((o) => o.label)).size === q.options.length, {
    message: 'each option of a question needs its own label',
    path: ['options'],
  })
  .refine((q) => q.stepDigest === undefined || q.approver === true, {
    message: 'a data-loss step question must be an approver question',
    path: ['stepDigest'],
  })
  .refine((q) => q.options.filter((o) => o.proceed === true).length <= 1, {
    message: 'a question marks at most one option as proceed',
    path: ['options'],
  });

type AiQuestion = z.infer<typeof AiQuestionSchema>;

export type { AiQuestion };

/** The questions of one card. */
export const AiQuestionsSchema = z.array(AiQuestionSchema).min(1).max(AI_QUESTIONS_MAX);

/** Whether a card is routed to the approver: any of its questions is. */
export function isApproverCard(questions: readonly Pick<AiQuestion, 'approver'>[]): boolean {
  return questions.some((q) => q.approver === true);
}

/** The input of the `ask_user` tool. */
export const AskUserInputSchema = z.strictObject({ questions: AiQuestionsSchema });

/** What one asking reply keeps: the card's tool call id and its questions. */
export const AiAskedQuestionsSchema = z.strictObject({
  toolCallId: z.string().min(1).max(TOOL_CALL_ID_MAX),
  questions: AiQuestionsSchema,
});

type AiAskedQuestions = z.infer<typeof AiAskedQuestionsSchema>;

export type { AiAskedQuestions };

/** The answer to one question: the labels picked, a free-text answer, or a skip. */
export const AiQuestionAnswerSchema = z.strictObject({
  selected: z.array(z.string().min(1).max(AI_QUESTION_LABEL_MAX)).max(AI_QUESTION_OPTIONS_MAX),
  other: z.string().trim().min(1).max(AI_QUESTION_OTHER_MAX).optional(),
  skipped: z.literal(true).optional(),
});

type AiQuestionAnswer = z.infer<typeof AiQuestionAnswerSchema>;

export type { AiQuestionAnswer };

/** Why an answer does not fit its question, or null when it does. */
function answerProblem(question: AiQuestion, answer: AiQuestionAnswer): string | null {
  const labels = new Set(question.options.map((o) => o.label));
  if (answer.selected.some((label) => !labels.has(label))) return 'names an option not offered';
  if (new Set(answer.selected).size !== answer.selected.length) return 'names an option twice';
  if (!question.multiSelect && answer.selected.length > 1) return 'picks several options';
  const given = answer.selected.length > 0 || answer.other !== undefined;
  if (answer.skipped && given) return 'is skipped and answered at once';
  if (!answer.skipped && !given) return 'is empty';
  return null;
}

/**
 * The questions of one card with their answers, one per question in order: what the answering user
 * message carries, what the account claims once, and what the model reads as the tool's result.
 */
export const AiQuestionAnswerRecordSchema = AiAskedQuestionsSchema.extend({
  answers: z.array(AiQuestionAnswerSchema).min(1).max(AI_QUESTIONS_MAX),
}).superRefine((record, ctx) => {
  if (record.answers.length !== record.questions.length) {
    ctx.addIssue({
      code: 'custom',
      message: 'one answer per question is required',
      path: ['answers'],
    });
    return;
  }
  record.answers.forEach((answer, index) => {
    const problem = answerProblem(record.questions[index], answer);
    if (problem) {
      ctx.addIssue({
        code: 'custom',
        message: `answer ${index + 1} ${problem}`,
        path: ['answers', index],
      });
    }
  });
});

type AiQuestionAnswerRecord = z.infer<typeof AiQuestionAnswerRecordSchema>;

export type { AiQuestionAnswerRecord };

/**
 * The data-loss step an answered card lets run: the step digest of its approver question whose
 * answer picked the option marked `proceed`, or null when the card asks about no step or the answer
 * declined, skipped or wrote its own answer instead.
 */
export function proceedStepDigest(
  record: Pick<AiQuestionAnswerRecord, 'questions' | 'answers'>
): string | null {
  for (const [index, question] of record.questions.entries()) {
    if (question.stepDigest === undefined || question.approver !== true) continue;
    const proceed = question.options.find((o) => o.proceed === true)?.label;
    const answer = record.answers[index];
    if (proceed !== undefined && answer && !answer.skipped && answer.selected.includes(proceed)) {
      return question.stepDigest;
    }
  }
  return null;
}

/** The words one answer reads as: its picks and free text, or `skipped`. */
function answerWords(answer: AiQuestionAnswer): string {
  if (answer.skipped) return 'skipped';
  return [...answer.selected, ...(answer.other === undefined ? [] : [answer.other])].join(', ');
}

/**
 * The text of the user message that answers a card: one `header: answer` line per question. It is
 * the message's stored text, so every side derives the same transcript id from it.
 */
export function questionAnswerText(
  record: Pick<AiQuestionAnswerRecord, 'questions' | 'answers'>
): string {
  return record.questions
    .map((question, index) => {
      const answer = record.answers[index];
      return `${question.header}: ${answer ? answerWords(answer) : 'skipped'}`;
    })
    .join('\n');
}

/** The tool result the model reads for an answered card: each question with its answer. */
export function questionToolResult(
  record: Pick<AiQuestionAnswerRecord, 'questions' | 'answers'>,
  answeredBy?: string
): {
  status: 'answered';
  answeredBy?: string;
  answers: {
    header: string;
    question: string;
    selected: string[];
    other?: string;
    skipped?: true;
  }[];
} {
  return {
    status: 'answered',
    ...(answeredBy ? { answeredBy } : {}),
    answers: record.questions.map((question, index) => {
      const answer = record.answers[index] ?? { selected: [], skipped: true as const };
      return {
        header: question.header,
        question: question.question,
        selected: answer.selected,
        ...(answer.other === undefined ? {} : { other: answer.other }),
        ...(answer.skipped ? { skipped: true as const } : {}),
      };
    }),
  };
}
