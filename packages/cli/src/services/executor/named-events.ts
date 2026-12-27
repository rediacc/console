/**
 * The machine knows a repository by its GUID alone, so its warnings name `rdc repo up <guid>`. Here they get the name that this
 * config has for it. A GUID without an entry stays as it is.
 */

import { createGuidResolver, loadGuidMap } from '../../utils/guid-resolver.js';
import { defaultEventRenderer } from './default-events.js';
import type { ExecuteOptions, RenetEvent } from './types.js';

const GUIDS = /[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}/g;

/** The default way, with the names of this config. */
export async function namedEventRenderer(): Promise<(event: RenetEvent) => void> {
  const nameOf = createGuidResolver(await loadGuidMap());
  return defaultEventRenderer((text) => text.replaceAll(GUIDS, nameOf));
}

/** The option of a call that shows its events so. `--debug` shows them as they came. */
export const namedWarnings = async ({
  debug,
}: {
  debug?: boolean;
}): Promise<Pick<ExecuteOptions, 'onEvent'>> =>
  debug ? {} : { onEvent: await namedEventRenderer() };
