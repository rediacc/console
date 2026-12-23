/**
 * What an advisory check did not look at (operator ruling of 2026-12-23). `rdc advisory check` probes the
 * running containers of each repository; one with none running leaves no row and no failure, so the chat
 * answered "you are affected in mail" and never said that a stopped gitlab was not checked. The gap is read
 * from the config and the check's own output, so no machine is asked again.
 */

import type { AiApprovalCommand } from '@rediacc/shared/cli-contract/wire';
import type { RdcConfig } from '@rediacc/shared/config-schema';
import { shownRepositories } from './config-answer.js';

interface CheckOutput {
  data?: { rows?: { repo?: string }[]; failures?: { repo?: string }[] };
}

function parsed(printed: string): CheckOutput | null {
  try {
    return JSON.parse(printed) as CheckOutput;
  } catch {
    return null;
  }
}

const bare = (ref: string): string => ref.split('@')[0] ?? ref;

/**
 * The executor's note beside the output of a finished `advisory check`, or undefined when nothing is missing.
 * It stands outside the fence, since the model rightly follows nothing inside it, so it holds only names of
 * the config.
 */
export function uncheckedNote(
  printed: string,
  { pathKey, positionals }: Pick<AiApprovalCommand, 'pathKey' | 'positionals'>,
  config: RdcConfig | undefined
): string | undefined {
  if (pathKey !== 'advisory check' || !config) return undefined;
  const { rows, failures = [] } = parsed(printed)?.data ?? {};
  if (!Array.isArray(rows)) return undefined;
  const known = shownRepositories(config).map(({ name }) => name);
  const asked = [positionals['repo-ref'] ?? []].flat().map((ref) => bare(String(ref)));
  const targets = asked.length > 0 ? asked.filter((name) => known.includes(name)) : known;
  const reported = new Set([...rows, ...failures].map(({ repo }) => bare(repo ?? '')));
  const missing = targets.filter((name) => !reported.has(name));
  if (missing.length === 0) return undefined;
  return `Not checked, since not running: ${missing.join(', ')}. Tell the user by name which were not checked; they may be affected too.`;
}
