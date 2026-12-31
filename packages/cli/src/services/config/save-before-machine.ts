/**
 * The config of a run is saved before a machine gets something that only the config can keep, such as the public half of a new key.
 *
 * On a computer, and in a session that writes to its store, a write has been saved when it comes back. A run on a slice of the config
 * changes its own document, and whoever sent the run saves the change when asked to (services/serve/intent-flush.ts): the dispatch hands
 * that question over with {@link bindConfigSave}.
 */

import { currentRequestConfig, type RequestConfigScope } from '../core/request-context.js';

const saves = new WeakMap<RequestConfigScope, () => Promise<void>>();

/** `save` hands the pending change of this run over and comes back once it is saved, or throws. */
export function bindConfigSave(
  scope: RequestConfigScope | undefined,
  save: (() => Promise<void>) | undefined
): void {
  if (scope && save) saves.set(scope, save);
}

/** Whether this run can know that a write of the config was saved. */
export function canConfirmConfigSave(): boolean {
  const scope = currentRequestConfig();
  return scope?.writeback?.pointers === undefined || saves.has(scope);
}

/** Comes back once every write of this run so far is saved. Throws when one was not. */
export async function confirmConfigSaved(): Promise<void> {
  const scope = currentRequestConfig();
  await (scope && saves.get(scope))?.();
}
