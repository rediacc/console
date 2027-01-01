import { ConfigServerError } from '../services/config/config-server-client.js';
import { type PolicyHighWater, parsePolicyRecordField } from '../services/config/policy-record.js';
import type { SyncRecord, TokenLease } from './remote-token-storage.js';

/** `GET /configs/:id/policy`: the record, or null when the server holds none for that config. */
export async function fetchPolicyRecord(
  get: (path: string) => Promise<{ data: Record<string, unknown> }>,
  configId: string,
  teamId: string | null
) {
  const path = `/account/api/v1/configs/${configId}/policy${teamId ? `?teamId=${teamId}` : ''}`;
  const answer = await get(path).catch((error: unknown) => {
    if (error instanceof ConfigServerError && error.status === 404) {
      throw new ConfigServerError(
        `The policy record was requested for config ${configId} (GET /configs/${configId}/policy) and the server answered 404, so it has no such route or does not know this config: ${error.message}`,
        404,
        error.code,
        error.newServerToken
      );
    }
    throw error;
  });
  return parsePolicyRecordField(answer.data.policy);
}

/** The policy high-water marks of a config's token file, raised under the lease. */
export function policyHighWaterOf(
  lease: TokenLease,
  configName: string,
  syncRecord: (lease: TokenLease) => SyncRecord | undefined
): PolicyHighWater {
  return {
    get: (key) => syncRecord(lease)?.policyHighWater?.[key],
    raise: async (key, version) => {
      const seen = syncRecord(lease);
      if (!seen) {
        throw new Error(
          `No sync record for config "${configName}": a policy is read only after a pull.`
        );
      }
      const marks = seen.policyHighWater ?? {};
      if (version <= (marks[key] ?? 0)) return;
      await lease.recordSync({ ...seen, policyHighWater: { ...marks, [key]: version } });
    },
  };
}
