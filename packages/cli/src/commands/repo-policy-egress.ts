import { t } from '../i18n/index.js';

/** Whether a value says anything but the closed word, read the way renet reads both (pkg/egress `Parse`, `ParseShells`). */
const asksForMore = (value: string | undefined, closed: string): boolean =>
  value !== undefined && value.trim().toLowerCase() !== closed;

/**
 * The options of `set` that let a copy reach more of the network than it was made with. A copy starts with the policy of its
 * parent where that is stricter, so `none` alone is never more. `--workers run` and `--lineage` are not here: only a person at a
 * terminal can say them. The caps and the size settings share out the machine and open nothing.
 */
export function wideningOptions(options: { egress?: string; egressShells?: string }): string[] {
  const { egress, egressShells } = options;
  return [
    ...(asksForMore(egress, 'none') ? ['--egress'] : []),
    ...(asksForMore(egressShells, 'bound') ? ['--egress-shells'] : []),
  ];
}

/**
 * The egress lines of a policy payload: `set --egress`/`--egress-shells` reports the stored policy as a string and its
 * shells setting as `egress_shells`, `get` an object with the effective one and `shells`. The shells line follows the
 * policy line.
 */
export function egressLine(parsed: Record<string, unknown>): string | undefined {
  const egress = parsed.egress;
  if (typeof egress === 'string') {
    const policy =
      typeof parsed.egress_pending === 'string'
        ? t('commands.repo.policy.egress.pending', { policy: egress })
        : t('commands.repo.policy.egress.enforced', { policy: egress });
    // An open policy binds nothing, so its shells setting says nothing (the same rule as `get`).
    return egress === 'open' ? policy : withShellsLine(policy, parsed.egress_shells);
  }
  if (egress && typeof egress === 'object') return egressStatusLine(egress as EgressStatus);
  return undefined;
}

/** The egress status `repo policy get` reports (renet repoEgressStatus). */
interface EgressStatus {
  effective?: unknown;
  stored?: { added?: unknown };
  shells?: unknown;
  error?: unknown;
  enforced?: unknown;
}

/** Append the shells line (`bound` or `exempt`) to a policy line; any other value adds nothing. */
function withShellsLine(policyLine: string, shells: unknown): string {
  if (shells === 'exempt') return `${policyLine}\n${t('commands.repo.policy.egress.shellsExempt')}`;
  if (shells === 'bound') return `${policyLine}\n${t('commands.repo.policy.egress.shellsBound')}`;
  return policyLine;
}

function egressStatusLine(status: EgressStatus): string | undefined {
  if (typeof status.error === 'string') {
    return t('commands.repo.policy.egress.unreadable', { error: status.error });
  }
  if (typeof status.effective !== 'string') return undefined;
  const policy =
    status.enforced === true
      ? t('commands.repo.policy.egress.enforced', { policy: status.effective })
      : t('commands.repo.policy.egress.effective', { policy: status.effective });
  // An open policy binds nothing, so its shells setting says nothing.
  return status.effective === 'open' ? policy : withShellsLine(policy, status.shells);
}

/**
 * What a fork's record means besides the policy itself: that nobody chose the policy, that renet holds back its mailers,
 * schedulers and workers, and which of them still run because the mark is newer than their start.
 */
export function forkLines(parsed: Record<string, unknown>): string[] {
  const status = (typeof parsed.egress === 'object' ? parsed.egress : {}) as {
    default?: unknown;
    parked?: unknown;
  } | null;
  const running = parsed.held_back_still_running;
  const workers = parsed.workers as { run?: unknown } | undefined;
  return [
    ...addedLines((status as EgressStatus | null)?.stored?.added),
    ...(workers?.run === true ? [t('commands.repo.policy.workersRun')] : []),
    ...(workers?.run === false ? [t('commands.repo.policy.workersHeld')] : []),
    ...(status?.default === true ? [t('commands.repo.policy.egress.isDefault')] : []),
    ...(status?.parked === true ? [t('commands.repo.policy.heldBack')] : []),
    ...(Array.isArray(running) && running.length > 0
      ? [t('commands.repo.policy.heldBackRunning', { services: running.join(', ') })]
      : []),
  ];
}

/** Who let a fork reach an address, as the policy notes it (renet egress.Added). */
interface AddedNote {
  by?: string;
  as?: string;
  through?: string;
  at?: string;
}

/** One line per address that somebody allowed a fork: who said it, and when. */
export function addedLines(added: unknown): string[] {
  if (!added || typeof added !== 'object') return [];
  return Object.entries(added as Record<string, AddedNote>).map(([address, note]) => {
    const vars = { address, as: note.as ?? '-', date: note.at?.slice(0, 10) ?? '-' };
    return note.by === 'person'
      ? t('commands.repo.policy.egress.addedByPerson', vars)
      : t('commands.repo.policy.egress.addedByClient', { ...vars, through: note.through ?? '-' });
  });
}

const textOf = (value: unknown): string[] => (typeof value === 'string' && value ? [value] : []);

/**
 * What a person or an agent would wait for in vain: addresses that stay closed, jobs that stay suspended, and a word that
 * the machine did not take. renet writes whole sentences for some of them, and those are said as they are.
 */
export function forkWarnings(parsed: Record<string, unknown>): string[] {
  const result = (parsed.egress_result ?? {}) as {
    not_taken?: Record<string, string>;
    unresolved?: string[];
  };
  return [
    ...textOf(parsed.contradicts),
    ...Object.entries(result.not_taken ?? {}).map(([address, reason]) =>
      t('commands.repo.policy.egress.notTaken', { address, reason })
    ),
    ...(result.unresolved ?? []).map((address) =>
      t('commands.repo.policy.egress.unresolved', { address })
    ),
    ...textOf(parsed.left_suspended),
    ...textOf(parsed.carried_held),
    ...textOf(parsed.carried_closed),
  ];
}
