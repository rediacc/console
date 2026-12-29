import { readsGrandOnlyRun } from '@rediacc/shared/auth';

interface GuardedEntry {
  grandGuard?: boolean;
  readsGrandOnly?: boolean;
}

/**
 * Whether the rule for originals applies to this run: to a command that changes the app it names, and to one that only reads it
 * (`backup snapshot`) when an option of the run changes that app (`--cold`, `--accept-identity-change`). Without the options of
 * the run the command alone is judged.
 */
export function isGrandGuarded(
  entry: GuardedEntry | undefined,
  params: Record<string, unknown> | undefined
): boolean {
  if (entry?.grandGuard) return true;
  if (!entry?.readsGrandOnly || !params) return false;
  return !readsGrandOnlyRun(entry, params);
}
