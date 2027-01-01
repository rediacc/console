/** The addresses of `machine infra set`, and the word that takes one away. */

import type { InfraConfig } from '../../types/index.js';
import { normalizeIp } from '../../utils/config-schema.js';

/** What stands in the place of an address that a machine is to lose. */
const NONE = 'none';

export const isTakenAway = (value: string | undefined): boolean =>
  value?.trim().toLowerCase() === NONE;

/** The change of one address. For one that is to go the key is there without a value. */
export function addressOf(
  key: 'publicIPv4' | 'publicIPv6' | 'privateAddress',
  value: string | undefined
): Partial<InfraConfig> {
  if (!value) return {};
  return { [key]: isTakenAway(value) ? undefined : normalizeIp(value) };
}
