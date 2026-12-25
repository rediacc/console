/**
 * How a browser says which way of handing a vault key over it knows. The account server takes a key change, a seal, a
 * team store's import and a catch-up only from a page that asks for the codes (compared-key.ts); a page loaded before is
 * told to reload.
 */
export const VAULT_CLIENT_HEADER = 'X-Vault-Client';
export const VAULT_CLIENT_VERSION = 2;
export const VAULT_CLIENT_OUTDATED = 'vault_client_outdated';

/** Whether the header value names a client of this version or a later one. */
export function isCurrentVaultClient(value: string | undefined): boolean {
  return /^\d{1,4}$/.test(value ?? '') && Number(value) >= VAULT_CLIENT_VERSION;
}
