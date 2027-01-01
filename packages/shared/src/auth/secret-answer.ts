/** Whether a run brings the answer to a secret question of an app, which asks for the passkey wherever it starts. */
import { SECRET_PREFIX } from '../cli-contract/ask-names.js';
import { optionGiven } from './first-login.js';

/**
 * The install hands a secret answer to an app only from a request that a person approved with the passkey
 * (packages/cli/src/commands/blueprint.ts). The field alone says that it is secret, and a masked value counts as given.
 */
export const bringsSecretAnswer = (params: Readonly<Record<string, unknown>>): boolean =>
  Object.entries(params).some(
    ([field, value]) => field.startsWith(SECRET_PREFIX) && optionGiven(value)
  );
