/**
 * The run animation families the website draws, imported one file each by deep path. Never the package index
 * or `defaultFamilies`: those glob all twelve families, and RunAnimation.tsx also pulls the contract's zod
 * schemas, about 170 KB minified that no replay here needs.
 *
 * IN THE BROWSER ONLY THE FORK'S FAMILY SHIPS WITH THE PLAYER (cow-clone: the first chat of the home hero and the
 * chat of the environment-cloning page). Every other family is its own chunk, fetched when a chat that plays it is shown
 * or is next (`preloadFamilies`), so a visitor who watches the first chat never downloads the others: 25 KB less
 * in the hero's first JavaScript (check:ci-client-bundle-budget, 2026-12-13). FamilyFrame.tsx draws a lazy one
 * inside a Suspense boundary, which during hydration keeps the server's markup until the chunk arrives.
 *
 * ON THE SERVER EVERY FAMILY IS STATIC (replay-families-server.ts, imported by each .astro file that renders a
 * family), so the server HTML is complete and never streams a fallback.
 */

import CowClone from '@rediacc/account-ui/run-animations/families/cow-clone';
import type { FamilyComponent } from '@rediacc/account-ui/run-animations/RunAnimation';
import { type ComponentType, lazy } from 'react';
import type { ReplayFamily } from './family-replay-data';

type Module = { default: FamilyComponent };

const LOADERS: Readonly<Record<Exclude<ReplayFamily, 'cow-clone'>, () => Promise<Module>>> = {
  'backup-vault': () => import('@rediacc/account-ui/run-animations/families/backup-vault'),
  transfer: () => import('@rediacc/account-ui/run-animations/families/transfer'),
  'health-check': () => import('@rediacc/account-ui/run-animations/families/health-check'),
  inspect: () => import('@rediacc/account-ui/run-animations/families/inspect'),
  destructive: () => import('@rediacc/account-ui/run-animations/families/destructive'),
};

/** Families held synchronously: cow-clone everywhere, every family once the server registers them. */
const held: Partial<Record<ReplayFamily, FamilyComponent>> = { 'cow-clone': CowClone };
const pending = new Map<ReplayFamily, Promise<Module>>();

function load(family: Exclude<ReplayFamily, 'cow-clone'>): Promise<Module> {
  let request = pending.get(family);
  if (!request) {
    request = LOADERS[family]().then((mod) => {
      held[family] = mod.default;
      return mod;
    });
    // A failed fetch is forgotten, so the next chat that needs the family asks again.
    request.catch(() => pending.delete(family));
    pending.set(family, request);
  }
  return request;
}

const lazies = new Map<ReplayFamily, ComponentType<Parameters<FamilyComponent>[0]>>();

/** The family's component: the held one, or a lazy one that loads it (draw it inside a Suspense boundary). */
export function familyComponent(
  family: ReplayFamily
): ComponentType<Parameters<FamilyComponent>[0]> {
  // One type per family for the page's life: a lazy wrapper, once made, stays (it renders at once after its
  // load), so a frame never swaps the component under a running animation and remounts it.
  const made = lazies.get(family);
  if (made) return made;
  const now = held[family];
  if (now) return now;
  const wrapped = lazy(() => load(family as Exclude<ReplayFamily, 'cow-clone'>));
  lazies.set(family, wrapped);
  return wrapped;
}

/** Starts fetching the families a chat about to be shown plays. */
export function preloadFamilies(families: Iterable<ReplayFamily | null | undefined>): void {
  for (const family of families) {
    if (family && !held[family]) load(family as Exclude<ReplayFamily, 'cow-clone'>).catch(() => {});
  }
}

/** Server only (replay-families-server.ts): holds every family, so server rendering never suspends. */
export function holdFamilies(all: Readonly<Record<ReplayFamily, FamilyComponent>>): void {
  Object.assign(held, all);
}
