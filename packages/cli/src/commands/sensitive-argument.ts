/**
 * The declaration that a positional takes a secret (a token, a password, a key, a redeemable code).
 *
 * A command declares such a positional with `.addArgument(sensitiveArgument('<code>', ...))` in
 * place of `.argument(...)`. The CLI contract generator (packages/cli/scripts/generate-cli-contract.ts)
 * reads the mark and emits `sensitive: true` on the positional, and `maskParams`
 * (packages/shared/src/cli-contract/mask.ts) then masks the value by contract whatever the
 * positional is called. The name rule stays the fallback for every positional that declares nothing.
 */
import { Argument } from 'commander';

const SENSITIVE_ARGUMENTS = new WeakSet<Argument>();

/** A Commander argument marked as taking a secret. */
export function sensitiveArgument(name: string, description: string): Argument {
  const argument = new Argument(name, description);
  SENSITIVE_ARGUMENTS.add(argument);
  return argument;
}

/** Whether the command source declared this argument with {@link sensitiveArgument}. */
export function isSensitiveArgument(argument: Argument): boolean {
  return SENSITIVE_ARGUMENTS.has(argument);
}
