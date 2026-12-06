/**
 * License-status health checks over the machine listing, split from parsing-health.ts.
 */

import {
  getLicenseStatuses,
  type ListResult,
} from '../../renet-contract/data/list-types.generated.js';
import { type HealthCheckContext, issue } from './health-context.js';

/** The license counts one listing reduces to. */
export interface LicenseHealthDetails {
  total: number;
  valid: number;
  expired: number;
  machineMismatch: number;
  missing: number;
  invalidSignature: number;
  /** Repos on the machine that the config does not track; they are noted, never judged. */
  untracked: number;
}

/** Which repos a config tracks. Absent, every repo on the machine is judged. */
export interface LicenseHealthOptions {
  trackedRepoGuids?: ReadonlySet<string>;
}

/**
 * Whether a licence has entered its refresh window.
 *
 * An absent or unparseable timestamp means "no window published" and must not be
 * read as overdue — the server owns this hint, and inventing urgency from a
 * missing field would fire on every machine whose licences predate the field.
 */
function isPastRefreshWindow(refreshRecommendedAt: string | undefined): boolean {
  if (!refreshRecommendedAt) return false;
  const due = Date.parse(refreshRecommendedAt);
  if (Number.isNaN(due)) return false;
  return due <= Date.now();
}

/** A config judges the repos it tracks: another config's repos on the same machine are not its to license, so they never reach the red checks. */
function judgedStatuses<T extends { repositoryGuid: string }>(
  all: T[],
  options: LicenseHealthOptions
): T[] {
  const tracked = options.trackedRepoGuids;
  return tracked ? all.filter((s) => tracked.has(s.repositoryGuid)) : all;
}

/** The informational note (exit 0) for repos on the machine that the config does not track. */
function noteUntracked(count: number, ctx: HealthCheckContext): void {
  if (count === 0) return;
  issue(ctx, 0, `${count} repo(s) on this machine are not tracked by this config`, {
    subject: 'licenses',
    code: 'license.untracked',
  });
}

/** Check license statuses */
export function checkLicenses(
  listResult: ListResult,
  ctx: HealthCheckContext,
  options: LicenseHealthOptions = {}
): LicenseHealthDetails {
  const all = getLicenseStatuses(listResult);
  const statuses = judgedStatuses(all, options);
  const details: LicenseHealthDetails = {
    untracked: all.length - statuses.length,
    total: statuses.length,
    valid: 0,
    expired: 0,
    machineMismatch: 0,
    missing: 0,
    invalidSignature: 0,
  };

  for (const s of statuses) {
    switch (s.status) {
      case 'valid':
        details.valid++;
        break;
      case 'expired':
        details.expired++;
        break;
      case 'machine_mismatch':
        details.machineMismatch++;
        break;
      case 'missing':
        details.missing++;
        break;
      case 'invalid_signature':
      case 'sequence_regression':
        details.invalidSignature++;
        break;
    }
  }

  // Licences carry a soft window (refreshRecommendedAt) before they hard-expire, so a lapse is predictable rather than sudden. Saying so while everything still works is the only warning that arrives in time to act on: once a licence actually expires, the backup has already started skipping that repo. Severity stays below expired — this is "action is due", not "something broke".
  const dueForRefresh = statuses.filter(
    (s) => s.runtimeValid && isPastRefreshWindow(s.refreshRecommendedAt)
  ).length;
  const license = { subject: 'licenses' };
  if (dueForRefresh > 0) {
    issue(ctx, 0, `${dueForRefresh} repo license(s) due for refresh`, {
      ...license,
      code: 'license.refresh-due',
    });
  }

  if (details.expired > 0) {
    issue(ctx, 1, `${details.expired} repo license(s) expired`, {
      ...license,
      code: 'license.expired',
    });
  }
  if (details.machineMismatch > 0) {
    issue(ctx, 1, `${details.machineMismatch} repo license(s) have machine ID mismatch`, {
      ...license,
      code: 'license.machine-mismatch',
    });
  }
  if (details.invalidSignature > 0) {
    issue(ctx, 2, `${details.invalidSignature} repo license(s) have invalid signatures`, {
      ...license,
      code: 'license.invalid-signature',
    });
  }
  if (details.total > 0 && details.missing === details.total) {
    issue(ctx, 2, 'All repo licenses are missing', { ...license, code: 'license.missing' });
  } else if (details.missing > 0) {
    // A repo without a license is silently dropped from backups (the sync skips unlicensed repos and still exits 0), so a partial outage is exactly the
    // case that needs saying out loud — previously only an all-missing estate
    // raised anything, and losing 3 of 11 licenses reported nothing at all.
    issue(ctx, 1, `${details.missing} repo license(s) missing`, {
      ...license,
      code: 'license.missing',
    });
  }

  noteUntracked(details.untracked, ctx);

  return details;
}
