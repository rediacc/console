/** Reading the account server's `agent-session` answer: its reason code, its ceiling and its step key. */

import type { StepKey } from '@rediacc/shared/advisory';
import type { RunSlicePolicyKey, RunSliceStepKey } from '@rediacc/shared/config-crypto';
import { fromBase64 } from '@rediacc/shared/config-crypto';
import type { AgentSessionAnswer } from './agent-grant-wire.js';

/** ` <code>` of an account error body that carries one, else empty: the reason a refusal names. */
export function codeOf(body: Record<string, unknown>): string {
  return typeof body.code === 'string' && body.code ? ` ${body.code}` : '';
}

/**
 * The `agent-session` answer with the ceiling the account recorded for a team grant: the org-level config whose
 * policy record bounds it (null for an org-level grant, or a team grant that recorded none).
 */
export type OpenAnswer = AgentSessionAnswer & { ceilingConfigId: string | null };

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
