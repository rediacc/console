/**
 * The list of changes that a person starts with one press (operator, 2026-12-28: "One checked list"). It is a form without
 * questions: the assistant names every changing command of a request, the executor checks them all, and the person sees what
 * will happen and what stands in the way before the first one runs. It travels as a form of the kind `changes` and has no
 * right that a form does not have.
 */
import { z } from 'zod';

/** The tool by which a model asks for a list. */
export const AI_CHANGE_LIST_TOOL = 'change_list';

const TEXT_MAX = 600;
const NAME_MAX = 200;
const commandIndex = z.number().int().nonnegative().max(11);

/** Why a step cannot run as planned. `text` is the executor's own, and its names those of the config. */
const BlockedSchema = z.strictObject({
  command: commandIndex,
  /** `policy`: a rule of the organization; `taken`: a name that is in use; `here`: the app is on that machine already. */
  kind: z.enum(['policy', 'taken', 'here']),
  /** The name that is in use, or the app. */
  name: z.string().max(NAME_MAX).optional(),
  machine: z.string().max(NAME_MAX).optional(),
  /** The rule's reason; the page has its own words for the others. */
  text: z.string().max(TEXT_MAX).optional(),
});

/** What is worth to know before Start and stops nothing. */
const NoteSchema = z.strictObject({
  command: commandIndex,
  kind: z.literal('no-domain'),
  machine: z.string().max(NAME_MAX),
});

/** What the check of a list found, for the page. */
export const AiChangeListSchema = z.strictObject({
  blocked: z.array(BlockedSchema).max(24),
  notes: z.array(NoteSchema).max(24),
  /** Apps that the person named and that no step is about: a small model takes one app for another. */
  unused: z.array(z.string().max(NAME_MAX)).max(5).optional(),
});

type AiChangeList = z.infer<typeof AiChangeListSchema>;

export type { AiChangeList };

/** The most lines of a list that a person made. */
export const AI_TYPED_LIST_MAX = 12;

/** What the check of a list without an assistant answers: a list with problems or something blocked cannot be started. */
export const AiListCheckSchema = z.strictObject({
  /** A line that is no command that runs here, or that names nothing of the config. */
  problems: z
    .array(z.strictObject({ command: commandIndex, text: z.string().max(4000) }))
    .max(AI_TYPED_LIST_MAX),
  list: AiChangeListSchema,
});

type AiListCheck = z.infer<typeof AiListCheckSchema>;

export type { AiListCheck };
