import { connect } from 'cloudflare:sockets';

import { companySource, parseCompany } from './companies';
import { CONFIG } from './config';
import type { Env } from './env';
import {
  alertBody,
  dailyDigestBody,
  dailyDigestSubject,
  digestBody,
  digestSubject,
  emergencyFrom,
  emergencySubject,
  mailerState,
  sendSes,
} from './mail';
import { type ConnectFn, type CtAnswer, lookupCt, type ProbeResult, runProbes } from './probes';
import type { CtCacheEntry, DueItem, IngestInput } from './state';
import { loadTargets, regionEndpoints, type TriState } from './targets';

export { OpsState } from './state';

/**
 * The off-box ops-health alerter (agent/plans/PLAN-health-checks-local.md D-runner). Every 10 minutes it runs the generic probes against the deploy-time targets and the regions.json health endpoints, applies the D-mail dedupe in the `OpsState` Durable Object and mails transitions through SES. It only reads and alerts; nothing here fixes anything (E3).
 */

export interface Runtime {
  fetch: typeof fetch;
  connect: ConnectFn;
  now: () => number;
}

const SOURCE_RE = /^[a-z0-9][a-z0-9._-]{0,63}$/;
const STATES = ['green', 'red', 'unknown'] as const satisfies readonly TriState[];
const DETAIL_MAX = 2000;
const HOUR_MS = 3_600_000;

function stateStub(env: Env) {
  return env.OPS_STATE.get(env.OPS_STATE.idFromName('state'));
}

/** Is a Monday-digest send due at `at`: the configured weekday, at or after the configured hour, and none sent that day yet. */
export function digestDue(at: string, lastDigestAt: string | null): boolean {
  const now = new Date(at);
  const { weekday_utc, hour_utc } = CONFIG.worker.digest;
  if (now.getUTCDay() !== weekday_utc || now.getUTCHours() < hour_utc) return false;
  return lastDigestAt === null || lastDigestAt.slice(0, 10) !== at.slice(0, 10);
}

/** Is the daily routine digest due at `at`: at or after `daily_hour_utc`, and none handled that day yet. */
export function dailyDigestDue(at: string, lastDailyAt: string | null): boolean {
  if (new Date(at).getUTCHours() < CONFIG.worker.digest.daily_hour_utc) return false;
  return lastDailyAt === null || lastDailyAt.slice(0, 10) !== at.slice(0, 10);
}

/** D-mail classes: an emergency transition mails now from the emergency sender; a routine one is held (it stays due, unmailed) for the daily digest. */
async function mailByClass(
  env: Env,
  rt: Runtime,
  stub: ReturnType<typeof stateStub>,
  due: DueItem[],
  at: string
): Promise<void> {
  const emergency = due.filter((item) => item.class === 'emergency');
  if (emergency.length > 0) {
    const sent = await sendSes(env, rt.fetch, {
      subject: emergencySubject(emergency),
      text: alertBody(emergency, at),
      from: emergencyFrom(env),
    });
    if (sent.ok) await stub.markMailed(emergency, at, sent.messageId, 'alert');
    else await stub.recordMailError('alert', at, sent.detail);
  }
  if (!dailyDigestDue(at, await stub.lastDailyDigestAt())) return;
  const routine = due.filter((item) => item.class !== 'emergency');
  if (routine.length === 0) {
    await stub.markDailyChecked(at);
    return;
  }
  const sent = await sendSes(env, rt.fetch, {
    subject: dailyDigestSubject(routine),
    text: dailyDigestBody(routine, at),
  });
  if (sent.ok) await stub.markMailed(routine, at, sent.messageId, 'daily');
  else await stub.recordMailError('daily', at, sent.detail);
}

/** One cron run: probe, apply, mail the due transitions, then the digest when due. A failed send leaves its transitions unmailed. */
export async function runCron(env: Env, rt: Runtime): Promise<void> {
  const at = new Date(rt.now()).toISOString();
  const stub = stateStub(env);
  const loaded = loadTargets(env.OPS_HEALTH_TARGETS);
  const cache = await stub.ctCache();
  const fresh: Record<string, CtCacheEntry> = {};

  // A crt.sh fallback answer is never served from the cache, so certspotter is asked again once it recovers.
  // CT answers are cached for ct_cache_hours: certspotter's unauthenticated quota is small, and an expiry date moves only on a new issuance.
  const ct = async (host: string, issuer?: string): Promise<CtAnswer> => {
    const key = issuer ? `${host}|${issuer}` : host;
    const hit = cache[key];
    if (
      hit &&
      hit.not_after !== null &&
      hit.source !== 'crt.sh' &&
      rt.now() - Date.parse(hit.at) < CONFIG.worker.ct_cache_hours * HOUR_MS
    ) {
      return { notAfter: hit.not_after, source: 'cache' };
    }
    const answer = await lookupCt(host, { fetch: rt.fetch }, issuer);
    fresh[key] = { not_after: answer.notAfter, source: answer.source, at };
    return answer;
  };

  const results: ProbeResult[] = await runProbes([...regionEndpoints(), ...loaded.probes], {
    fetch: rt.fetch,
    connect: rt.connect,
    now: rt.now,
    ct,
    spamhausKey: env.SPAMHAUS_DQS_KEY,
  });
  results.push({ id: 'targets', kind: 'targets', ...loaded.status });
  results.push({ id: 'mailer', kind: 'mailer', ...mailerState(env) });

  const due = await stub.applyRun({
    at,
    results,
    targets: { sha: env.OPS_HEALTH_TARGETS_SHA ?? null, probe_count: loaded.probeCount },
    ct: fresh,
  });

  await mailByClass(env, rt, stub, due, at);

  if (digestDue(at, await stub.lastDigestAt())) {
    const view = await stub.status(at, false);
    const sent = await sendSes(env, rt.fetch, {
      subject: digestSubject(view),
      text: digestBody(view, at),
    });
    if (sent.ok) await stub.markMailed([], at, sent.messageId, 'digest');
    else await stub.recordMailError('digest', at, sent.detail);
  }
}

async function digest(value: string): Promise<Uint8Array> {
  return new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value)));
}

/** A constant-time bearer check. An unset expected token never authorizes. */
export async function bearerOk(request: Request, expected: string | undefined): Promise<boolean> {
  if (!expected) return false;
  const header = request.headers.get('authorization') ?? '';
  if (!header.startsWith('Bearer ')) return false;
  const [a, b] = await Promise.all([digest(header.slice(7)), digest(expected)]);
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) diff |= a[i] ^ b[i];
  return diff === 0;
}

const COMPANY_TOKEN_LABEL = 'company-ingest:';

/**
 * The ingest bearer one Enterprise company's Worker holds: lowercase hex of HMAC-SHA256 keyed with OPS_HEALTH_INGEST_TOKEN over `company-ingest:<key>`. It authorizes that company's own `cron-ent-<job>-<key>` sources and nothing else, so a company Worker never holds the shared token, and this Worker keeps no per-company list. rediacc_ci.enterprise.secrets `company_ingest_token` derives the same value when it provisions the company.
 */
export async function companyIngestToken(sharedToken: string, key: string): Promise<string> {
  const hmacKey = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(sharedToken),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const mac = await crypto.subtle.sign(
    'HMAC',
    hmacKey,
    new TextEncoder().encode(COMPANY_TOKEN_LABEL + key)
  );
  return [...new Uint8Array(mac)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function json(body: unknown, status = 200): Response {
  return Response.json(body, { status });
}

/** The first reason an ingest body is refused, or null when every field is valid. */
function ingestProblem(fields: Record<string, unknown>): string | null {
  const { source, state, detail, at } = fields;
  const checks: [boolean, string][] = [
    [typeof source === 'string' && SOURCE_RE.test(source), `source must match ${SOURCE_RE.source}`],
    [
      typeof state === 'string' && STATES.includes(state as TriState),
      'state must be green, red or unknown',
    ],
    [detail === undefined || typeof detail === 'string', 'detail must be a string'],
    [typeof at === 'string' && !Number.isNaN(Date.parse(at)), 'at must be an ISO 8601 time'],
  ];
  const failed = checks.find(([ok]) => !ok);
  return failed ? failed[1] : null;
}

/** Validates an ingest body: `{source, state, detail, at}`. Answers the entry or the reason it is refused. */
export function parseIngest(body: unknown): IngestInput | string {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    return 'the body is not an object';
  }
  const fields = body as Record<string, unknown>;
  const problem = ingestProblem(fields);
  if (problem) return problem;
  return {
    source: fields.source as string,
    state: fields.state as TriState,
    detail: ((fields.detail as string | undefined) ?? '').slice(0, DETAIL_MAX),
    at: new Date(Date.parse(fields.at as string)).toISOString(),
  };
}

/** OPS_HEALTH_SECRET_DIGESTS (`NAME=hex,NAME=hex`, written by the deploy) as an object; anything unreadable is empty, which makes the next deploy re-put every secret. */
export function deployedDigests(env: Env): Record<string, string> {
  const out: Record<string, string> = {};
  for (const pair of (env.OPS_HEALTH_SECRET_DIGESTS ?? '').split(',')) {
    const match = /^([A-Z0-9_]+)=([0-9a-f]+)$/.exec(pair.trim());
    if (match) out[match[1]] = match[2];
  }
  return out;
}

async function handleStatus(request: Request, env: Env, url: URL, at: string): Promise<Response> {
  if (request.method !== 'GET') return json({ error: 'method not allowed' }, 405);
  if (!(await bearerOk(request, env.OPS_HEALTH_READ_TOKEN))) {
    return json({ error: 'unauthorized' }, 401);
  }
  const view = await stateStub(env).status(at, url.searchParams.get('mail') === '1');
  return json({
    ...view,
    targets_sha: env.OPS_HEALTH_TARGETS_SHA ?? view.targets_sha,
    deploy: { code_sha: env.OPS_HEALTH_CODE_SHA ?? null, secret_digests: deployedDigests(env) },
  });
}

/** The body of a company-token caller, or null when the token does not authorize it: a company token posts its own company's sources only (companyIngestToken), and nothing about the body is answered before that holds. */
async function companyEntry(
  request: Request,
  shared: string,
  body: unknown
): Promise<IngestInput | null> {
  const entry = parseIngest(body);
  const own = typeof entry === 'string' ? null : companySource(entry.source);
  if (!own || !(await bearerOk(request, await companyIngestToken(shared, own.key)))) return null;
  return entry as IngestInput;
}

/** The authorized ingest entry, or the refusal to answer with. */
async function readIngest(request: Request, env: Env): Promise<IngestInput | Response> {
  const unauthorized = json({ error: 'unauthorized' }, 401);
  const shared = env.OPS_HEALTH_INGEST_TOKEN;
  if (!shared) return unauthorized;
  const full = await bearerOk(request, shared);
  if (!full && !(request.headers.get('authorization') ?? '').startsWith('Bearer ')) {
    return unauthorized;
  }
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return full ? json({ error: 'the body is not JSON' }, 400) : unauthorized;
  }
  if (!full) return (await companyEntry(request, shared, body)) ?? unauthorized;
  const entry = parseIngest(body);
  return typeof entry === 'string' ? json({ error: entry }, 400) : entry;
}

async function handleIngest(request: Request, env: Env, at: string): Promise<Response> {
  if (request.method !== 'POST') return json({ error: 'method not allowed' }, 405);
  const entry = await readIngest(request, env);
  if (entry instanceof Response) return entry;
  const { transition } = await stateStub(env).ingest(entry, at);
  return json({ ok: true, transition });
}

/** `POST /v1/companies` `{key, region, state, since}`: one company's state as the registry holds it. The shared ingest token alone; a company's own token opens nothing here. */
async function handleCompany(request: Request, env: Env, at: string): Promise<Response> {
  if (request.method !== 'POST') return json({ error: 'method not allowed' }, 405);
  if (!(await bearerOk(request, env.OPS_HEALTH_INGEST_TOKEN))) {
    return json({ error: 'unauthorized' }, 401);
  }
  const entry = parseCompany(await request.json().catch(() => null), Date.parse(at));
  if (typeof entry === 'string') return json({ error: entry }, 400);
  return json({ ok: true, ...(await stateStub(env).tellCompany(entry, at)) });
}

export function handleFetch(request: Request, env: Env, rt: Runtime): Promise<Response> {
  const url = new URL(request.url);
  const at = new Date(rt.now()).toISOString();
  if (url.pathname === '/v1/status') return handleStatus(request, env, url, at);
  if (url.pathname === '/v1/ingest') return handleIngest(request, env, at);
  if (url.pathname === '/v1/companies') return handleCompany(request, env, at);
  return Promise.resolve(json({ error: 'not found' }, 404));
}

function runtime(now: () => number = Date.now): Runtime {
  return { fetch: (input, init) => fetch(input, init), connect, now };
}

export default {
  fetch(request: Request, env: Env): Promise<Response> {
    return handleFetch(request, env, runtime());
  },
  scheduled(_controller: ScheduledController, env: Env, ctx: ExecutionContext): void {
    ctx.waitUntil(runCron(env, runtime()));
  },
} satisfies ExportedHandler<Env>;
