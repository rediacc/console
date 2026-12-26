import { NC, RED } from './console.js';
import { refuseFindings } from './findings-report.js';
import { commitBaselineOnDisk } from './shrink-only-baseline.js';

/** The gate script's own path, as it appears in a `--write-baseline` instruction. */
const scriptOf = (gate: string): string => `scripts/gates/${gate}.ts`;

/**
 * Writes the shrink-only baseline of a settings-ui account gate (`PLAN-settings-ui-gates.md`): the note every one of them carries, then `commitBaselineOnDisk`'s refusal-before-write.
 *
 * `idShape` is the sentence fragment after "Ids are", and `step` the plan step the gate belongs to (SU8a, SU8c).
 */
export function commitSettingsUiBaseline(opts: {
  gate: string;
  step: string;
  idShape: string;
  noun: string;
  baselineFile: string;
  baselineRel: string;
  current: readonly string[];
}): boolean {
  return commitBaselineOnDisk({
    path: opts.baselineFile,
    label: opts.baselineRel,
    noun: opts.noun,
    key: 'findings',
    note: [
      `Shrink-only baseline of ${scriptOf(opts.gate)} (PLAN-settings-ui-gates.md ${opts.step}).`,
      `Ids are ${opts.idShape}. The settings-ui migration batches drain it; it never grows.`,
      `Drain with: npx tsx ${scriptOf(opts.gate)} --write-baseline`,
    ],
    current: [...opts.current].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0)),
  });
}

/**
 * Refuses a run that has new findings, stale baseline entries, or both: the header's counts, the fresh lines then one STALE line per entry, the scan summary and the advice. Does nothing when both lists are empty.
 */
export function refuseNewAndStale(opts: {
  gate: string;
  noun: string;
  where: string;
  fresh: readonly string[];
  stale: readonly string[];
  summary: string;
  advice: string;
}): void {
  const items = [
    ...opts.fresh,
    ...opts.stale.map(
      (id) =>
        `STALE baseline entry ${id}: the finding is gone; drain it with \`npx tsx ${scriptOf(opts.gate)} --write-baseline\``
    ),
  ];
  if (items.length === 0) return;
  refuseFindings({
    header: `\n${RED}✗${NC} ${opts.fresh.length} new ${opts.noun}(s), ${opts.stale.length} stale baseline entr(ies) in ${opts.where}:\n`,
    items,
    limit: 80,
    remedy: [`\n${opts.summary}`, opts.advice],
  });
}
