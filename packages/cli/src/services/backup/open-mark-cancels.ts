/**
 * Marks on cloud backups that still have to be taken back.
 *
 * A delete marks the cloud backups of the app, and the way back takes the mark off again. When the account server cannot be
 * reached at that moment, the app is back all the same, and its backups would be thinned later. So the open request is kept
 * in the config's `state`, which other computers with this config read too, and later commands send it until the server has
 * answered. After a try without an answer they leave the server alone for {@link WAIT_MS}, so that no command waits long. A
 * new delete of the app drops the request, since the mark is right again, and so does a server that refuses it for good.
 */

import { TOKEN_IP_MISMATCH } from '@rediacc/shared/subscription/types';
import { configFileStorage } from '../../adapters/config-file-storage.js';
import { t } from '../../i18n/index.js';
import type { RdcConfig } from '../../types/index.js';
import {
  type AccountFetchError,
  accountServerFetch,
  EDGE_BLOCK_MESSAGE,
} from '../account/account-client.js';
import { getSubscriptionTokenState } from '../account/subscription-auth.js';
import { configService } from '../config/config-resources.js';
import { reportStateWriteRefused } from '../config/state-write-failure.js';
import { outputService } from '../core/output.js';

/**
 * - `cancelled`: the mark is off.
 * - `none`: there was no mark, or the server has no backups of it.
 * - `open`: the server did not answer.
 * - `refused`: the server refuses it, and would do so again.
 */
export type CancelOutcome =
  { is: 'cancelled' | 'none' } | { is: 'open' | 'refused'; reason: string };

/** `tried`: the last try that got no answer; without it, `since` is the only one. */
type OpenCancel = { since: string; tried?: string };
type OpenCancels = Record<string, OpenCancel>;

/** How long the server is left alone after a try without an answer. */
const WAIT_MS = 10 * 60_000;

async function editOpen(edit: (open: OpenCancels) => OpenCancels): Promise<void> {
  try {
    await configFileStorage.updateState(configService.getEffectiveConfigName(), (config) => {
      const { openMarkCancels, ...state } = config.state ?? {};
      const next = edit(openMarkCancels ?? {});
      return {
        ...config,
        state: { ...state, ...(Object.keys(next).length > 0 && { openMarkCancels: next }) },
      };
    });
  } catch (error) {
    reportStateWriteRefused(error);
  }
}

const isOpen = (config: RdcConfig | null, lineage: string): boolean =>
  config?.state?.openMarkCancels?.[lineage] !== undefined;

/** Forget the open request for a lineage: it was answered, or the app is deleted again. */
export async function dropOpenCancel(lineage: string): Promise<void> {
  if (!isOpen(await configService.getCurrent(), lineage)) return;
  await editOpen((open) => {
    const { [lineage]: gone, ...rest } = open;
    void gone;
    return rest;
  });
}

/** A 403 of the account server itself. One of the network edge, or for this address only, can be another one tomorrow. */
function isRefusal(error: unknown): boolean {
  const { status, code, message } = (error ?? {}) as Partial<AccountFetchError>;
  return status === 403 && code !== TOKEN_IP_MISMATCH && message !== EDGE_BLOCK_MESSAGE;
}

/** Ask the server once. A 404 says that it has no backups of it. */
async function send(lineage: string): Promise<CancelOutcome> {
  const path = `/account/api/v1/backups/lineages/${encodeURIComponent(lineage)}/orphan/cancel`;
  try {
    const { cancelled } = await accountServerFetch<{ cancelled: boolean }>(path, {
      method: 'POST',
    });
    return { is: cancelled ? 'cancelled' : 'none' };
  } catch (error) {
    if ((error as { status?: unknown } | null)?.status === 404) return { is: 'none' };
    const reason = error instanceof Error ? error.message : String(error);
    return { is: isRefusal(error) ? 'refused' : 'open', reason };
  }
}

/** Take the mark off the backups of `lineage`, now or, when the server is away, with a later command. */
export async function cancelMark(lineage: string): Promise<CancelOutcome> {
  // Without an account there never was a mark.
  if (getSubscriptionTokenState().kind !== 'ready') return { is: 'none' };
  const outcome = await send(lineage);
  if (outcome.is === 'open') {
    await editOpen((open) => ({ ...open, [lineage]: { since: new Date().toISOString() } }));
  } else {
    await dropOpenCancel(lineage);
  }
  return outcome;
}

/** A time in the future, from a clock that was wrong, does not hold it back. */
function isTooSoon({ since, tried }: OpenCancel): boolean {
  const age = Date.now() - Date.parse(tried ?? since);
  return age >= 0 && age < WAIT_MS;
}

/** Send one open request again. False when the server did not answer. */
async function repeatOne(lineage: string): Promise<boolean> {
  const outcome = await send(lineage);
  if (outcome.is === 'open') {
    const tried = new Date().toISOString();
    // It is gone when another command has sent or dropped it meanwhile.
    await editOpen((all) =>
      Object.hasOwn(all, lineage) ? { ...all, [lineage]: { ...all[lineage], tried } } : all
    );
    return false;
  }
  await dropOpenCancel(lineage);
  if (outcome.is === 'refused') {
    const { reason } = outcome;
    const command = `rdc repo undelete ${lineage}`;
    outputService.warn(
      t('commands.repo.undelete.backupsRefused', { name: lineage, reason, command })
    );
  }
  return true;
}

/**
 * Send what is still open; called once after each command. It never fails a command, and says nothing but a refusal: whoever
 * brought the app back has read that the request is open. The first one without an answer ends the round, since the server is
 * away for the others too. The config is read from its file, so a command that needed none creates none.
 */
export async function repeatOpenCancels(): Promise<void> {
  try {
    const name = configService.getEffectiveConfigName();
    if (!(await configFileStorage.exists(name))) return;
    const open = Object.entries((await configFileStorage.load(name)).state?.openMarkCancels ?? {});
    if (open.length === 0 || open.some(([, one]) => isTooSoon(one))) return;
    if (getSubscriptionTokenState().kind !== 'ready') return;
    for (const [lineage] of open) {
      if (!(await repeatOne(lineage))) return;
    }
  } catch {
    // The next command tries again.
  }
}
