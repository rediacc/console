/**
 * Naming the paths a refused push reports (split out of remote-config-adapter.ts to keep it within
 * the file size budget).
 */

import {
  blindPointer,
  type ConfigBinding,
  derivePointerBlindingKey,
  type EncryptedConfigPayload,
  unwrapEnvelopeConfigKey,
} from '@rediacc/shared/config-crypto';
import { pathsToCommit } from '@rediacc/shared/config-schema';
import type { RdcConfig } from '../types/index.js';
import { RemotePreconditionError } from './remote-config-errors.js';

export interface PushedKeyContext {
  cek: CryptoKey;
  pushed: EncryptedConfigPayload['envelope'];
  binding: ConfigBinding;
  configId: string;
}

/**
 * The server names refused paths by their STORED envelope key, a blinded pointer under the
 * config's content key (the one the pushed envelope wraps). Map each back to the pointer it blinds
 * under that key (or the CEK, for a key another device's older push left), among the paths this push and
 * its base commit; a key that matches none (a value another device added) stays as the server
 * sent it.
 */
export async function namePreconditionPaths(
  error: RemotePreconditionError,
  keys: PushedKeyContext,
  docs: (RdcConfig | undefined)[]
): Promise<RemotePreconditionError> {
  const contentKey = await unwrapEnvelopeConfigKey(keys.pushed, keys.cek, keys.binding);
  const blindings = await Promise.all([
    derivePointerBlindingKey(contentKey, keys.configId),
    derivePointerBlindingKey(keys.cek, keys.configId),
  ]);
  const names = new Map<string, string>();
  for (const doc of docs) {
    if (!doc) continue;
    for (const pointer of pathsToCommit(JSON.parse(JSON.stringify(doc)))) {
      for (const blinding of blindings) {
        names.set(await blindPointer(blinding, pointer), pointer);
      }
    }
  }
  return new RemotePreconditionError(
    error.configName,
    error.paths.map((key) => names.get(key) ?? key)
  );
}
