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
  data?: { rows?: { repo?: string }[]; failures?: { repo?: string }[]; notChecked?: string };
}

function parsed(printed: string): CheckOutput | null {
  try {
    return JSON.parse(printed) as CheckOutput;
  } catch {
    return null;
  }
}

const bare = (ref: string): string => ref.split('@')[0] ?? ref;

/** The output of a finished `advisory check` with the repositories it did not check; any other output as it is. */
export function withUnchecked(
  printed: string,
  { pathKey, positionals }: Pick<AiApprovalCommand, 'pathKey' | 'positionals'>,
  config: RdcConfig | undefined
): string {
  if (pathKey !== 'advisory check' || !config) return printed;
  const output = parsed(printed);
  const { rows, failures = [] } = output?.data ?? {};
  if (!output?.data || !Array.isArray(rows)) return printed;
  const asked = [positionals['repo-ref'] ?? []].flat().map((ref) => bare(String(ref)));
  const targets = asked.length > 0 ? asked : shownRepositories(config).map(({ name }) => name);
  const reported = new Set([...rows, ...failures].map(({ repo }) => bare(repo ?? '')));
  const missing = targets.filter((name) => !reported.has(name));
  if (missing.length === 0) return printed;
  const notChecked = `${missing.join(', ')}: not running, so not checked. Say so to the user; a stopped repository may be affected too.`;
  return JSON.stringify({ ...output, data: { ...output.data, notChecked } });
}
