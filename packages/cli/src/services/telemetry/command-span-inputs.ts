/**
 * What a command's telemetry span may carry of its inputs. The span's own anonymizer
 * (`anonymizeObject`, `anonymizeArgs` in @rediacc/shared/telemetry) judges a key by its name and an
 * argument by its text, so a sensitive option whose name sounds harmless (`config field set --new`)
 * or a sensitive positional (`plan redeem <code>`) would reach the exporter in clear. These helpers
 * mask by the contract's `sensitive` marks before the span sees anything, the rule `maskParams` and
 * the form path already follow.
 */

import { getCommand } from '@rediacc/shared/cli-contract';
import { MASKED } from '@rediacc/shared/cli-contract/mask';

/** Commander's key for an option: the camelCase of its long name (`cf-dns-token` -> `cfDnsToken`). */
const camelOf = (long: string): string =>
  long.replace(/-([a-z0-9])/g, (_match, c: string) => c.toUpperCase());

/** A command's parsed options with every option the contract marks sensitive masked, under either spelling. */
export function telemetryOptions(
  commandName: string,
  opts: Record<string, unknown>
): Record<string, unknown> {
  const entry = getCommand(commandName);
  if (!entry) return opts;
  const sensitive = new Set(
    entry.options
      .filter((option) => option.sensitive === true)
      .flatMap((option) => [option.long, camelOf(option.long)])
  );
  return Object.fromEntries(
    Object.entries(opts).map(([key, value]) => [key, sensitive.has(key) ? MASKED : value])
  );
}

/** A command's positional arguments with every positional the contract marks sensitive masked. */
export function telemetryArgs(commandName: string, args: readonly string[]): string[] {
  const positionals = getCommand(commandName)?.positionals ?? [];
  return args.map((arg, index) => (positionals[index]?.sensitive === true ? MASKED : arg));
}
