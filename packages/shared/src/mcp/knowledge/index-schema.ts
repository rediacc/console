import { z } from 'zod';

/** What the chat can do with a command: call its tool, hand the person the line, or name it as terminal only. */
const runSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('tool'), tool: z.string().min(1) }),
  z.strictObject({
    kind: z.literal('handoff'),
    line: z.string().min(1),
    reason: z.string().min(1),
    /** The command takes a secret, which the person types in the terminal and never in the chat. */
    secret: z.literal(true).optional(),
  }),
  z.strictObject({ kind: z.literal('terminal'), reason: z.string().min(1) }),
]);

/** One command card of the index. `terms` is matched and never shown: the intents and the questions that are not held out. */
export const commandEntrySchema = z.strictObject({
  path: z.string().min(1),
  purpose: z.string().min(1),
  notFor: z.array(z.strictObject({ use: z.string().min(1), when: z.string().min(1) })),
  signature: z.string(),
  example: z.string(),
  run: runSchema,
  terms: z.array(z.string()),
});

/** One chunk of the English docs. */
export const docEntrySchema = z.strictObject({
  title: z.string().min(1),
  heading: z.string(),
  /** The headings above it on its page: shown before the heading, never ranked. */
  above: z.string().min(1).optional(),
  /** What the page is about, as it says itself: on the chunk that opens the page, ranked and never shown. */
  about: z.string().min(1).optional(),
  url: z.string().regex(/^\/en\/docs\/[^\s#]+(#\S+)?$/),
  text: z.string().min(1),
});

export const searchIndexSchema = z.object({
  schema: z.literal(1),
  commands: z.array(commandEntrySchema),
  docs: z.array(docEntrySchema),
});

export interface CommandEntry extends z.infer<typeof commandEntrySchema> {}
export interface DocEntry extends z.infer<typeof docEntrySchema> {}
export interface SearchIndex extends z.infer<typeof searchIndexSchema> {}
