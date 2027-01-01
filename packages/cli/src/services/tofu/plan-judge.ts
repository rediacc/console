/**
 * What an OpenTofu plan would do to servers that exist. A replaced server loses its data, and with some providers a
 * plain update of the image, the keys or the first-boot data installs the server anew.
 */

import type { ProviderMapping } from '../../types/index.js';
import { stateMismatch } from '../../utils/cli-exit-error.js';
import updateRules from './provider-update-rules.json' with { type: 'json' };

/** One entry of `resource_changes` in `tofu show -json`. */
export interface ResourceChange {
  address: string;
  type: string;
  change: {
    actions: string[];
    before?: Record<string, unknown> | null;
    after?: Record<string, unknown> | null;
    /** Attributes whose new value is known only after the apply. */
    after_unknown?: Record<string, unknown>;
  };
  /** The attributes the config sets; undefined when the plan does not carry the config of the resource. */
  configured?: string[];
}

/** What `tofu show -json` prints of a plan. */
export interface PlanDocument {
  resource_changes?: Omit<ResourceChange, 'configured'>[];
  configuration?: {
    root_module?: { resources?: { address: string; expressions?: Record<string, unknown> }[] };
  };
}

/** The changes of a plan, each with the attributes its config sets. */
export function changesOf(plan: PlanDocument): ResourceChange[] {
  const configs = new Map(
    (plan.configuration?.root_module?.resources ?? []).map((r) => [r.address, r.expressions])
  );
  return (plan.resource_changes ?? []).map((change) => {
    const expressions = configs.get(change.address);
    return expressions ? { ...change, configured: Object.keys(expressions) } : change;
  });
}

export interface PlanVerdict {
  /** What would be deleted, replaced or installed anew. */
  lost: string[];
  /** Updates of a server where rdc knows neither the provider nor what the changed attribute does. */
  unknown: string[];
  /** Other updates of a server: it may be restarted. */
  asked: string[];
}

/** Provider source -> the server attributes whose update installs the server anew, or may. */
const REINSTALL: Record<string, string[] | undefined> = updateRules;

const rootOf = (path: string): string => path.split('.')[0];

/** The top-level attributes an update changes. */
function changedAttributes({ before, after, after_unknown: unknown }: ResourceChange['change']): {
  known: string[];
  unknown: string[];
} {
  const names = new Set([...Object.keys(before ?? {}), ...Object.keys(after ?? {})]);
  const later = Object.entries(unknown ?? {})
    .filter(([, value]) => value === true)
    .map(([name]) => name);
  const known = [...names].filter(
    (name) =>
      !later.includes(name) && JSON.stringify(before?.[name]) !== JSON.stringify(after?.[name])
  );
  return { known, unknown: later };
}

/**
 * The attributes whose new value is not known yet because their input changes. A provider may also leave everything it
 * computes unknown in every update; the config does not set those, and nothing of theirs changes by the person's doing.
 */
function changedLater(
  unknown: string[],
  configured: string[] | undefined,
  mapping: ProviderMapping
): string[] {
  if (configured) return unknown.filter((name) => configured.includes(name));
  if (REINSTALL[mapping.source]) {
    const written = [mapping.imageAttr, mapping.sshKey.attr].map(rootOf);
    return unknown.filter((name) => written.includes(name));
  }
  // Nobody can tell the two apart, so all but the addresses count, and the refusal names them.
  const addresses = [mapping.ipv4Output, mapping.ipv6Output ?? ''].map(rootOf);
  return unknown.filter((name) => !addresses.includes(name));
}

/** What an update of a server is: `lost`, `asked`, or nothing worth a word, with the attributes that make it so. */
function judgeUpdate(
  { change, configured }: ResourceChange,
  mapping: ProviderMapping
): { list: keyof PlanVerdict; attributes: string[] } | undefined {
  const { known, unknown } = changedAttributes(change);
  const changed = [...known, ...changedLater(unknown, configured, mapping)];
  const rules = REINSTALL[mapping.source];
  const reinstalling = rules ?? [mapping.imageAttr, mapping.sshKey.attr].map(rootOf);
  const anew = changed.filter((name) => reinstalling.includes(name));
  if (anew.length > 0) return { list: 'lost', attributes: anew };
  const harmless = [mapping.labelAttr, mapping.firewall?.linkAttr ?? ''].map(rootOf);
  const attributes = changed.filter((name) => !harmless.includes(name));
  if (attributes.length === 0) return undefined;
  // Without a row for the provider, only the attributes its config names have a meaning.
  const named = [mapping.sizeAttr, mapping.regionAttr].map(rootOf);
  const strange = rules ? [] : attributes.filter((name) => !named.includes(name));
  return strange.length > 0
    ? { list: 'unknown', attributes: strange }
    : { list: 'asked', attributes };
}

/** Judge a plan. A change that only adds, or that touches no server, is in none of the lists. */
export function judgePlan(changes: ResourceChange[], mapping: ProviderMapping): PlanVerdict {
  const verdict: PlanVerdict = { lost: [], unknown: [], asked: [] };
  verdict.lost = changes
    .filter(({ change }) => change.actions.includes('delete'))
    .map(({ address }) => address);
  const updates = changes.filter(({ change }) => change.actions.includes('update'));
  for (const update of updates.filter(({ type }) => type === mapping.resource)) {
    const judged = judgeUpdate(update, mapping);
    if (judged) verdict[judged.list].push(`${update.address} (${judged.attributes.join(', ')})`);
  }
  return verdict;
}

/** The words of the command that applies the plan. */
export interface PlanGuard {
  mapping: ProviderMapping;
  /** The refusal of a plan that would lose a server. */
  lost: (resources: string) => string;
  /** The refusal of an update nobody can judge. */
  unknown: (resources: string) => string;
  /** Ask the person about an update that may restart a server. */
  ask: (resources: string) => Promise<boolean>;
  /** The message when the answer is no. */
  declined: string;
}

/** Returns only when the plan may be applied. */
export async function assertPlanKeepsServers(
  changes: ResourceChange[],
  guard: PlanGuard
): Promise<void> {
  const { lost, unknown, asked } = judgePlan(changes, guard.mapping);
  if (lost.length > 0) throw stateMismatch(guard.lost(lost.join(', ')));
  if (unknown.length > 0) throw stateMismatch(guard.unknown(unknown.join(', ')));
  if (asked.length > 0 && !(await guard.ask(asked.join(', ')))) throw stateMismatch(guard.declined);
}
