/**
 * What an outside AI may ask its person to approve (PLAN-cli-approval-tap AP6): a call over hosted MCP that policy
 * holds for a confirmation becomes an action request of kind `mcp-grant`, which the grant's person decides on the
 * approve page with a passkey. No AI of ours is involved.
 *
 * The executor asks with {@link grantMayAsk}, the account server judges the wire step again with the same function,
 * and both answer no for anything they do not know.
 */
import { z } from 'zod';
import { type DigestStep, isHashedStepValue } from '../advisory/step-digest.js';
import { contractSlotReadable } from '../advisory/step-display.js';
import { isDeleteCommand } from '../auth/approval.js';
import type { ContractCommand } from '../cli-contract/types.js';
import { agentGrantHkdf } from '../config-crypto/agent-grant.js';
import { toBase64Url } from '../config-crypto/exec-channel.js';
import { DeleteQuestionSchema } from './delete-wire.js';
import { ACTION_REQUEST_TTL_MS, gateReasons, RaiseActionRequestSchema } from './request.js';

/**
 * The switch of these approvals on one account server: its var `REDIACC_MCP_APPROVALS`. Only the exact value `on` is
 * on. While it is off a raise is refused, and the AI hears the line the person can run, as before.
 */
export function mcpApprovalsOn(value: unknown): boolean {
  return value === 'on';
}

/** The limits of one grant, beside the ones every requester has. */
export const GRANT_APPROVAL_LIMITS = {
  /** New requests one grant may raise within {@link ACTION_REQUEST_TTL_MS}. */
  raises: 5,
  windowMs: ACTION_REQUEST_TTL_MS,
  /** After this many declined ones in that time the grant asks for nothing until it is over. */
  declines: 2,
} as const;

/** Why a call cannot be put to the person: what it does is out of reach over MCP, or the page could not show all of it. */
export type CannotAsk = 'command' | 'hidden-value';

function isSet(value: unknown): boolean {
  return value !== undefined && value !== null && value !== false;
}

/** Commands that can replace what stands at their destination, which the contract does not mark and the page would not say. */
const REPLACES_A_COPY: ReadonlySet<string> = new Set(['repo push']);

/** Options that let a run overwrite what it should stop at, or act on more than the one repository it names. */
const WIDENING_PARAMS = ['force', 'all', 'include-forks'] as const;

/**
 * Whether a command changes the vault itself: switches it off, puts an older config in place, changes its key. That stays
 * with the person in their own terminal or in the web console (operator ruling of 2026-12-26).
 */
const changesVault = ({ pathKey, severity }: ContractCommand): boolean =>
  pathKey.startsWith('vault ') && severity !== 'none';

/** Whether the page would draw a placeholder for one of these values. */
function hides(
  entry: ContractCommand,
  where: 'params' | 'positionals',
  values: Record<string, unknown>
): boolean {
  const readable = contractSlotReadable(entry);
  return Object.entries(values).some(
    ([key, value]) => isSet(value) && (isHashedStepValue(value) || !readable(where, key))
  );
}

/**
 * Whether a held call may be put to the person, or why not. Out of reach whatever the person says: a delete, a
 * command that cannot be undone or whose way back is unknown, one that can lose data only a backup brings back
 * (`needsRecoveryPoint`: merge, pull, restore), a push, which can replace a copy on the other machine, any `--force`, a run over every repository, a key, slot, policy or machine-secret change, and a
 * reveal, whose result would go through the AI. Nor any change of the vault itself. A value the page would draw as a placeholder (a shell command, a
 * free name) is not asked about either, since the person would approve what they cannot read.
 *
 * `slots` may be the raw run or the wire step: a value counts as hidden when its slot is not readable.
 */
export function grantMayAsk(
  entry: ContractCommand | undefined,
  slots: Pick<DigestStep, 'params' | 'positionals'>
): { ok: true } | { ok: false; why: CannotAsk } {
  const undoable = entry?.reversibility?.class === 'R' || entry?.reversibility?.class === 'U';
  if (!entry || !undoable || isDeleteCommand(entry.pathKey) || changesVault(entry)) {
    return { ok: false, why: 'command' };
  }
  const run = { params: slots.params ?? {}, positionals: slots.positionals ?? {} };
  const out = new Set(['delete', 'secret-reveal', 'key-change', 'machine-secret']);
  const loses =
    entry.reversibility?.needsRecoveryPoint === true || REPLACES_A_COPY.has(entry.pathKey);
  const wide = WIDENING_PARAMS.some((name) => isSet(run.params[name]));
  if (loses || wide || gateReasons(entry, run).some((reason) => out.has(reason))) {
    return { ok: false, why: 'command' };
  }
  const hidden = hides(entry, 'params', run.params) || hides(entry, 'positionals', run.positionals);
  return hidden ? { ok: false, why: 'hidden-value' } : { ok: true };
}

/**
 * Whether a call is the one delete an outside AI may ask for, on a connection whose person ticked it: `repo delete` of
 * one repository and nothing beside it, so no `--now`, no backups with it and nothing the page would not show.
 */
export function grantMayAskDelete(
  entry: ContractCommand | undefined,
  slots: Pick<DigestStep, 'params' | 'positionals'>
): boolean {
  if (entry?.pathKey !== 'repo delete' || !entry.repoPositional) return false;
  if (Object.values(slots.params ?? {}).some(isSet)) return false;
  const given = Object.entries(slots.positionals ?? {}).filter(([, value]) => isSet(value));
  return (
    given.length === 1 &&
    given[0][0] === entry.repoPositional &&
    !hides(entry, 'positionals', slots.positionals ?? {})
  );
}

/**
 * The poll secret of a grant's request, derived from the agent's secret and what the call is `bound` to, its step
 * digest and the GUID of its repository: the hosted server keeps
 * nothing between calls, so the same call finds its request again without the AI carrying an id.
 */
export async function grantPollSecret(agentSecret: Uint8Array, bound: string): Promise<string> {
  const encoder = new TextEncoder();
  return toBase64Url(
    await agentGrantHkdf(
      agentSecret,
      encoder.encode(bound),
      encoder.encode('rediacc-agent-approval-poll-v1'),
      32
    )
  );
}

/** The body of `POST /action-requests/grant`: the raise, and the auth tag that proves the grant. */
export const RaiseGrantRequestSchema = z.strictObject({
  authTag: z.string().min(1).max(128),
  request: RaiseActionRequestSchema,
  /** Set for a delete, which is decided with a passkey and the typed name on a page of its own. */
  deletion: DeleteQuestionSchema.optional(),
});
