/**
 * The run animation families the website draws, imported one file each by deep path. Never the package index
 * or `defaultFamilies`: those glob all twelve families, and RunAnimation.tsx also pulls the contract's zod
 * schemas, about 170 KB minified that no replay here needs.
 *
 * IN THE BROWSER THE FAMILIES OF THE FIRST CHATS SHIP WITH THE PLAYER: cow-clone (the first chat of the home hero and the
 * chat of the environment-cloning page), and backup-vault and transfer, the home hero's second and third chat. The
 * player fetched those two by itself, the first of them at its start, so every visitor paid for them without a click;
 * check:ci-client-bundle-budget counts what waits for one. Every other family is its own chunk, fetched when a chat
 * that plays it is shown or is next (`preloadFamilies`). FamilyFrame.tsx draws a lazy one inside a Suspense boundary,
 * which during hydration keeps the server's markup until the chunk arrives.
 *
 * ON THE SERVER EVERY FAMILY IS STATIC (replay-families-server.ts, imported by each .astro file that renders a
 * family), so the server HTML is complete and never streams a fallback.
 */

import BackupVault from '@rediacc/account-ui/run-animations/families/backup-vault';
import CowClone from '@rediacc/account-ui/run-animations/families/cow-clone';
import Transfer from '@rediacc/account-ui/run-animations/families/transfer';
import type { FamilyComponent } from '@rediacc/account-ui/run-animations/RunAnimation';
import { type ComponentType, lazy } from 'react';
import type { ReplayFamily } from './family-replay-data';

type Module = { default: FamilyComponent };

const HELD = { 'cow-clone': CowClone, 'backup-vault': BackupVault, transfer: Transfer } as const;
type LazyFamily = Exclude<ReplayFamily, keyof typeof HELD>;

const LOADERS: Readonly<Record<LazyFamily, () => Promise<Module>>> = {
  'health-check': () => import('@rediacc/account-ui/run-animations/families/health-check'),
  inspect: () => import('@rediacc/account-ui/run-animations/families/inspect'),
  destructive: () => import('@rediacc/account-ui/run-animations/families/destructive'),
};

/** Families held synchronously: those of the first chats everywhere, every family once the server registers them. */
const held: Partial<Record<ReplayFamily, FamilyComponent>> = { ...HELD };
const pending = new Map<ReplayFamily, Promise<Module>>();

function load(family: LazyFamily): Promise<Module> {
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
  const wrapped = lazy(() => load(family as LazyFamily));
  lazies.set(family, wrapped);
  return wrapped;
}

/** Starts fetching the families a chat about to be shown plays. */
export function preloadFamilies(families: Iterable<ReplayFamily | null | undefined>): void {
  for (const family of families) {
    if (family && !held[family]) load(family as LazyFamily).catch(() => {});
  }
}

/** Server only (replay-families-server.ts): holds every family, so server rendering never suspends. */
export function holdFamilies(all: Readonly<Record<ReplayFamily, FamilyComponent>>): void {
  Object.assign(held, all);
}
