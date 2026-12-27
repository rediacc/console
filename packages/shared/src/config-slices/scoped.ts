/**
 * The leaves of an approved scope (PLAN-config-unlock-security Design E6-E7): what an unattended
 * slice or an agent grant opens, cut by the machines and repositories a user approved rather than
 * by one command.
 *
 * The cut is the base every machine command reads (slice-map.ts `BASE_MACHINE`: who it acts as,
 * its defaults and how it reaches a host), plus `/machines/<name>` for each approved machine and
 * `/repositories/<name>` for each approved repository that the document holds. Unlike a run's
 * slice it follows no references: unattended work reaches only what was approved for it (operator
 * ruling 2026-12-01), so a repository whose machine was not approved stays unreachable rather than
 * pulling that machine in.
 *
 * A name may be a pattern (`prod-*`), matched as the executor matches it. A list left undefined takes the
 * whole family, an empty list none of it. With machines named and no list of repositories, only the
 * repositories whose home is one of those machines are taken (`repoHomeOf`): their leaves hold deploy
 * secrets, and a call on any other is refused.
 */

import { leafPointer } from '../config-crypto/leaf-keys.js';
import { matchesGlob } from '../policy/evaluate.js';
import { leafPointersOf } from './resolve.js';
import { BASE_MACHINE } from './slice-map.js';

/** The approved names or patterns; an undefined list is the whole family. */
export interface ScopeNames {
  machines?: readonly string[];
  repos?: readonly string[];
}

function byCodeUnit(a: string, b: string): number {
  if (a === b) return 0;
  return a < b ? -1 : 1;
}

const covers = (names: readonly string[], name: string): boolean =>
  names.some((pattern) => matchesGlob(pattern, name));

/** The leaves of one family whose entry `admits` takes. */
function familyLeaves(
  sections: Record<string, unknown>,
  section: string,
  admits: (name: string, entry: unknown) => boolean
): string[] {
  return Object.entries(record(sections[section]))
    .filter(([name, entry]) => admits(name, entry))
    .map(([name]) => leafPointer(section, name));
}

/**
 * The machine a repository family lives on: the one its placement names, or the one its datastore is attached to
 * now; undefined when neither says. The executor judges a connection's calls by the same function, so what a slice
 * leaves out is exactly what a call would be refused for.
 */
export function repoHomeOf(placement: unknown, state: unknown): string | undefined {
  const { machine, datastore } = record(placement);
  if (typeof machine === 'string') return machine;
  if (typeof datastore !== 'string') return undefined;
  const { attachedTo } = record(record(record(state).datastores)[datastore]);
  return typeof attachedTo === 'string' ? attachedTo : undefined;
}

/** Whether a scope takes this repository: by its own list, else by its home, else every one. */
function admitsRepo(
  { machines, repos }: ScopeNames,
  name: string,
  family: unknown,
  state: unknown
): boolean {
  if (repos !== undefined && !covers(repos, name)) return false;
  // Both lists given: each stands for itself, and a call is judged against both.
  if (repos !== undefined || machines === undefined) return true;
  const home = repoHomeOf(record(family).placement, state);
  return home !== undefined && covers(machines, home);
}

/** The leaf pointers of an approved scope that the document holds, sorted. */
export function scopedPointers(sections: Record<string, unknown>, scope: ScopeNames): string[] {
  const all = leafPointersOf(sections);
  const base = all.filter((p) =>
    BASE_MACHINE.some((section) => p === section || p.startsWith(`${section}/`))
  );
  const picked = new Set([
    ...base,
    ...familyLeaves(
      sections,
      'machines',
      (name) => !scope.machines || covers(scope.machines, name)
    ),
    ...familyLeaves(sections, 'repositories', (name, family) =>
      admitsRepo(scope, name, family, sections.state)
    ),
  ]);
  return [...picked].sort(byCodeUnit);
}

/** The approved names the document does not hold: a scope naming them is stale. */
export function missingScopeNames(
  sections: Record<string, unknown>,
  scope: ScopeNames
): { machines: string[]; repos: string[] } {
  const all = new Set(leafPointersOf(sections));
  const missing = (section: string, names: readonly string[] | undefined) =>
    (names ?? []).filter((name) => !all.has(leafPointer(section, name)));
  return {
    machines: missing('machines', scope.machines),
    repos: missing('repositories', scope.repos),
  };
}

/** One machine of an approval picker and the repositories placed on it. */
export interface ScopeTreeMachine {
  name: string;
  repos: string[];
}

/** What an approval picker offers: machines with their repositories, and repositories no machine anchors. */
export interface ScopeTree {
  machines: ScopeTreeMachine[];
  unplaced: string[];
}

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

/**
 * The machine a repository family sits on: `placement.machine`, or the anchor machine of the local datastore
 * `placement.datastore` names. An RBD datastore, a missing placement or an anchor the document does not hold
 * answers null.
 */
function repoMachine(sections: Record<string, unknown>, family: unknown): string | null {
  const placement = record(record(family).placement);
  if (typeof placement.machine === 'string') return placement.machine;
  if (typeof placement.datastore !== 'string') return null;
  const backend = record(record(record(sections.datastores)[placement.datastore]).backend);
  return backend.kind === 'local' && typeof backend.machine === 'string' ? backend.machine : null;
}

/**
 * The picker tree of one document: every machine, sorted, with the repositories placed on it, and the repositories
 * whose placement names no machine of the document. Ticking a subset of it is the scope `scopedPointers` cuts.
 */
export function scopeTreeOf(sections: Record<string, unknown>): ScopeTree {
  const machines = new Map<string, string[]>(
    Object.keys(record(sections.machines)).map((name) => [name, []])
  );
  const unplaced: string[] = [];
  for (const [repo, family] of Object.entries(record(sections.repositories))) {
    const anchor = repoMachine(sections, family);
    const list = anchor === null ? undefined : machines.get(anchor);
    if (list) list.push(repo);
    else unplaced.push(repo);
  }
  return {
    machines: [...machines.entries()]
      .sort(([a], [b]) => byCodeUnit(a, b))
      .map(([name, repos]) => ({ name, repos: repos.sort(byCodeUnit) })),
    unplaced: unplaced.sort(byCodeUnit),
  };
}

/** Several documents' trees as one: a machine in two documents shows once, with the repositories of both. */
export function mergeScopeTrees(trees: readonly ScopeTree[]): ScopeTree {
  const machines = new Map<string, Set<string>>();
  const unplaced = new Set<string>();
  for (const tree of trees) {
    for (const machine of tree.machines) {
      const repos = machines.get(machine.name) ?? new Set<string>();
      for (const repo of machine.repos) repos.add(repo);
      machines.set(machine.name, repos);
    }
    for (const repo of tree.unplaced) unplaced.add(repo);
  }
  const placed = new Set([...machines.values()].flatMap((repos) => [...repos]));
  return {
    machines: [...machines.entries()]
      .sort(([a], [b]) => byCodeUnit(a, b))
      .map(([name, repos]) => ({ name, repos: [...repos].sort(byCodeUnit) })),
    unplaced: [...unplaced].filter((repo) => !placed.has(repo)).sort(byCodeUnit),
  };
}
