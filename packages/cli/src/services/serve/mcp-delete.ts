/**
 * A person's yes to delete one original, asked for by a connected AI, as the executor takes it.
 *
 * The account server relays the question and the answer, and its word is not enough here: what is deleted does not come
 * back. So the executor seals its own question (the command's digest, the repository's GUID, its own clock and what the
 * page tells the person) under a key from the agent's secret, and it checks the passkey's signature itself, under the key
 * that the person's browser put into this connection's slice. The account server holds neither, and nor does the AI hold
 * the passkey. Right before the run the seal is spent in a memory outside both this process and the account server.
 */
import {
  askOf,
  checkDeleteAsk,
  type DeleteFacts,
  type DeleteQuestion,
  DeleteQuestionSchema,
  deleteChallenge,
  ReceiptAssertionSchema,
  sealDeleteAsk,
  verifyPasskeySignature,
} from '@rediacc/shared/approval';
import { WK_ACCOUNT_EGRESS_HOST } from '@rediacc/shared/config/well-known.generated';
import type { AgentGrantDeletes } from '@rediacc/shared/config-crypto';
import type { RdcConfig } from '@rediacc/shared/config-schema';
import { parseRef } from '@rediacc/shared/ref';
import { z } from 'zod';

export const SPEND_APPROVAL_URL = `http://${WK_ACCOUNT_EGRESS_HOST}/executor/v1/spend-approval`;
const SPEND_DEADLINE_MS = 10_000;

/** How long the machine keeps the disk of a deleted original. */
const KEPT_DAYS = 7;
/** The most copies a question names; the page says that there may be more. */
const COPIES_MAX = 200;

/** What the page tells the person, from the config this connection sees. */
export function deleteFacts(
  ref: string,
  config: RdcConfig,
  about: { connection: string; team: string | null; limited: boolean }
): DeleteFacts {
  const { name, tag } = parseRef(ref);
  const tags = Object.keys(config.resources?.repositories?.[name]?.tags ?? {});
  const copies = tags.filter((other) => other !== tag).map((other) => `${name}:${other}`);
  copies.sort((a, b) => a.localeCompare(b, 'en'));
  return {
    copies: copies.slice(0, COPIES_MAX),
    copiesPartial: about.limited || copies.length > COPIES_MAX,
    // The connection has no way to the backups' records, so nothing is claimed about them.
    backup: null,
    keptDays: KEPT_DAYS,
    connection: about.connection.slice(0, 200),
    configTeam: about.team,
  };
}

/** The question for one call, sealed with this executor's clock. */
export async function sealedQuestion(
  digest: string,
  guid: string,
  facts: DeleteFacts,
  secret: Uint8Array,
  now: number
): Promise<DeleteQuestion> {
  const unsealed = { guid, requestedAt: now, facts, seal: '' } as DeleteQuestion;
  return { ...unsealed, seal: await sealDeleteAsk(await askOf(digest, unsealed), secret) };
}

const DeleteReceiptSchema = z.object({
  requestId: z.string(),
  digest: z.string(),
  requesterId: z.string(),
  nonce: z.string().min(1),
  assertion: ReceiptAssertionSchema,
});

export interface ExpectedDelete {
  digest: string;
  guid: string;
  requesterId: string;
  requestId: string;
  key: AgentGrantDeletes['key'];
  secret: Uint8Array;
  now: number;
}

/**
 * The seal of the question a person said yes to, when everything about the answer is right; undefined otherwise. In
 * order: the form, the call in hand, this executor's own seal and clock, then the signature.
 */
export async function approvedDelete(
  receipt: unknown,
  deletion: unknown,
  expected: ExpectedDelete
): Promise<string | undefined> {
  const answer = DeleteReceiptSchema.safeParse(receipt);
  const question = DeleteQuestionSchema.safeParse(deletion);
  if (!answer.success || !question.success) return undefined;
  const { requestId, digest, requesterId, nonce, assertion } = answer.data;
  const { guid, seal } = question.data;
  const same =
    digest === expected.digest &&
    guid === expected.guid &&
    requesterId === expected.requesterId &&
    requestId === expected.requestId;
  if (!same) return undefined;
  const ask = await askOf(expected.digest, question.data);
  if (!(await checkDeleteAsk(ask, seal, expected.secret, expected.now)).ok) return undefined;
  const challenge = await deleteChallenge(ask, seal, nonce);
  const signed = await verifyPasskeySignature(assertion, expected.key, challenge);
  return signed.ok ? seal : undefined;
}

/** What the memory of used approvals said. Without its word nothing runs; only a hosted service has that memory. */
export type Spending = 'first' | 'used' | 'no-memory';

export async function spendApproval(
  seal: string,
  doFetch: typeof fetch = globalThis.fetch
): Promise<Spending> {
  try {
    const response = await doFetch(SPEND_APPROVAL_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ seal }),
      signal: AbortSignal.timeout(SPEND_DEADLINE_MS),
    });
    if (!response.ok) return 'no-memory';
    const answer = (await response.json()) as { first?: unknown } | null;
    if (typeof answer?.first !== 'boolean') return 'no-memory';
    return answer.first ? 'first' : 'used';
  } catch {
    return 'no-memory';
  }
}
