/** What the guards before a destroyed machine, cluster or datastore say about the repositories that lie there. */

import { t } from '../../i18n/index.js';
import { isAiAsking } from '../../utils/ai-asking.js';
import { utcTime } from '../../utils/utc-time.js';
import { nowCommand } from './deleted-refusal.js';
import { keyRef } from './exact-ref.js';

/** A repository on a datastore, from the `all-repositories` section of renet's listing. */
export interface LyingRepository {
  guid: string;
  repo_name?: string;
  kubernetes: boolean;
  cluster?: string;
  /** It is deleted, lies there for at least seven days, and can be brought back. */
  deleted?: boolean;
  deleted_at?: string;
  earliest_end?: string;
}

/** `<guid> (shop, cluster c1)`, with what is known of it. */
export function describeLying({ guid, repo_name, cluster }: LyingRepository): string {
  const known = [repo_name, cluster && t('services.destroyGuard.onCluster', { cluster })].filter(
    Boolean
  );
  return known.length > 0 ? `${guid} (${known.join(', ')})` : guid;
}

/**
 * What can be done about a deleted app before its machine goes: bring it back, unless it lives at its new home and there is
 * nothing to bring back; or end its time, which a person alone hears of.
 */
export function waysFor(
  { guid, repo_name }: LyingRepository,
  machine: string,
  livesElsewhere: boolean
): { description: string; run: string }[] {
  const name = repo_name ?? guid;
  const back = {
    description: t('services.destroyGuard.bringBack', { name }),
    run: `rdc repo undelete ${guid}@${machine}`,
  };
  const end = {
    description: livesElsewhere
      ? t('services.destroyGuard.endOld', { name })
      : t('services.destroyGuard.endNow', { name }),
    run: nowCommand(keyRef(guid), machine),
  };
  return [...(livesElsewhere ? [] : [back]), ...(isAiAsking() ? [] : [end])];
}

/** `<guid> (shop), deleted <date>, stays at least until <date>`, with what is known of it. */
export function describeDeleted(one: LyingRepository): string {
  return [
    describeLying(one),
    one.deleted_at && t('services.destroyGuard.deletedAt', { at: utcTime(one.deleted_at) }),
    one.earliest_end && t('services.destroyGuard.staysUntil', { at: utcTime(one.earliest_end) }),
  ]
    .filter(Boolean)
    .join(', ');
}
