/**
 * A person's yes to delete one original, asked for by a connected AI, as the executor takes it.
 *
 * The account server relays the question and the answer, and its word is not enough here: what is deleted does not come
 * back. So the executor seals its own question (the command's digest, the repository's GUID, its own clock and what the
 * page tells the person) under a key from the agent's secret, and it checks the answer itself (shared
 * approval/delete-receipt.ts), under the key
 * that the person's browser put into this connection's slice. The account server holds neither, and nor does the AI hold
 * the passkey. Right before the run the seal is spent in a memory outside both this process and the account server.
 */
import {
  askOf,
  type DeleteFacts,
  type DeleteQuestion,
  sealDeleteAsk,
} from '@rediacc/shared/approval';
import { WK_ACCOUNT_EGRESS_HOST } from '@rediacc/shared/config/well-known.generated';
import type { RdcConfig } from '@rediacc/shared/config-schema';
import { parseRef } from '@rediacc/shared/ref';
import type { AgentGrantScopeAnswer } from './agent-grant-session.js';
import { isLimited, mayHearOf } from './mcp-call-scope.js';

export const SPEND_APPROVAL_URL = `http://${WK_ACCOUNT_EGRESS_HOST}/executor/v1/spend-approval`;
const SPEND_DEADLINE_MS = 10_000;

/** How long the machine keeps the disk of a deleted original. */
const KEPT_DAYS = 7;
/** The most copies a question names; the page says that there may be more. */
const COPIES_MAX = 200;

/**
 * What the page tells the person, from the config this connection sees. The AI holds the link and can read it all, so a
 * copy outside the connection's limits is not named; that there may be more is said.
 */
export async function deleteFacts(
  ref: string,
  config: RdcConfig,
  scope: AgentGrantScopeAnswer
): Promise<DeleteFacts> {
  const { name, tag } = parseRef(ref);
  const tags = Object.keys(config.resources?.repositories?.[name]?.tags ?? {});
  const copies: string[] = [];
  for (const other of tags) {
    const copy = `${name}:${other}`;
    if (other !== tag && (await mayHearOf(scope, copy, config))) copies.push(copy);
  }
  copies.sort((a, b) => a.localeCompare(b, 'en'));
  return {
    copies: copies.slice(0, COPIES_MAX),
    copiesPartial: isLimited(scope) || copies.length > COPIES_MAX,
    // The connection has no way to the backups' records, so nothing is claimed about them.
    backup: null,
    keptDays: KEPT_DAYS,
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
