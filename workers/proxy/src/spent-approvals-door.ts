/** What a caller of `SpentApprovals` needs, apart from the class: src/egress.ts runs in tests without Durable Objects. */
import type { SpentApprovals } from './spent-approvals';

/** A seal as the executor makes it: 32 bytes, base64url. */
const SEAL = /^[A-Za-z0-9_-]{43}$/;

export const isSeal = (value: unknown): value is string =>
  typeof value === 'string' && SEAL.test(value);

export async function sealHash(seal: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(seal));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

/** The one instance for an approval. Its name holds nothing that anybody else supplies, such as the organization. */
export async function spentApprovalsOf(
  namespace: DurableObjectNamespace<SpentApprovals>,
  seal: string
): Promise<DurableObjectStub<SpentApprovals>> {
  return namespace.get(namespace.idFromName(`spent:${await sealHash(seal)}`));
}
