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
 * A list left undefined (an agent grant scoped to no machines or no repositories) takes the whole
 * family; an empty list takes none of it.
 */

import { leafPointer } from '../config-crypto/leaf-keys.js';
import { leafPointersOf } from './resolve.js';
import { BASE_MACHINE } from './slice-map.js';

/** The approved names; an undefined list is the whole family. */
export interface ScopeNames {
  machines?: readonly string[];
  repos?: readonly string[];
}

function byCodeUnit(a: string, b: string): number {
  if (a === b) return 0;
  return a < b ? -1 : 1;
}

function familyLeaves(
  all: readonly string[],
  section: string,
  names: readonly string[] | undefined
): string[] {
  if (names === undefined) return all.filter((p) => p.startsWith(`/${section}/`));
  const wanted = new Set(names.map((name) => leafPointer(section, name)));
  return all.filter((p) => wanted.has(p));
}

/** The leaf pointers of an approved scope that the document holds, sorted. */
export function scopedPointers(sections: Record<string, unknown>, scope: ScopeNames): string[] {
  const all = leafPointersOf(sections);
  const base = all.filter((p) =>
    BASE_MACHINE.some((section) => p === section || p.startsWith(`${section}/`))
  );
  const picked = new Set([
    ...base,
    ...familyLeaves(all, 'machines', scope.machines),
    ...familyLeaves(all, 'repositories', scope.repos),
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
