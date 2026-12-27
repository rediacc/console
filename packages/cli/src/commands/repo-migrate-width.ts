/**
 * How far a repository reaches, as `repository_policy_get` says it, and whether one state of it lets it do more than another.
 * A move asks this before it starts anything: a setting that did not come along must not leave a repository wider than it was.
 */

/** What is in force for a repository on one machine. */
export interface Reach {
  /** `none`, `registry`, `open`, or the hosts with commas between them. */
  egress: string;
  /** The sessions of the repository are not bound by the network policy. */
  shellsExempt: boolean;
  /** Its mailers, schedules and workers run. */
  workers: boolean;
}

/** The parts of the answer of `repository_policy_get` that say it. */
export interface PolicySays {
  egress?: unknown;
  allowed?: unknown;
}

/** Nothing reaches less than this. It stands for a state that nobody could read. */
export const NARROWEST: Reach = { egress: 'none', shellsExempt: false, workers: false };

const objectOf = (value: unknown): Record<string, unknown> =>
  typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {};

/** What an answer says is in force, or undefined when it does not say it. */
export function reachOf(answer: PolicySays): Reach | undefined {
  const { effective, shells, parked } = objectOf(answer.egress);
  const allowed = objectOf(answer.allowed);
  if (typeof effective !== 'string' || effective === '' || allowed.error) return undefined;
  return {
    egress: effective,
    shellsExempt: shells === 'exempt',
    // One that is not certainly a fork runs them without a setting.
    workers: parked === false || objectOf(allowed.workers).run === true,
  };
}

const RANKS = new Map([
  ['none', 0],
  ['registry', 1],
  ['open', 3],
]);
const HOSTS = 2;
const rankOf = (egress: string): number => RANKS.get(egress) ?? HOSTS;

function networkIsWider(now: string, was: string): boolean {
  if (rankOf(now) !== HOSTS || rankOf(was) !== HOSTS) return rankOf(now) > rankOf(was);
  const known = new Set(was.split(','));
  return now.split(',').some((host) => !known.has(host));
}

/** A setting of `repo policy set` that brings back what a repository was held to. */
export type Missing = 'network' | 'shells' | 'workers';

/** What lets a repository do more now than it could before. An open network binds no session, so its shells setting says nothing. */
export function widerThan(now: Reach, was: Reach): Missing[] {
  const missing: Missing[] = [];
  if (networkIsWider(now.egress, was.egress)) missing.push('network');
  if (was.egress !== 'open' && now.shellsExempt && !was.shellsExempt) missing.push('shells');
  if (now.workers && !was.workers) missing.push('workers');
  return missing;
}

/** The options that set each missing one to what it was. */
export function optionsFor(missing: readonly Missing[], was: Reach): string {
  const options: Record<Missing, string> = {
    network: `--egress ${was.egress}`,
    shells: '--egress-shells bound',
    workers: '--workers held',
  };
  return missing.map((one) => options[one]).join(' ');
}
