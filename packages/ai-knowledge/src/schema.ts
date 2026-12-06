import { z } from 'zod';

const EM_DASH = '—';

const text = (max = 400) =>
  z
    .string()
    .trim()
    .min(1)
    .max(max)
    .refine((v) => !v.includes(EM_DASH), { message: 'em dash is not allowed' });

const notFor = z.strictObject({ use: text(120), when: text() });
const source = z.strictObject({ file: text(240), symbol: text(120) });
const cliOnly = z.strictObject({ reason: text(), line: text() });
const review = z.strictObject({
  by: text(80),
  at: text(40),
  sourceHash: text(128),
  human: z.boolean().optional(),
});

/** Maximum characters of `aiDescription`; the build measures it against the pinned tokenizer (60 tokens). */
export const AI_DESCRIPTION_MAX_CHARS = 360;

export const cardSchema = z
  .strictObject({
    purpose: text(),
    for: z.array(text()).min(1),
    notFor: z.array(notFor),
    questions: z.array(text()).min(5).max(8),
    /** Indexes into `questions` held out for evaluation (one or two per card). */
    heldOut: z.array(z.number().int().nonnegative()).max(2),
    aiDescription: text(AI_DESCRIPTION_MAX_CHARS),
    cliOnly: cliOnly.nullable(),
    sources: z.array(source).min(1),
    review,
  })
  .superRefine((card, ctx) => {
    for (const i of card.heldOut) {
      if (i >= card.questions.length) {
        ctx.addIssue({ code: 'custom', path: ['heldOut'], message: `index ${i} is not a question` });
      }
    }
  });

export type Card = z.infer<typeof cardSchema>;

/** One `cards/<domain>.json`: cards keyed by the contract pathKey (for example `repo fork`). */
export const cardFileSchema = z.record(z.string().min(1), cardSchema);

export type CardFile = z.infer<typeof cardFileSchema>;
