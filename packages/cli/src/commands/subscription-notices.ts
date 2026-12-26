/**
 * `notices`: the account's notices store (licence expiry, backup health, renewals,
 * certificates, evaluations, Terms), read through the API-token route every CLI login can use.
 *
 * The server holds GUIDs and dates only. Names are joined here from the local config, and a GUID
 * the config does not know stays its 8-character form.
 */

import type { RepoNameEntry } from '@rediacc/shared/config-schema';
import { forensicsTimelinePath } from '@rediacc/shared/forensics/links';
import { t } from '../i18n/index.js';
import { accountServerFetch } from '../services/account/account-client.js';
import { licenceDisplayName, readRepoNames } from '../services/account/license-retire.js';
import { planName } from '../services/account/plan-name.js';
import {
  getSubscriptionTokenState,
  normalizeServerUrl,
} from '../services/account/subscription-auth.js';
import { outputService } from '../services/core/output.js';
import { formatAge } from '../services/jobs/duration.js';
import { getOutputFormat, ValidationError } from '../utils/errors.js';
import {
  assertSubscriptionScopeMatchesConfig,
  unreadyTokenDiagnostic,
} from './subscription-token-guard.js';

const NOTICES_PATH = '/account/api/v1/notices';
const PAGE_LIMIT = 100;
/** How far back the default listing reaches, counted from each notice's last update. */
const RECENT_WINDOW_MS = 30 * 24 * 60 * 60 * 1000;
/** Names shown in the one-line summary of a licence notice. */
const SUMMARY_NAMES = 3;

export interface SubscriptionNoticesOptions {
  all?: boolean;
  unread?: boolean;
  markRead?: boolean;
}

/** One notice as the server sends it. */
export interface NoticeWire {
  id: string;
  kind: string;
  severity: string;
  createdAt: string;
  updatedAt: string;
  readAt: string | null;
  dismissedAt: string | null;
  orgId: string | null;
  teamId: string | null;
  subscriptionId: string | null;
  payload: Record<string, unknown>;
}

interface NoticePage {
  notices: NoticeWire[];
  nextCursor: string | null;
}

interface LicenceItem {
  guid: string;
  [key: string]: unknown;
}

/** One page of the listing: `--all` asks for dismissed notices too. */
function fetchNoticePage(all: boolean | undefined, cursor: string | null): Promise<NoticePage> {
  const query = new URLSearchParams({ limit: String(PAGE_LIMIT) });
  if (all) query.set('includeDismissed', '1');
  if (cursor) query.set('cursor', cursor);
  return accountServerFetch<NoticePage>(`${NOTICES_PATH}?${query}`);
}

/** Every page of the listing, newest update first. The default stops at the first notice older than the window. */
async function fetchNotices(
  options: SubscriptionNoticesOptions,
  now: number
): Promise<NoticeWire[]> {
  const cutoff = now - RECENT_WINDOW_MS;
  const collected: NoticeWire[] = [];
  let cursor: string | null = null;
  const seen = new Set<string>();
  do {
    const page: NoticePage = await fetchNoticePage(options.all, cursor);
    const kept = options.all
      ? page.notices
      : page.notices.filter((n) => Date.parse(n.updatedAt) >= cutoff);
    collected.push(...kept);
    if (kept.length < page.notices.length) break;
    if (page.nextCursor !== null) {
      if (seen.has(page.nextCursor)) {
        throw new Error(`The notices listing returned the cursor ${page.nextCursor} twice`);
      }
      seen.add(page.nextCursor);
    }
    cursor = page.nextCursor;
  } while (cursor);
  return collected;
}

function payloadItems(notice: NoticeWire): LicenceItem[] {
  const items = notice.payload.items;
  return Array.isArray(items) ? (items as LicenceItem[]) : [];
}

/** `-o json`: the server's payload, with the joined `name` and `machine` on every licence item. */
function withNames(notice: NoticeWire, names: Map<string, RepoNameEntry>): NoticeWire {
  if (notice.kind !== 'repo_licence') return notice;
  const items = payloadItems(notice).map((item) => {
    const entry = names.get(item.guid);
    return { ...item, name: entry?.ref ?? null, machine: entry?.machine ?? null };
  });
  return { ...notice, payload: { ...notice.payload, items } };
}

function text(value: unknown): string {
  return typeof value === 'string' ? value : '-';
}

function day(value: unknown): string {
  return typeof value === 'string' ? value.slice(0, 10) : '-';
}

function licenceSummary(notice: NoticeWire, names: Map<string, RepoNameEntry>): string {
  const counts = (notice.payload.counts ?? {}) as Record<string, unknown>;
  const items = payloadItems(notice);
  const shown = items.slice(0, SUMMARY_NAMES).map((item) => licenceDisplayName(item.guid, names));
  const hidden = items.length - shown.length;
  const list =
    hidden > 0 ? [...shown, t('commands.subscription.notices.more', { count: hidden })] : shown;
  return t('commands.subscription.notices.summary.repoLicence', {
    hardExpired: Number(counts.hardExpired ?? 0),
    refreshRecommended: Number(counts.refreshRecommended ?? 0),
    names: list.join(', '),
  });
}

/** One literal key per server state, so the CLI key-usage gate sees each one referenced. */
const FORENSICS_STATE_KEYS = {
  warning: 'commands.subscription.notices.summary.forensicsQuota.warning',
  level_capped: 'commands.subscription.notices.summary.forensicsQuota.levelCapped',
  refused: 'commands.subscription.notices.summary.forensicsQuota.refused',
} as const;

/** One literal key per incident stage, so the CLI key-usage gate sees each one referenced. */
const SECURITY_INCIDENT_STAGE_KEYS = {
  early_warning: 'commands.subscription.notices.summary.securityIncident.earlyWarning',
  notification: 'commands.subscription.notices.summary.securityIncident.notification',
  final: 'commands.subscription.notices.summary.securityIncident.final',
} as const;

const SERVICE_INCIDENT_STAGE_KEYS = {
  early_warning: 'commands.subscription.notices.summary.serviceIncident.earlyWarning',
  notification: 'commands.subscription.notices.summary.serviceIncident.notification',
  final: 'commands.subscription.notices.summary.serviceIncident.final',
} as const;

const PROVIDER_NOTICE_KEYS = new Map([
  [
    'material_development',
    'commands.subscription.notices.summary.providerNotice.materialDevelopment',
  ],
  ['location_change', 'commands.subscription.notices.summary.providerNotice.locationChange'],
  ['maintenance', 'commands.subscription.notices.summary.providerNotice.maintenance'],
]);

/**
 * One anomaly finding: the detector, the short repository GUID, the detection date and the
 * timeline path. A finding imported late says so, since its date is the original detection time.
 */
function forensicsAnomalySummary(p: Record<string, unknown>): string {
  const guid = text(p.repoGuid);
  const detectedAt = text(p.detectedAt);
  const key =
    p.delayed === true
      ? 'commands.subscription.notices.summary.forensicsAnomaly.delayed'
      : 'commands.subscription.notices.summary.forensicsAnomaly.live';
  return t(key, {
    detector: text(p.detector),
    repo: guid.slice(0, 8),
    date: day(p.detectedAt),
    path: guid === '-' || detectedAt === '-' ? '-' : forensicsTimelinePath(guid, detectedAt),
  });
}

/** Bytes as decimal gigabytes with one fractional digit, the unit the quota is sold in. */
function gb(value: unknown): string {
  return typeof value === 'number' ? (value / 1e9).toFixed(1) : '-';
}

/** The state is the server's three-way enum; a state this CLI does not know prints as the bare kind. */
function forensicsQuotaSummary(p: Record<string, unknown>): string {
  const state = p.state;
  if (state !== 'warning' && state !== 'level_capped' && state !== 'refused') {
    return 'forensics_quota';
  }
  return t(FORENSICS_STATE_KEYS[state], {
    used: gb(p.usedBytes),
    quota: gb(p.quotaBytes),
    locked: gb(p.lockedBytes),
  });
}

/**
 * The stage is the server's three-way enum; a stage this CLI does not know prints as the bare kind.
 * The same notice kind carries an outage and the mandatory notices, which are no security incident.
 */
function securityIncidentSummary(p: Record<string, unknown>): string {
  const providerNotice = PROVIDER_NOTICE_KEYS.get(text(p.incidentKind));
  if (providerNotice) return t(providerNotice, { date: day(p.publishedAt) });
  const stage = p.stage;
  if (stage !== 'early_warning' && stage !== 'notification' && stage !== 'final') {
    return 'security_incident';
  }
  const keys =
    p.incidentKind === 'service' ? SERVICE_INCIDENT_STAGE_KEYS : SECURITY_INCIDENT_STAGE_KEYS;
  return t(keys[stage], { date: day(p.publishedAt) });
}

/**
 * A recovery-code unlock of the config store (worklist #59196015). Every member's copy names who
 * and when; the `self` copy says the code still works and names the portal page that replaces it,
 * for a reader whose unlock this was not. Replacing a recovery code needs the browser: the new slot is
 * written by a 2FA, elevated portal session, so the CLI points there rather than doing it.
 */
function configRecoveryUnlockSummary(p: Record<string, unknown>, portal: string): string {
  if (p.self === true) {
    return t('commands.subscription.notices.summary.configRecoveryUnlock.self', {
      date: day(p.startedAt),
      url: `${portal}/account/config-storage/keys`,
    });
  }
  return t('commands.subscription.notices.summary.configRecoveryUnlock.other', {
    who: text(p.actorEmail),
    date: day(p.startedAt),
  });
}

/** The one line a table row carries for a notice. A kind this CLI does not know prints as its own name. */
function summarize(notice: NoticeWire, names: Map<string, RepoNameEntry>, portal: string): string {
  const p = notice.payload;
  switch (notice.kind) {
    case 'repo_licence':
      return licenceSummary(notice, names);
    case 'backup_health':
      return t('commands.subscription.notices.summary.backupHealth', {
        count: payloadItems(notice).length,
      });
    case 'licence_renewal':
      return t('commands.subscription.notices.summary.licenceRenewal', {
        planCode: planName(text(p.planCode)),
        date: day(p.renewsAt),
      });
    case 'cert_expiry':
      return t('commands.subscription.notices.summary.certExpiry', {
        track: text(p.track),
        number: text(p.certificateNumber),
        date: day(p.expiresAt),
      });
    case 'eval_expiry':
      return t('commands.subscription.notices.summary.evalExpiry', {
        planCode: planName(text(p.planCode)),
        date: day(p.expiresAt),
      });
    case 'terms_notice':
      return t('commands.subscription.notices.summary.termsNotice', {
        version: text(p.version),
        date: day(p.effective),
      });
    case 'forensics_quota':
      return forensicsQuotaSummary(p);
    case 'security_incident':
      return securityIncidentSummary(p);
    case 'forensics_anomaly':
      return forensicsAnomalySummary(p);
    case 'config_recovery_unlock':
      return configRecoveryUnlockSummary(p, portal);
    default:
      return notice.kind;
  }
}

/** The ids that still need a read mark: a notice already read is not posted again. */
async function markNoticesRead(notices: NoticeWire[]): Promise<number> {
  const unread = notices.filter((n) => n.readAt === null);
  for (const notice of unread) {
    await accountServerFetch(`${NOTICES_PATH}/${encodeURIComponent(notice.id)}/read`, {
      method: 'POST',
    });
  }
  return unread.length;
}

export async function executeSubscriptionNotices(
  options: SubscriptionNoticesOptions = {}
): Promise<void> {
  const tokenState = getSubscriptionTokenState();
  if (tokenState.kind !== 'ready') {
    throw new ValidationError(unreadyTokenDiagnostic(tokenState));
  }
  await assertSubscriptionScopeMatchesConfig(tokenState.token);

  const now = Date.now();
  const all = await fetchNotices(options, now);
  const listed = options.unread ? all.filter((n) => n.readAt === null) : all;
  const names = await readRepoNames();
  const format = getOutputFormat();
  const portal = normalizeServerUrl(tokenState.serverUrl);

  if (format !== 'table') {
    outputService.print(
      listed.map((n) => withNames(n, names)),
      format
    );
  } else if (listed.length === 0) {
    outputService.info(t('commands.subscription.notices.empty'));
  } else {
    outputService.print(
      listed.map((n) => ({
        age: formatAge(n.updatedAt, now),
        kind: n.kind,
        severity: n.severity,
        summary: summarize(n, names, portal),
      })),
      format
    );
  }

  if (!options.markRead) return;
  const marked = await markNoticesRead(listed);
  if (format === 'table') {
    outputService.info(t('commands.subscription.notices.markedRead', { count: marked }));
  }
}
