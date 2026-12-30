/**
 * Options that a text already names and that rdc gets with a later change: one file, one option, one last day.
 * An entry stops counting after its day, and one that excuses nothing is a finding itself, so none outlives its reason.
 */

export interface PendingOption {
  file: string;
  detail: string;
  until: string;
  reason: string;
}

export interface CliFinding {
  file: string;
  line: number;
  command: string;
  reason: string;
  detail: string;
}

export const PENDING_OPTIONS: PendingOption[] = [
  {
    file: 'private/renet/pkg/i18n/locales/en.go',
    detail: '"--push-bases" is not an option of "rdc machine prune"',
    until: '2027-01-23',
    reason:
      'BLOCKER: the engine of 5.0.0 names the option, and its half in rdc is written and lands with the next changes of rdc. 5.0.0 goes out with both. rdc refuses the unknown option before it does anything (run 2026-12-30).',
  },
];

/** The findings that stay, after the pending options are taken out and the entries themselves are judged. `today` is YYYY-MM-DD in UTC. */
export function settlePending<T extends CliFinding>(
  found: T[],
  pending: PendingOption[],
  today: string
): (T | CliFinding)[] {
  const covers = (p: PendingOption, f: CliFinding): boolean =>
    p.file === f.file && p.detail === f.detail;
  const live = pending.filter((p) => today <= p.until);
  const stale = pending.filter((p) => !found.some((f) => covers(p, f)));
  return [
    ...found.filter((f) => !live.some((p) => covers(p, f))),
    ...stale.map((p) => ({
      file: 'scripts/lib/pending-cli-options.ts',
      line: 1,
      command: p.detail,
      reason: 'stale-pending-option',
      detail: `The entry for ${p.file} excuses nothing any more. Delete it.`,
    })),
  ];
}
