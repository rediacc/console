import { AI_PROVIDERS } from '../../../packages/shared/src/ai-credits/provider-report';
import regions from '../../../regions.json';
import { CONFIG, type OpsHealthConfig } from './config';
import type { ProbeResult } from './probes';

/**
 * The Enterprise companies this alerter expects reports from, so that one whose reporting is broken from its first day is noticed.
 *
 * WHERE THE LIST COMES FROM. The company registry is the only source. Its two writers (rediacc_ci.enterprise.onboarding and .lifecycle) tell every change of a state to `POST /v1/companies` at that moment, and every ring release compares the registry with the list (rediacc_ci.enterprise.company_report). A company is named by its masked key alone. A row changed by hand in the registry is seen at the next ring release only.
 *
 * WHAT IS JUDGED. An active company must have reported on each of its sources once `ingest.first_report_h` has passed since it became active; from its first report on, `max_age_h` judges the source as every other one. A suspended or removed company is judged on nothing. A company that reports without being on the list means that the list lost it, or never had it, and is a red of its own (`companies`): an empty list never reads as "no companies expected".
 */

export const COMPANY_JOBS = ['hourly', 'daily', 'detect', 'ai-costs'] as const;
export type CompanyJob = (typeof COMPANY_JOBS)[number];

/** An Enterprise company's heartbeat source (private/account/src/services/cron-heartbeat.ts `heartbeatSource`): the job, then the company's masked key, the first 8 hex digits of sha256 of its opaque id. Only the jobs an `ingest.expected` pattern row covers: the Worker's catch-all job `all` is not one, so a company token never stores a source that cannot alert (review 83a037f7.1). */
const COMPANY_SOURCE_RE = new RegExp(`^cron-ent-(${COMPANY_JOBS.join('|')})-([0-9a-f]{8})$`);
/** News of a company's Worker about a provider of Rediacc AI (`providerNewsSource` there). It comes when something changes and is owed by nobody, so it names no job. */
const COMPANY_NEWS_RE = new RegExp(
  `^ai-(?:account|outage)-(?:${AI_PROVIDERS.join('|')})-ent-([0-9a-f]{8})$`
);
const KEY_RE = /^[0-9a-f]{8}$/;
const REGION_IDS: readonly string[] = regions.regions.map((region) => region.id);

export type CompanyState = 'active' | 'suspended' | 'removed';
const STATES = ['active', 'suspended', 'removed'] as const satisfies readonly CompanyState[];

export interface CompanyInput {
  key: string;
  region: string;
  state: CompanyState;
  /** When the company took this state, as the registry holds it (`companies.updated_at`). */
  since: string;
}

export type CompanyDoc = Record<string, Omit<CompanyInput, 'key'> & { told_at: string }>;

const HOUR_MS = 3_600_000;
/** How far ahead of this Worker's clock a `since` may lie; a later one would stretch the grace. */
const CLOCK_SKEW_MS = 10 * 60_000;

/** The job (null for news) and the masked key of a company source, or null for every other source. */
export function companySource(source: string): { job: CompanyJob | null; key: string } | null {
  const match = COMPANY_SOURCE_RE.exec(source);
  if (match) return { job: match[1] as CompanyJob, key: match[2] };
  const news = COMPANY_NEWS_RE.exec(source);
  return news ? { job: null, key: news[1] } : null;
}

/** Validates `{key, region, state, since}`. Answers the entry or the reason it is refused. */
export function parseCompany(body: unknown, now: number): CompanyInput | string {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    return 'the body is not an object';
  }
  const { key, region, state, since } = body as Record<string, unknown>;
  const at = typeof since === 'string' ? Date.parse(since) : Number.NaN;
  const checks: [boolean, string][] = [
    [typeof key === 'string' && KEY_RE.test(key), 'key must be 8 lowercase hex digits'],
    [REGION_IDS.includes(region as string), `region must be one of ${REGION_IDS.join(', ')}`],
    [STATES.includes(state as CompanyState), `state must be one of ${STATES.join(', ')}`],
    [!Number.isNaN(at), 'since must be an ISO 8601 time'],
    [!(at > now + CLOCK_SKEW_MS), 'since lies in the future'],
  ];
  const failed = checks.find(([ok]) => !ok);
  if (failed) return failed[1];
  return {
    key: key as string,
    region: region as string,
    state: state as CompanyState,
    since: new Date(at).toISOString(),
  };
}

/** Whether the first report of `job` is not due yet for a company active since `since`. */
function inGrace(job: CompanyJob, since: string, now: number, config: OpsHealthConfig): boolean {
  return now - Date.parse(since) <= config.ingest.first_report_h[job] * HOUR_MS;
}

/** How a company source is judged beside its own record: `muted` for a company that is not active, `grace` for one that became active a moment ago, null as every other source. */
export function companyRule(
  source: string,
  companies: CompanyDoc,
  now: number,
  config: OpsHealthConfig = CONFIG
): { muted: CompanyState } | 'grace' | null {
  const own = companySource(source);
  const company = own ? companies[own.key] : undefined;
  if (!own || !company) return null;
  if (company.state !== 'active') return { muted: company.state };
  return own.job !== null && inGrace(own.job, company.since, now, config) ? 'grace' : null;
}

/** Whether the list holds every company that reports. */
function listProbe(companies: CompanyDoc, sources: string[]): ProbeResult {
  const keys = sources
    .map((source) => companySource(source)?.key)
    .filter((key) => key !== undefined);
  const lost = [...new Set(keys)].filter((key) => companies[key] === undefined);
  const probe = { id: 'companies', kind: 'companies' };
  if (lost.length > 0) {
    const named = lost.sort((a, b) => a.localeCompare(b)).join(', ');
    const detail = `${named} report(s) without being on the list of companies; tell it again with ./run.sh enterprise report --all`;
    return { ...probe, state: 'red', detail };
  }
  const active = Object.values(companies).filter(({ state }) => state === 'active');
  return { ...probe, state: 'green', detail: `${active.length} active` };
}

/**
 * The probes of one cron run: `companies` for the list itself, and `company:<key>:<job>` for each source an active
 * company owes. A record that was retired after a silent week counts as none, so an active company never falls silent
 * for good.
 */
export function companyProbes(
  companies: CompanyDoc,
  /** The records of the sources, by source. */
  reported: Record<string, unknown>,
  now: number,
  config: OpsHealthConfig = CONFIG
): ProbeResult[] {
  const owed = (key: string, { region, since }: CompanyDoc[string], job: CompanyJob) => {
    const probe = { id: `company:${key}:${job}`, kind: 'company' };
    if (reported[`cron-ent-${job}-${key}`] !== undefined) {
      return { ...probe, state: 'green' as const, detail: 'reports' };
    }
    if (inGrace(job, since, now, config)) {
      const detail = `first report due within ${config.ingest.first_report_h[job]}h of ${since}`;
      return { ...probe, state: 'green' as const, detail };
    }
    const detail = `no report on record; active in ${region} since ${since}`;
    return { ...probe, state: 'red' as const, detail };
  };
  return [
    listProbe(companies, Object.keys(reported)),
    ...Object.entries(companies)
      .filter(([, company]) => company.state === 'active')
      .flatMap(([key, company]) => COMPANY_JOBS.map((job) => owed(key, company, job))),
  ];
}
