/**
 * A yes of the grant's person for one exact call of an outside AI (PLAN-cli-approval-tap AP6).
 *
 * `decide()` holds a change of an original for a confirmation. Nothing the AI sends can be that confirmation, so the
 * executor raises an action request on the account server, and the person decides it on the approve page with a
 * passkey. The first call answers {@link PENDING_APPROVAL} at once, with the link: a client shows what an AI says
 * only between calls. The same call again finds the request and waits a while for the answer.
 *
 * WHAT THE YES IS BOUND TO. The executor computes the step digest of the call in hand under the config's step key,
 * and the redeemed receipt must name that digest, this grant, and a passkey challenge derived from the digest
 * (`checkActionReceipt`). The account server verified the passkey and hands a receipt out once. So a changed
 * argument, another grant and a second run each need a yes of their own.
 *
 * A delete of an original takes more: mcp-delete.ts.
 *
 * Every failure here ends in a refusal: an account server that does not answer, a grant made before grants carried
 * the step key, a value the page could not show.
 */
import type { DigestStep } from '@rediacc/shared/advisory';
import {
  ACTION_REQUEST_LIMITS,
  actionPollVerifier,
  approvedDelete,
  type CannotAsk,
  checkActionReceipt,
  type DeleteFacts,
  grantMayAsk,
  grantMayAskDelete,
  grantPollSecret,
  hashedRaiseStep,
  runStepDigest,
  summaryCommandLine,
  summaryTargets,
} from '@rediacc/shared/approval';
import type { ContractCommand } from '@rediacc/shared/cli-contract';
import type { AiApprovalCommand } from '@rediacc/shared/cli-contract/wire';
import { type AgentGrantDeletes, deriveAuthTag } from '@rediacc/shared/config-crypto';
import type { RdcConfig } from '@rediacc/shared/config-schema';
import { parseRef } from '@rediacc/shared/ref';
import { placementViewFromConfig, resolveMachine } from '../addressing/resolve-machine.js';
import { argvHashOf } from '../ai/approvals.js';
import type { AiToolGate } from '../ai/guards/pipeline.js';
import type { AgentGrantSessions } from './agent-grant-session.js';
import { parseSecret } from './agent-grant-wire.js';
import { sealedQuestion } from './mcp-delete.js';

const ROUTE = '/account/api/v1/action-requests';

/** A call as the person signs it, and the identity of the repository it names. */
export interface PinnedCall {
  args: Record<string, unknown>;
  /** The repository's GUID: a repository deleted and made anew under the same name is another one. */
  guid: string;
}

/**
 * The call as the person signs it: its repository with name, tag and machine, so that the page shows which one it is
 * and a name that comes to mean another repository later makes another command. Undefined when the call names no
 * single repository of the config.
 *
 * The page cannot show the GUID, so it is bound beside the digest: in the poll secret, which finds the request again
 * and redeems it, and in the comparison before the run. A promote keeps name and GUID while the data under them
 * changes. That needs no more: what may be asked can be undone and loses no data, and promoting an original takes a
 * person of its own.
 */
export async function pinnedCall(
  { repoPositional }: Pick<ContractCommand, 'repoPositional'>,
  args: Record<string, unknown>,
  config: RdcConfig
): Promise<PinnedCall | undefined> {
  const ref = repoPositional ? args[repoPositional] : undefined;
  if (!repoPositional || typeof ref !== 'string') return undefined;
  try {
    const { tag, machine } = await resolveMachine(ref, placementViewFromConfig(config));
    const { name } = parseRef(ref);
    const guid = config.resources?.repositories?.[name]?.tags[tag]?.repositoryGuid;
    if (!guid) return undefined;
    return { args: { ...args, [repoPositional]: `${name}:${tag}@${machine}` }, guid };
  } catch {
    return undefined;
  }
}

/** How long a repeated call waits for the person, so that a yes in time still leaves the run its share of the window. */
export const APPROVAL_WAIT_MS = 30_000;

/** Why the person was not asked: the caller answers the plain refusal, and says so where a person can change it. */
export type NotAsked = CannotAsk | 'old-connection' | 'off' | 'unavailable';

/** The request as the AI shows it to the person. */
export interface WaitingRequest {
  approveUrl: string;
  matchCode: string;
  expiresAt: string;
}

export type PersonAnswer =
  /** `seal` is set for a delete: the yes is spent under it before the run. */
  | { kind: 'approved'; seal?: string }
  | ({ kind: 'waiting'; asked: 'now' | 'before' } & WaitingRequest)
  | { kind: 'declined' }
  /** The yes ended, or another call of the same command took it. */
  | { kind: 'spent' }
  /** A delete was approved, and this server cannot tell whether that yes was used before. */
  | { kind: 'no-memory' }
  /** Another command of this connection waits, or it has asked too often. */
  | { kind: 'busy'; reason: string }
  | { kind: 'not-asked'; why: NotAsked };

export interface PersonCall {
  grantId: string;
  /** The agent's secret as the call carried it; used for the auth tag and the poll secret, and kept nowhere. */
  secret: string;
  entry: ContractCommand;
  params: Record<string, unknown>;
  positionals: Record<string, unknown>;
  /** The repository's GUID ({@link PinnedCall}). */
  guid: string;
  /** Set for a delete the person ticked: what the page tells them, and the passkey whose signature counts. */
  deletion?: { ref: string; facts: DeleteFacts; key: AgentGrantDeletes['key'] };
  /** The most this call may wait. */
  waitMs: number;
}

interface Clock {
  now: () => number;
  sleep: (ms: number) => Promise<void>;
}

const CLOCK: Clock = {
  now: Date.now,
  sleep: (ms) => new Promise<void>((resolve) => setTimeout(resolve, ms)),
};

/**
 * The gate of the one call the person approved: it lends one grant, for exactly this command, and holds nothing, as
 * `MCP_GATE`. Made anew for each redeemed receipt.
 */
export function approvedCallGate(
  approved: AiApprovalCommand,
  { deletes = false }: { deletes?: boolean } = {}
): AiToolGate {
  const wanted = argvHashOf(approved);
  let left = true;
  return {
    ...(deletes ? { deletes: true as const } : {}),
    hold: () => Promise.resolve(null),
    takeGrant: (command) => {
      if (!left || argvHashOf(command) !== wanted) return false;
      left = false;
      return true;
    },
  };
}

/** The pause between two polls: a little over what the account server admits. */
const POLL_EVERY_MS = ACTION_REQUEST_LIMITS.pollIntervalMs + 500;

interface Reply {
  status: number;
  body: Record<string, unknown>;
}

/** One post to the action-request routes; undefined when the account server gave no usable answer. */
async function post(
  sessions: AgentGrantSessions,
  path: string,
  body: unknown,
  bearer: boolean
): Promise<Reply | undefined> {
  const client = sessions.accountClient();
  try {
    const response = await client.fetch(`${client.accountUrl.replace(/\/+$/, '')}${ROUTE}${path}`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        ...(bearer ? { authorization: `Bearer ${client.executorToken}` } : {}),
      },
      body: JSON.stringify(body),
    });
    const parsed = (await response.json().catch(() => null)) as Record<string, unknown> | null;
    return { status: response.status, body: parsed ?? {} };
  } catch {
    return undefined;
  }
}

interface Raised extends WaitingRequest {
  id: string;
  status: string;
  known: boolean;
}

function raisedOf({ body }: Reply): Raised | undefined {
  const request = body.request as Record<string, unknown> | undefined;
  const { approveUrl, known } = body;
  if (typeof request?.id !== 'string' || typeof request.status !== 'string') return undefined;
  if (typeof approveUrl !== 'string' || typeof request.matchCode !== 'string') return undefined;
  if (typeof request.expiresAt !== 'string') return undefined;
  const { id, status, matchCode, expiresAt } = request as Record<string, string>;
  return { id, status, matchCode, expiresAt, approveUrl, known: known === true };
}

/** What a refused raise means for the call. */
function refusedRaise({ status, body }: Reply): PersonAnswer {
  const reason = typeof body.error === 'string' ? body.error : '';
  if (status === 409 || status === 429) return { kind: 'busy', reason };
  const off = body.code === 'ACTION_REQUEST_GRANTS_OFF' || status === 404;
  return { kind: 'not-asked', why: off ? 'off' : 'unavailable' };
}

/** The digest of the call in hand, and what goes to the account server about it. */
async function raiseBody(
  sessions: AgentGrantSessions,
  call: PersonCall,
  secret: Uint8Array,
  now: number
) {
  const stepKey = sessions.stepKey(call.grantId);
  if (!stepKey) return undefined;
  const run: DigestStep = {
    pathKey: call.entry.pathKey,
    params: call.params,
    positionals: call.positionals,
  };
  const digest = await runStepDigest(run, stepKey);
  const step = await hashedRaiseStep(run, stepKey);
  const pollSecret = await grantPollSecret(secret, `${digest}|${call.guid}`);
  const body = {
    authTag: await deriveAuthTag(secret),
    request: {
      requesterKind: 'mcp-grant',
      requesterId: call.grantId,
      step,
      stepDigest: digest,
      summary: {
        command: summaryCommandLine(call.entry, step),
        ...summaryTargets(call.entry, step),
        // The account server puts the name the person gave this connection.
        requesterLabel: '',
        deviceLabel: null,
      },
      pollVerifier: await actionPollVerifier(pollSecret),
    },
    ...(call.deletion
      ? { deletion: await sealedQuestion(digest, call.guid, call.deletion.facts, secret, now) }
      : {}),
  };
  return { digest, pollSecret, body };
}

/** The answer of a finished poll, or undefined while the person has not decided. */
async function settled(
  reply: Reply | undefined,
  expected: { digest: string; requesterId: string; requestId: string; now: number },
  deletion?: { ref: string; guid: string; key: AgentGrantDeletes['key']; secret: Uint8Array }
): Promise<PersonAnswer | undefined> {
  // No answer, or asked too soon: the next poll tells.
  if (!reply || reply.status === 429 || reply.status >= 500) return undefined;
  if (reply.status !== 200) return { kind: 'spent' };
  const { status, receipt } = reply.body;
  if (status === 'pending') return undefined;
  if (status === 'declined') return { kind: 'declined' };
  if (status !== 'consumed') return { kind: 'spent' };
  if (deletion) {
    const seal = await approvedDelete(reply.body, { ...expected, ...deletion });
    return seal ? { kind: 'approved', seal } : { kind: 'spent' };
  }
  return await undoableYes(receipt, expected);
}

/** A redeemed yes to a change that can be undone, checked against the call in hand. */
async function undoableYes(
  receipt: unknown,
  expected: { digest: string; requesterId: string; requestId: string; now: number }
): Promise<PersonAnswer> {
  const checked = await checkActionReceipt(receipt, expected);
  // The account server names the approver; which person that is, this server cannot tell from anything it holds.
  const own = (receipt as { requestId?: unknown }).requestId === expected.requestId;
  return checked.ok && own ? { kind: 'approved' } : { kind: 'spent' };
}

/** Poll one request until the person decides or the call's wait is over. */
async function awaited(
  sessions: AgentGrantSessions,
  call: PersonCall,
  request: Raised,
  raise: { digest: string; pollSecret: string; secret: Uint8Array },
  until: number,
  clock: Clock
): Promise<PersonAnswer | undefined> {
  for (;;) {
    const path = `/${encodeURIComponent(request.id)}/poll`;
    const reply = await post(sessions, path, { pollSecret: raise.pollSecret }, false);
    const expected = {
      digest: raise.digest,
      requesterId: call.grantId,
      requestId: request.id,
      now: clock.now(),
    };
    const { deletion, guid } = call;
    const answer = await settled(
      reply,
      expected,
      deletion && { ref: deletion.ref, guid, key: deletion.key, secret: raise.secret }
    );
    if (answer || clock.now() + POLL_EVERY_MS >= until) return answer;
    await clock.sleep(POLL_EVERY_MS);
  }
}

/** Raise the request, or find the one this call has, and take the person's answer when there is one. */
async function raisedAnswer(
  sessions: AgentGrantSessions,
  call: PersonCall,
  secret: Uint8Array,
  clock: Clock
): Promise<PersonAnswer> {
  const until = clock.now() + call.waitMs;
  const raise = await raiseBody(sessions, call, secret, clock.now());
  if (!raise) return { kind: 'not-asked', why: 'old-connection' };
  const reply = await post(sessions, '/grant', raise.body, true);
  if (!reply) return { kind: 'not-asked', why: 'unavailable' };
  if (reply.status !== 200 && reply.status !== 201) return refusedRaise(reply);
  const raised = raisedOf(reply);
  if (!raised) return { kind: 'not-asked', why: 'unavailable' };
  if (raised.status === 'declined') return { kind: 'declined' };
  const { approveUrl, matchCode, expiresAt, known } = raised;
  const waiting = { kind: 'waiting', approveUrl, matchCode, expiresAt } as const;
  if (!known) return { ...waiting, asked: 'now' };
  const answer = await awaited(sessions, call, raised, { ...raise, secret }, until, clock);
  return answer ?? { ...waiting, asked: 'before' };
}

/** Ask the grant's person about one held call, or learn what they answered. Never throws. */
export async function askPerson(
  sessions: AgentGrantSessions,
  call: PersonCall,
  clock: Clock = CLOCK
): Promise<PersonAnswer> {
  const may = call.deletion
    ? ({ ok: grantMayAskDelete(call.entry, call), why: 'command' } as const)
    : grantMayAsk(call.entry, call);
  if (!may.ok) return { kind: 'not-asked', why: may.why };
  const secret = parseSecret(call.secret);
  if (!secret) return { kind: 'not-asked', why: 'unavailable' };
  try {
    return await raisedAnswer(sessions, call, secret, clock);
  } catch {
    return { kind: 'not-asked', why: 'unavailable' };
  } finally {
    secret.fill(0);
  }
}
