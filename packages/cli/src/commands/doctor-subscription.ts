/**
 * The subscription section of `rdc doctor`: license status, machines and repo licenses read
 * from the account server. The command is registered in doctor.ts.
 */

import { WK_SITE_ORIGIN } from '@rediacc/shared/config/well-known.generated';
import type { RepoNameEntry } from '@rediacc/shared/config-schema';
import { isSubscriptionActive, type SubscriptionStatus } from '@rediacc/shared/subscription';
import { t } from '../i18n/index.js';
import { fetchSubscriptionLicenseReport } from '../services/account/license.js';
import { DEFAULT_DATASTORE, scanRemoteRepoLicenses } from '../services/account/license-machine.js';
import { renewalOrigin } from '../services/account/license-origin.js';
import { licenceRows, readRepoNames } from '../services/account/license-retire.js';
import { planName } from '../services/account/plan-name.js';
import { getSubscriptionTokenState } from '../services/account/subscription-auth.js';
import { expectedAccountServerOrigin } from '../services/backup/backup-store-universe.js';
import { configService } from '../services/config/config-resources.js';
import type { CheckResult, CheckSection, CheckStatus } from './doctor.js';

const SUBSCRIPTION_CHECK_TIMEOUT_MS = 8000;
const TIMEOUT_SENTINEL = Symbol('timeout');
type LicenseReport = Awaited<ReturnType<typeof fetchSubscriptionLicenseReport>> & object;

/** The portal of the server this config uses; the website asks for the region where that is unknown. */
const portalUrl = () => `${expectedAccountServerOrigin() ?? WK_SITE_ORIGIN}/account`;

function getInactiveStatusHint(status: string): string {
  if (status === 'EXPIRED') return `Subscription expired. Renew at ${portalUrl()}`;
  if (status === 'SUSPENDED') return 'Subscription suspended. Contact the account owner or Rediacc';
  return `Subscription inactive. Activate at ${portalUrl()}`;
}

function checkSubscriptionStatus(checks: CheckResult[], report: LicenseReport): void {
  // The report can carry the status in either case (the account server answers `active`); the shared predicates compare the upper-case enum.
  const status = String(report.status ?? '').toUpperCase() as SubscriptionStatus;
  const plan = planName(report.planCode, report.pricingBasis);
  if (!isSubscriptionActive(status)) {
    checks.push({
      name: t('commands.doctor.checks.subscriptionStatus'),
      value: `${plan} (${status})`,
      status: 'fail',
      hint: getInactiveStatusHint(status),
    });
    return;
  }
  if (status === 'GRACE') {
    checks.push({
      name: t('commands.doctor.checks.subscriptionStatus'),
      value: `${plan} (GRACE)`,
      status: 'warn',
      hint: `Subscription is in grace period. Renew at ${portalUrl()}`,
    });
  } else {
    checks.push({
      name: t('commands.doctor.checks.subscriptionStatus'),
      value: `${plan} (ACTIVE)`,
      status: 'ok',
    });
  }
}

/** Being over the plan stops nothing that runs, so it warns; only new work that waits everywhere is a failure. */
function checkMachines(checks: CheckResult[], report: LicenseReport): void {
  const { counted, covered, newMachines, overSince, allWait } = report.machines;
  let status: CheckStatus = 'ok';
  if (overSince !== null) status = allWait ? 'fail' : 'warn';
  checks.push({
    name: t('commands.doctor.checks.subscriptionMachines'),
    value: t('commands.doctor.checks.machinesValue', { counted, covered, new: newMachines }),
    status,
    hint: status === 'ok' ? undefined : 'rdc plan machines list',
  });
}

const REFRESH_HINT = 'rdc plan refresh -m <machine>';
const RETIRE_HINT = 'rdc plan retire --expired (lists them; --apply retires)';

type LiveRow = { guid: string; machine: string | null };

/** The hard-expired licences of repositories this config holds; null when the report lists no licence or the config is unreadable. */
function liveExpiredRows(
  report: LicenseReport,
  names: Map<string, RepoNameEntry> | null
): LiveRow[] | null {
  const recent = report.repoLicenses.recent ?? [];
  if (recent.length === 0 || names === null) return null;
  return licenceRows(recent, names).filter(
    (row) => row.freshness === 'hard_expired' && row.presence === 'config'
  );
}

/**
 * The issuing origin of each expired licence that another account server issued. The report does not carry it: it is
 * the origin of the installed blob's `renewalUrl`, which only the machine's `license-scan` shows (the refresh path
 * reads it the same way, through `renewalOrigin`). A machine that cannot be scanned leaves its licences counted as
 * this server's.
 */
async function foreignIssuers(rows: LiveRow[]): Promise<Map<string, string>> {
  const expected = expectedAccountServerOrigin();
  const foreign = new Map<string, string>();
  if (!expected) return foreign;
  const byMachine = new Map<string, Set<string>>();
  for (const row of rows) {
    if (!row.machine) continue;
    byMachine.set(row.machine, (byMachine.get(row.machine) ?? new Set()).add(row.guid));
  }
  for (const [machine, guids] of byMachine) {
    try {
      await scanForeignOnMachine(machine, guids, expected, foreign);
    } catch {
      // An unreadable machine leaves its licences counted as this server's.
    }
  }
  return foreign;
}

/** Scan one machine and record each licence of `guids` whose every renewal origin is another server's. */
async function scanForeignOnMachine(
  machine: string,
  guids: Set<string>,
  expected: string,
  foreign: Map<string, string>
): Promise<void> {
  const datastore = await configService
    .getLocalMachine(machine)
    .then((m) => m.datastore ?? DEFAULT_DATASTORE)
    .catch(() => DEFAULT_DATASTORE);
  const scanned = await scanRemoteRepoLicenses(machine, datastore);
  for (const guid of guids) {
    const origins = scanned
      .filter((entry) => entry.repositoryGuid === guid && entry.currentRenewalUrl)
      .map((entry) => renewalOrigin(entry.currentRenewalUrl as string));
    if (origins.length > 0 && origins.every((origin) => origin !== expected)) {
      foreign.set(guid, origins[0]);
    }
  }
}

/**
 * The repo-licence row. A hard-expired licence of a repository this config holds fails: that repository needs a
 * refresh. One of a repository that is gone (deleted, or never in this config) only warns, and the hint names the
 * one command that clears it from the account's counts: `plan refresh` re-issues licences of repositories
 * on a machine and never touches a deleted one. A licence another account server issued is never counted here: that
 * server keeps it alive, and an info row names it.
 */
function checkRepoLicenses(
  checks: CheckResult[],
  report: LicenseReport,
  rows: LiveRow[] | null,
  foreign: Map<string, string>
): void {
  const name = t('commands.doctor.checks.subscriptionRepoLicenses');
  checks.push({ name, ...repoLicenseVerdict(report, rows, foreign) });
  if (foreign.size > 0) {
    const origins = [...new Set(foreign.values())].join(', ');
    checks.push({
      name,
      value: `info: ${foreign.size} expired, issued by another account server (${origins}), not counted`,
      status: 'ok',
      hint: 'That server keeps them alive. `rdc plan refresh -m <machine> --adopt-origin` moves them to this config deliberately',
    });
  }
}

/** The value, status and hint of the repo-licence row, before the info row about foreign issuers. */
function repoLicenseVerdict(
  report: LicenseReport,
  rows: LiveRow[] | null,
  foreign: Map<string, string>
): { value: string; status: CheckStatus; hint?: string } {
  const { totalTrackedRepos, validCount, refreshRecommendedCount, hardExpiredCount } =
    report.repoLicenses;
  const expiredHere = hardExpiredCount - foreign.size;
  if (totalTrackedRepos === 0) return { value: 'no tracked repos', status: 'ok' };
  if (expiredHere > 0) {
    const live = rows === null ? null : rows.filter((row) => !foreign.has(row.guid)).length;
    const value = `${validCount} valid, ${refreshRecommendedCount} need refresh, ${expiredHere} expired`;
    if (live === 0) {
      return {
        value: `${value} (none in this config)`,
        status: 'warn',
        hint: `Run: ${RETIRE_HINT} to retire the expired licenses of deleted repositories`,
      };
    }
    return {
      value: live === null ? value : `${value} (${live} in this config)`,
      status: 'fail',
      hint: `Run: ${REFRESH_HINT} for repositories still on a machine, and ${RETIRE_HINT} for deleted ones`,
    };
  }
  if (refreshRecommendedCount > 0) {
    return {
      value: `${validCount} valid, ${refreshRecommendedCount} need refresh`,
      status: 'warn',
      hint: `Run: ${REFRESH_HINT} to refresh repo licenses`,
    };
  }
  return { value: `${validCount}/${totalTrackedRepos} valid`, status: 'ok' };
}

/** The active config's GUID-to-name join; null when the config cannot be read, so the licences are not split and the row keeps failing. */
async function readNamesForDoctor(): Promise<Map<string, RepoNameEntry> | null> {
  try {
    return await readRepoNames();
  } catch {
    return null;
  }
}

export async function checkSubscription(): Promise<CheckSection> {
  const checks: CheckResult[] = [];
  const tokenState = getSubscriptionTokenState();

  if (tokenState.kind === 'missing') {
    checks.push({
      name: t('commands.doctor.checks.subscriptionToken'),
      value: t('commands.doctor.notLoggedIn'),
      status: 'warn',
      hint: 'Run: rdc auth login',
    });
    return { title: t('commands.doctor.sections.subscription'), checks };
  }

  const { token } = tokenState;
  const scopeParts = [token.orgName, token.teamName].filter(Boolean).join(' / ');
  checks.push({
    name: t('commands.doctor.checks.subscriptionToken'),
    value: scopeParts ? `authenticated (${scopeParts})` : 'authenticated',
    status: 'ok',
  });

  const result = await Promise.race([
    fetchSubscriptionLicenseReport(),
    new Promise<typeof TIMEOUT_SENTINEL>((resolve) =>
      setTimeout(() => resolve(TIMEOUT_SENTINEL), SUBSCRIPTION_CHECK_TIMEOUT_MS)
    ),
  ]);

  if (!result || result === TIMEOUT_SENTINEL) {
    const hint =
      result === TIMEOUT_SENTINEL
        ? 'Subscription server did not respond in time. Check network connectivity'
        : 'Check network connectivity or try again later';
    checks.push({
      name: t('commands.doctor.checks.subscriptionStatus'),
      value: t('commands.doctor.subscriptionUnreachable'),
      status: 'warn',
      hint,
    });
    return { title: t('commands.doctor.sections.subscription'), checks };
  }

  checkSubscriptionStatus(checks, result);
  checkMachines(checks, result);
  const rows = liveExpiredRows(result, await readNamesForDoctor());
  const foreign = await foreignIssuers(rows ?? []);
  checkRepoLicenses(checks, result, rows, foreign);

  return { title: t('commands.doctor.sections.subscription'), checks };
}
