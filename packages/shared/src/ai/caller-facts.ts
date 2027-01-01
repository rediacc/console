/**
 * WHO WRITES IN A CHAT, as our own server tells the executor with each message. The text an organization accepts for
 * Rediacc AI (../ai-credits/consent.ts, version 5) names exactly these facts, and nothing else of the person may be
 * added: no email address, not as a stand-in for a missing name either, no id, nobody but the one who writes.
 *
 * `role` and `leadsTeam` go with every message. `names` is there only while an owner or admin of the organization has
 * switched it on. `rediaccAi` says that the organization has accepted the text that names all this: without it the
 * executor gives none of it to Rediacc AI. An organization's own provider is told by its own switch alone.
 *
 * The facts explain and never permit: every right is judged where the command or the page is.
 */
import { z } from 'zod';

/** The longest name of a person, a team or an organization that is told, in characters. */
export const CALLER_NAME_MAX = 80;
/** The most teams that are told. */
export const CALLER_TEAMS_MAX = 10;

/**
 * Counted in code units, of which a rare character takes two: a name of such characters is taken in full, and one of
 * ordinary letters up to twice the length that is told. `plainName` cuts it.
 */
const NameSchema = z
  .string()
  .min(1)
  .max(2 * CALLER_NAME_MAX);

export const AiCallerSchema = z.strictObject({
  role: z.enum(['owner', 'admin', 'member']),
  /** The person is an admin of at least one team, which is not named. */
  leadsTeam: z.boolean(),
  /** The organization has accepted the text in force of Rediacc AI. */
  rediaccAi: z.boolean(),
  names: z
    .strictObject({
      person: NameSchema.optional(),
      teams: z.array(NameSchema).max(CALLER_TEAMS_MAX),
      organization: NameSchema.optional(),
    })
    .optional(),
});

type AiCaller = z.infer<typeof AiCallerSchema>;

export type { AiCaller };

/**
 * A name as it may stand in a line for the model: letters, digits and the few marks that names have, on one line. A name
 * is free text that a person typed, so nothing is left of it that could end the sentence it stands in.
 */
export function plainName(name: string): string | undefined {
  const plain = name
    .normalize('NFC')
    .replaceAll(/[^\p{L}\p{M}\p{N} .,&'()_/-]/gu, ' ')
    .replaceAll(/\s+/g, ' ')
    .trim();
  // By characters: a cut through the middle of one leaves a broken half.
  const short = [...plain].slice(0, CALLER_NAME_MAX).join('').trim();
  return short === '' ? undefined : short;
}
