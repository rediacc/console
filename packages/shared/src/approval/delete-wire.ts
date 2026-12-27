/** The wire form of a delete's question, apart from delete-approval.ts, which the approve page carries into the browser. */
import { z } from 'zod';
import type { DeleteQuestion } from './delete-approval.js';

const DeleteFactsSchema = z.strictObject({
  copies: z.array(z.string().min(1).max(200)).max(500),
  copiesPartial: z.boolean(),
  backup: z
    .strictObject({ snapshotId: z.string().min(1).max(200), provenAt: z.string().min(1).max(64) })
    .nullable(),
  keptDays: z.number().int().min(0).max(365),
  connection: z.string().max(200),
  configTeam: z.string().max(200).nullable(),
});

export const DeleteQuestionSchema = z.strictObject({
  guid: z.string().min(1).max(64),
  requestedAt: z.number().int().positive(),
  facts: DeleteFactsSchema,
  seal: z
    .string()
    .length(43)
    .regex(/^[A-Za-z0-9_-]+$/),
}) satisfies z.ZodType<DeleteQuestion>;
