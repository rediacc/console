import { type AiMessageBody, AiMessageBodySchema } from '@rediacc/shared/ai/seal';
import { z } from 'zod';
import checkBackups from './check-backups.json';
import fixACve from './fix-a-cve.json';
import forkARepo from './fork-a-repo.json';
import moveARepo from './move-a-repo.json';

/**
 * A sample conversation for the site: invented data in the portal chat's own message format
 * (R25 data contract). `messages` is validated with the shared `AiMessageBodySchema`, the same
 * schema `parseScenarioTranscript` applies to a recorded transcript, so a change to the chat's
 * message model fails here first.
 */
const SampleChatSchema = z.strictObject({
  id: z.string().regex(/^[a-z0-9-]+$/),
  title: z.string().min(1),
  /** The console animation family the run card plays (private/account/web .../animations/families). */
  family: z.enum(['cow-clone', 'backup-vault', 'transfer', 'health-check', 'lifecycle']),
  /** The family's fixture name, or a note when the family has none as JSON. */
  fixture: z.string().min(1),
  /** Where the shown numbers and behaviour are proven; a note for maintainers, never rendered. */
  source: z.string().min(1),
  messages: z.array(AiMessageBodySchema).min(2),
});

interface SampleChat {
  id: string;
  title: string;
  family: 'cow-clone' | 'backup-vault' | 'transfer' | 'health-check' | 'lifecycle';
  fixture: string;
  source: string;
  messages: AiMessageBody[];
}

const raw: readonly unknown[] = [forkARepo, checkBackups, moveARepo, fixACve];

/** The four sample conversations, parsed once at import. */
export const sampleChats: readonly SampleChat[] = raw.map((entry) => SampleChatSchema.parse(entry));

export { SampleChatSchema };
export type { SampleChat };
