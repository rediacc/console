import raw from '../../../.ci/config/ops-health.json';

/**
 * The generic thresholds of .ci/config/ops-health.json, bundled at build time (D-config). The Python side reads the same file, so no threshold is written twice.
 */
export interface OpsHealthConfig {
  tls: { warn_days: number; red_days: number };
  transitions: { to_red: number; to_green: number; remail_hours: number };
  stale: { last_cron_minutes: number };
  ingest: {
    max_age_h: Record<string, number>;
    /** Sources that must keep reporting: once one has posted, a heartbeat older than its `max_age_h` is red (`state.ts` `ingestView`). Keys are spelled as in `max_age_h`. */
    expected?: string[];
    /** Hours after a company became active within which each of its jobs must have reported for the first time (`companies.ts`). */
    first_report_h: Record<'hourly' | 'daily' | 'detect' | 'ai-costs', number>;
    /** Hours after which a stale source that only a `<prefix>*` key of `expected` covers is dropped (a removed company's heartbeat); an exact key never retires. */
    retire_h?: number;
  };
  worker: {
    probe_timeout_ms: number;
    mail_log_size: number;
    ct_cache_hours: number;
    ct_max_pages: number;
    digest: { weekday_utc: number; hour_utc: number; daily_hour_utc: number };
  };
  /** The alert class of each probe id and ingest source: `emergency` keys (an exact id or a `<prefix>*` pattern) mail at the first red pair, everything else is `routine` and waits for the daily digest. */
  alert_classes: { emergency: string[] };
}

export type AlertClass = 'emergency' | 'routine';

export const CONFIG: OpsHealthConfig = raw;

/**
 * The `max_age_h` of one ingest source: an exact key first, then the longest `<prefix>*` key that matches, then `default`.
 */
export function ingestMaxAgeHours(source: string, config: OpsHealthConfig = CONFIG): number {
  const table = config.ingest.max_age_h;
  if (Object.hasOwn(table, source) && !source.endsWith('*')) return table[source];
  let best: { len: number; hours: number } | null = null;
  for (const [key, hours] of Object.entries(table)) {
    if (!key.endsWith('*')) continue;
    const prefix = key.slice(0, -1);
    if (source.startsWith(prefix) && (best === null || prefix.length > best.len)) {
      best = { len: prefix.length, hours };
    }
  }
  if (best) return best.hours;
  return table.default;
}

/** How `expected` covers a source: `exact` for its own key, `pattern` for a `<prefix>*` key, null when it is not expected. */
export function ingestExpected(
  source: string,
  config: OpsHealthConfig = CONFIG
): 'exact' | 'pattern' | null {
  const keys = config.ingest.expected ?? [];
  if (keys.includes(source) && !source.endsWith('*')) return 'exact';
  for (const key of keys) {
    if (key.endsWith('*') && source.startsWith(key.slice(0, -1))) return 'pattern';
  }
  return null;
}

/** The class of one probe id or ingest source under `alert_classes`: `emergency` when an exact key or a `<prefix>*` pattern covers it, else `routine`. */
export function alertClass(id: string, config: OpsHealthConfig = CONFIG): AlertClass {
  for (const key of config.alert_classes.emergency) {
    if (key.endsWith('*') ? id.startsWith(key.slice(0, -1)) : key === id) return 'emergency';
  }
  return 'routine';
}
