/** Reading the account server's `agent-session` answer: its form, its reason code, its ceiling, its policy keys and its step key. */

import type { StepKey } from '@rediacc/shared/advisory';
import type { RunSlicePolicyKey, RunSliceStepKey } from '@rediacc/shared/config-crypto';
import { fromBase64, importRunSlicePolicyKey, type PolicyKey } from '@rediacc/shared/config-crypto';
import { AgentSessionRefused } from './agent-grant-session-types.js';
import { type AgentSessionAnswer, pointerKey } from './agent-grant-wire.js';
import type { SessionPrincipal } from './sessions.js';

/** ` <code>` of an account error body that carries one, else empty: the reason a refusal names. */
export function codeOf(body: Record<string, unknown>): string {
  return typeof body.code === 'string' && body.code ? ` ${body.code}` : '';
}

/**
 * The `agent-session` answer with the ceiling the account recorded for a team grant: the org-level config whose
 * policy record bounds it (null for an org-level grant, or a team grant that recorded none).
 */
export type OpenAnswer = AgentSessionAnswer & { ceilingConfigId: string | null };

const ORG_ROLES = new Set<SessionPrincipal['orgRole']>(['owner', 'admin', 'member']);

const isTextOrNone = (value: unknown): boolean =>
  value === undefined || value === null || typeof value === 'string';

/** The body of an `agent-session` answer; undefined when a field that every session needs is missing or of another kind. */
export function openAnswerOf(body: unknown): OpenAnswer | undefined {
  if (typeof body !== 'object' || body === null) return undefined;
  const answer = body as AgentSessionAnswer & { ceilingConfigId?: string | null };
  const texts = [answer.wrappedSlice, answer.configToken, answer.configId, answer.userEmail];
  const isWhole =
    texts.every((text) => typeof text === 'string') &&
    isTextOrNone(answer.ceilingConfigId) &&
    answer.teamSlug !== undefined &&
    isTextOrNone(answer.teamSlug) &&
    !Number.isNaN(Date.parse(answer.expiresAt)) &&
    ORG_ROLES.has(answer.orgRole);
  return isWhole ? { ...answer, ceilingConfigId: answer.ceilingConfigId ?? null } : undefined;
}

/**
 * The grant's policy keys, as its slice carries them, each for its own pointer. A grant with no key for its own
 * config is refused (clean break: no grant is served without the policy its person is judged by).
 */
export async function importPolicyKeys(
  answer: AgentSessionAnswer,
  policy: RunSlicePolicyKey[]
): Promise<Map<string, PolicyKey>> {
  const own = pointerKey(answer.configId, answer.teamId);
  if (!policy.some((entry) => pointerKey(entry.configId, entry.teamId) === own)) {
    throw new AgentSessionRefused(
      'This agent grant carries no policy key for its config, so its policy cannot be read. Create the grant again.'
    );
  }
  const keys = new Map<string, PolicyKey>();
  for (const entry of policy) {
    try {
      keys.set(pointerKey(entry.configId, entry.teamId), await importRunSlicePolicyKey(entry));
    } catch {
      // A policy key that does not unwrap is a grant the executor cannot serve: refused, never a raw error.
      throw new AgentSessionRefused();
    }
  }
  return keys;
}

/**
 * Whether a team grant's recorded ceiling is the org-level pointer its slice carries a policy key for. The account
 * admits the ceiling's policy record to the grant's chain and the slice opens it; a grant whose two disagree, or
 * that names no ceiling, could not be judged, so it is refused.
 */
export function ceilingMatches(answer: OpenAnswer, policy: RunSlicePolicyKey[]): boolean {
  if (answer.teamId === null) return true;
  const slicePointer = policy.find((entry) => (entry.teamId ?? null) === null)?.configId ?? null;
  return answer.ceilingConfigId !== null && answer.ceilingConfigId === slicePointer;
}

/** The step key a grant's slice carries, with its raw bytes. */
export function stepKeyOf(carried: RunSliceStepKey | undefined): StepKey | undefined {
  if (!carried) return undefined;
  const { configId, configKeyVersion, key } = carried;
  return { configId, configKeyVersion, key: fromBase64(key) };
}
