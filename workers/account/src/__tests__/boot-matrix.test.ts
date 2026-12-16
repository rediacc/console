import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it, vi } from 'vitest';

/**
 * The boot matrix (agent/plans/PLAN-account-api-health.md box B1), gate check:ci-account-boot-matrix.
 *
 * On 2026-11-28 every /account/api/v1/* route in eu, us and asia answered 500 after an edge release: the production
 * [vars] carried ACCOUNT_FORENSICS_S3_BUCKET while the three forensics secrets were absent, and the per-request service
 * build threw (account 19e01bd2). Nothing between the build and the customer measured an API route under the [vars] a
 * real Worker carries. This file does. It drives the production entry (the default export of workers/account/src/index.ts,
 * which every regional Worker serves) once per [vars] set of the six account wrangler configs and the PR preview config
 * deploy_www generates, each with every secret absent, with only the secrets the env parse requires, with every secret
 * present (dummy values), and with each strict subset of every all-or-none secret group.
 *
 * Expected per case: /account/api/v1/health 200, /account/api/v1/portal/me 401 (no session), and
 * /account/api/v1/telemetry/config 200. A 500 at request time is a finding. A config the env parse refuses is a BOOT
 * REFUSAL, printed by name with the keys it names and never counted as served. The required-only and the all-present
 * cases of every config must be served, so a refusal there is a finding too.
 *
 * The configs are read through check:ci-config-parity's `--dump-json` (.ci/scripts/quality/check_config_parity.py), so
 * both gates parse them one way and the preview is the exact text deploy_www.preview_toml writes.
 *
 * Anti-vacuity: fewer configs than expected, zero cases or zero served cases fail, and the summary line, written to the
 * process's stderr past vitest's console capture, prints the case count and every boot refusal.
 */

vi.mock('cloudflare:workers', () => ({
  WorkerEntrypoint: class {},
  DurableObject: class {},
}));

const { createTestDb, getTestEnv, testSignerBinding } = await import(
  '../../../../private/account/tests/integration/helpers/test-db.js'
);
const { EnvConfigError, envSchema, parseEnv } = await import(
  '../../../../private/account/src/types/env.js'
);
const { pinDeployedEnv, requireSignerOnly } = await import(
  '../../../../private/account/src/entry/cloudflare.js'
);
const { default: worker } = await import('../index.js');

const REPO = fileURLToPath(new URL('../../../../', import.meta.url));
const PARITY_GATE = '.ci/scripts/quality/check_config_parity.py';

/** The three routes and the status each must answer; all three sit behind the per-request service middleware. */
const ROUTES: ReadonlyArray<readonly [string, number]> = [
  ['/account/api/v1/health', 200],
  ['/account/api/v1/portal/me', 401],
  ['/account/api/v1/telemetry/config', 200],
];

/**
 * The config lists come from the deploy inventory (.ci/config/cloud-inventory.json, PLAN-cloud-inventory.md DI14): a
 * shared-region row's `boot-test` capability names its account config, and a bench row lists it in `configs`. A region
 * added to the inventory joins the matrix with no edit here.
 */
interface InventoryTarget {
  kind: string;
  configs?: string[];
  capabilities?: Record<string, { config?: string }>;
}
const INVENTORY = (
  JSON.parse(readFileSync(`${REPO}.ci/config/cloud-inventory.json`, 'utf-8')) as {
    targets: InventoryTarget[];
  }
).targets;
const ACCOUNT_DIR = 'workers/account/';

function accountConfigs(kind: string): string[] {
  const out = INVENTORY.filter((t) => t.kind === kind).flatMap((t) => {
    const named = t.capabilities?.['boot-test']?.config;
    const paths = named ? [named] : (t.configs ?? []).filter((c) => c.startsWith(ACCOUNT_DIR));
    return paths.map((c) => c.slice(ACCOUNT_DIR.length));
  });
  if (out.length === 0)
    throw new Error(
      `the deploy inventory lists no ${kind} account config; the matrix would be empty`
    );
  return out.sort((a, b) => a.localeCompare(b));
}

const PRODUCTION = accountConfigs('shared-region');
const BENCH = accountConfigs('bench');
const PREVIEW = 'deploy_www PREVIEW_TOML';
const CONFIGS = [...PRODUCTION, ...BENCH, PREVIEW];

/** A dummy value for every secret, valid for its envSchema field (the crypto keys are the integration-test keys). */
const TEST_ENV = getTestEnv();
const DUMMY: Record<string, string> = {
  ACCOUNT_ED25519_PUBLIC_KEY: TEST_ENV.ACCOUNT_ED25519_PUBLIC_KEY,
  ACCOUNT_X25519_PRIVATE_KEY: TEST_ENV.ACCOUNT_X25519_PRIVATE_KEY,
  ACCOUNT_X25519_PUBLIC_KEY: TEST_ENV.ACCOUNT_X25519_PUBLIC_KEY,
  ACCOUNT_SERVER_API_KEY: TEST_ENV.ACCOUNT_SERVER_API_KEY,
  ACCOUNT_JWT_SECRET: TEST_ENV.ACCOUNT_JWT_SECRET,
  FREE_LICENSE_HMAC_KEY: TEST_ENV.FREE_LICENSE_HMAC_KEY,
  ACCOUNT_CONFIG_SERVER_KEY: 'boot-matrix-config-server-key-of-32-chars',
  ACCOUNT_BACKUP_STORE_KEK: 'boot-matrix-backup-store-kek-of-32-chars!',
  ACCOUNT_AE_READ_TOKEN: 'boot-matrix-ae-read-token',
  AI_GATEWAY_LOGS_TOKEN: 'boot-matrix-ai-gateway-logs-token',
  CLOUDFLARE_ACCOUNT_ID: '0123456789abcdef0123456789abcdef',
  ROOT_EMAIL: 'root@example.com',
  AWS_SES_ACCESS_KEY_ID: 'boot-matrix-ses-access-key-id',
  AWS_SES_SECRET_ACCESS_KEY: 'boot-matrix-ses-secret-access-key',
  AWS_SES_REGION: 'eu-central-1',
  AWS_SES_FROM: 'noreply@example.com',
  AWS_SES_CONFIGURATION_SET: 'boot-matrix',
  CLOUDFLARE_TURNSTILE_SECRET_KEY: 'boot-matrix-turnstile-secret',
  ACCOUNT_BACKUP_S3_ENDPOINT: 'https://backup.example.com',
  ACCOUNT_BACKUP_S3_BUCKET: 'backups-boot-matrix',
  ACCOUNT_BACKUP_S3_ACCESS_KEY_ID: 'boot-matrix-backup-key-id',
  ACCOUNT_BACKUP_S3_SECRET_ACCESS_KEY: 'boot-matrix-backup-secret',
  ACCOUNT_FORENSICS_S3_ENDPOINT: 'https://forensics.example.com',
  ACCOUNT_FORENSICS_S3_ACCESS_KEY_ID: 'boot-matrix-forensics-key-id',
  ACCOUNT_FORENSICS_S3_SECRET_ACCESS_KEY: 'boot-matrix-forensics-secret',
  ACCOUNT_FORENSICS_S3_BUCKET: 'forensics-boot-matrix',
  ACCOUNT_FORENSICS_S3_REGION: 'auto',
  OBS_OTLP_CREDENTIALS: '{"user":"boot-matrix","pass":"boot-matrix"}',
  OPS_HEALTH_INGEST_TOKEN: 'boot-matrix-ops-health-ingest-token',
  REPORT_ED25519_PRIVATE_KEY: TEST_ENV.ACCOUNT_ED25519_PRIVATE_KEY,
  REPORT_ED25519_PUBLIC_KEY: TEST_ENV.ACCOUNT_ED25519_PUBLIC_KEY,
  SELLER_NAME: 'Boot Matrix Ltd',
  SELLER_VAT_NUMBER: 'XX000000000',
  SELLER_REGISTRATION_NUMBER: '000000',
  SELLER_REGISTER_NAME: 'Boot Register',
  SELLER_ADDRESS_LINE1: '1 Matrix Street',
  SELLER_ADDRESS_LINE2: 'Floor 1',
  SELLER_CITY: 'Matrix',
  SELLER_POSTAL_CODE: '00000',
  SELLER_COUNTRY: 'DE',
  SELLER_EMAIL: 'seller@example.com',
  SALES_NOTIFY_EMAIL: 'sales@example.com',
  CONTACT_FROM_EMAIL: 'contact@example.com',
  ALERTS_FROM_EMAIL: 'alerts@example.com',
  CONTACT_NOTIFY_EMAIL: 'contact-notify@example.com',
  ALERTS_NOTIFY_EMAIL: 'alerts-notify@example.com',
};

/** The secrets the env parse refuses to run without; the first case asserts envSchema agrees, so a drift fails there. */
const REQUIRED = [
  'ACCOUNT_ED25519_PUBLIC_KEY',
  'ACCOUNT_JWT_SECRET',
  'ACCOUNT_SERVER_API_KEY',
  'ACCOUNT_X25519_PRIVATE_KEY',
  'ACCOUNT_X25519_PUBLIC_KEY',
] as const;

/** Production: the names set_account_worker_secrets pushes (the store's suffixed sources resolved), plus the REPORT pair (FR12). The forensics bucket and region are [vars] there. */
const PRODUCTION_SECRETS = Object.keys(DUMMY).filter(
  (k) => k !== 'ACCOUNT_FORENSICS_S3_BUCKET' && k !== 'ACCOUNT_FORENSICS_S3_REGION'
);
/** Bench: deploy_bench's `wrangler secret bulk` body, which pushes the forensics bucket and region beside the triple (.ci/rediacc_ci/ops/deploy_bench.py secrets_payload). */
const BENCH_SECRETS = Object.keys(DUMMY);
/** Preview: set_preview_worker_secrets, the five required, SES, Turnstile and ROOT_EMAIL. */
const PREVIEW_SECRETS = [
  ...REQUIRED,
  'AWS_SES_ACCESS_KEY_ID',
  'AWS_SES_SECRET_ACCESS_KEY',
  'AWS_SES_REGION',
  'AWS_SES_FROM',
  'AWS_SES_CONFIGURATION_SET',
  'CLOUDFLARE_TURNSTILE_SECRET_KEY',
  'ROOT_EMAIL',
];

/**
 * The all-or-none secret groups, varied over every non-empty strict subset of the members a config carries as secrets.
 * Forensics: private/account/src/services/forensics-store.ts forensicsStoreFromEnv. SES: the half-configured transport
 * refusal in private/account/src/services/email.service.ts. REPORT pair: the envSchema rule in
 * private/account/src/types/env.ts. Backup S3: BACKUP_S3_REQUIRED_KEYS in private/account/src/services/backup-chunk-store.ts.
 */
const GROUPS: Record<string, readonly string[]> = {
  forensics: [
    'ACCOUNT_FORENSICS_S3_ENDPOINT',
    'ACCOUNT_FORENSICS_S3_ACCESS_KEY_ID',
    'ACCOUNT_FORENSICS_S3_SECRET_ACCESS_KEY',
    'ACCOUNT_FORENSICS_S3_BUCKET',
    'ACCOUNT_FORENSICS_S3_REGION',
  ],
  ses: ['AWS_SES_ACCESS_KEY_ID', 'AWS_SES_SECRET_ACCESS_KEY'],
  report: ['REPORT_ED25519_PRIVATE_KEY', 'REPORT_ED25519_PUBLIC_KEY'],
  backupS3: [
    'ACCOUNT_BACKUP_S3_ENDPOINT',
    'ACCOUNT_BACKUP_S3_BUCKET',
    'ACCOUNT_BACKUP_S3_ACCESS_KEY_ID',
    'ACCOUNT_BACKUP_S3_SECRET_ACCESS_KEY',
  ],
};

interface ParsedConfig {
  vars: Record<string, string>;
  bindings: Record<string, string[]>;
}

function readConfigs(): Record<string, ParsedConfig> {
  const stdout = execFileSync('python3', [PARITY_GATE, '--dump-json'], {
    cwd: REPO,
    encoding: 'utf-8',
  });
  return JSON.parse(stdout) as Record<string, ParsedConfig>;
}

type Sqlite = ReturnType<typeof createTestDb>['sqliteDb'];

/** A D1Database stand-in over a better-sqlite3 handle (the shape of private/account/tests/integration/executor-issuer.test.ts). */
function d1Over(sqlite: Sqlite) {
  return {
    prepare(query: string) {
      let params: unknown[] = [];
      const statement = {
        bind(...values: unknown[]) {
          params = values;
          return statement;
        },
        all() {
          const prepared = sqlite.prepare(query);
          if (prepared.reader)
            return Promise.resolve({ results: prepared.all(...params), success: true, meta: {} });
          const info = prepared.run(...params);
          return Promise.resolve({ results: [], success: true, meta: { changes: info.changes } });
        },
        raw() {
          const prepared = sqlite.prepare(query);
          if (prepared.reader) return Promise.resolve(prepared.raw(true).all(...params));
          prepared.run(...params);
          return Promise.resolve([]);
        },
        first() {
          return Promise.resolve(sqlite.prepare(query).get(...params) ?? null);
        },
        run() {
          return statement.all();
        },
      };
      return statement;
    },
    batch() {
      return Promise.reject(new Error('the boot matrix routes issue no D1 batch'));
    },
  };
}

/** A function answering `value`, the shape of an async binding method. */
const resolves =
  <T>(value: T) =>
  () =>
    Promise.resolve(value);
const stubResponse = () => Promise.resolve(new Response('boot-matrix stub', { status: 503 }));

/**
 * An inert stand-in per binding kind the parity dump reports. A service binding with an entrypoint is an RPC stub
 * the env parse admits by the method it carries (isGrantRevokerBinding: `revoke`); the signer is the
 * integration-test signer.
 */
const BINDING_STUBS: Record<string, (name: string, db: unknown) => unknown> = {
  d1: (_name, db) => db,
  r2: () => ({
    get: resolves(null),
    head: resolves(null),
    put: resolves(null),
    delete: resolves(undefined),
    list: resolves({ objects: [], truncated: false, delimitedPrefixes: [] }),
  }),
  services: (name) =>
    name === 'LICENSE_SIGNER'
      ? testSignerBinding()
      : { fetch: stubResponse, revoke: resolves(undefined) },
  queues: () => ({ send: resolves(undefined) }),
  durable: () => ({ idFromName: () => ({}), get: () => ({ fetch: stubResponse }) }),
  analytics: () => ({ writeDataPoint: () => undefined }),
  ratelimits: () => ({ limit: resolves({ success: true }) }),
  kv: () => ({ get: resolves(null), put: resolves(undefined), delete: resolves(undefined) }),
  assets: () => ({ fetch: () => Promise.resolve(new Response('asset')) }),
};

/** The stand-ins for every binding the config declares, so the env carries every name a deployed Worker has. */
function bindingsFor(config: ParsedConfig, db: unknown): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [kind, names] of Object.entries(config.bindings)) {
    const stub = BINDING_STUBS[kind];
    if (!stub)
      throw new Error(`the parity dump reports a binding kind with no stand-in here: ${kind}`);
    for (const name of names) out[name] = stub(name, db);
  }
  return out;
}

interface Case {
  config: string;
  label: string;
  env: Record<string, unknown>;
  /** The required-only and every-secret cases must be served: a refusal there is a finding. */
  mustServe: boolean;
}

/** Every non-empty strict subset of `keys`. */
function strictSubsets(keys: readonly string[]): string[][] {
  const out: string[][] = [];
  for (let mask = 1; mask < (1 << keys.length) - 1; mask++)
    out.push(keys.filter((_, i) => mask & (1 << i)));
  return out;
}

function secretsOf(config: string): string[] {
  if (config === PREVIEW) return PREVIEW_SECRETS;
  return BENCH.includes(config) ? BENCH_SECRETS : PRODUCTION_SECRETS;
}

function pick(keys: readonly string[]): Record<string, string> {
  return Object.fromEntries(keys.map((k) => [k, DUMMY[k] as string]));
}

function buildCases(configs: Record<string, ParsedConfig>, db: unknown): Case[] {
  const cases: Case[] = [];
  for (const name of CONFIGS) {
    const config = configs[name] as ParsedConfig;
    const base = { ...config.vars, ...bindingsFor(config, db) };
    const secrets = secretsOf(name);
    cases.push({ config: name, label: 'every secret absent', env: { ...base }, mustServe: false });
    cases.push({
      config: name,
      label: 'required secrets only',
      env: { ...base, ...pick(REQUIRED) },
      mustServe: true,
    });
    cases.push({
      config: name,
      label: 'every secret present',
      env: { ...base, ...pick(secrets) },
      mustServe: true,
    });
    for (const [group, all] of Object.entries(GROUPS)) {
      // A member the config carries as a [vars] key is fixed by the config, so only the secret members vary.
      const members = all.filter((k) => secrets.includes(k) && !(k in config.vars));
      if (members.length < 2) continue;
      for (const subset of strictSubsets(members))
        cases.push({
          config: name,
          label: `${group} subset {${subset.join(', ')}}`,
          env: { ...base, ...pick(REQUIRED), ...pick(subset) },
          mustServe: false,
        });
    }
  }
  // One isolate per case. The account app caches its services per isolate under an envHash of a few keys (private/account/src/app.ts, `cached`), so two cases that differ only in the SES pair would share the services the first one built, and the second would be judged on the first one's config. ACCOUNT_JWT_SECRET is in that hash, so a value unique per case forces the service build every deployed isolate runs on its first request.
  cases.forEach((c, i) => {
    if ('ACCOUNT_JWT_SECRET' in c.env)
      c.env.ACCOUNT_JWT_SECRET = `${DUMMY.ACCOUNT_JWT_SECRET}-case-${i}`;
  });
  return cases;
}

/** The keys the deployed env parse refuses for `env` (the parse every request and cron runs), or null when admitted. */
function bootRefusal(env: Record<string, unknown>): string[] | null {
  try {
    requireSignerOnly(pinDeployedEnv(parseEnv(env)));
    return null;
  } catch (error) {
    if (error instanceof EnvConfigError) return error.keys;
    throw error;
  }
}

const ctx = { waitUntil: () => undefined, passThroughOnException: () => undefined } as never;

/** Every route's answer that differs from the status it must give, as a finding line. */
async function wrongAnswers(env: Record<string, unknown>, where: string): Promise<string[]> {
  const wrong: string[] = [];
  for (const [path, want] of ROUTES) {
    const res = await worker.fetch(
      new Request(`https://boot-matrix.example${path}`),
      env as never,
      ctx
    );
    const body = (await res.text()).slice(0, 200);
    if (res.status !== want)
      wrong.push(
        `${where}: ${path} answered ${res.status}, expected ${want}; body ${JSON.stringify(body)}`
      );
  }
  return wrong;
}

interface Verdict {
  refusal: string | null;
  findings: string[];
}

/** One case: a boot refusal (a finding only where the case must be served), or the three routes judged. */
async function judge(c: Case): Promise<Verdict> {
  const where = `${c.config} [${c.label}]`;
  const refused = bootRefusal(c.env);
  if (refused) {
    const keys = refused.join(', ');
    return {
      refusal: `  BOOT REFUSAL ${where}: the env parse refuses ${keys}`,
      findings: c.mustServe
        ? [`${where}: the env parse refuses ${keys}; this case must be served`]
        : [],
    };
  }
  return { refusal: null, findings: await wrongAnswers(c.env, where) };
}

/** The matrix test's own budget: every case boots the app and answers three routes in series after a python config dump, about 1.3 s on an idle host, so vitest's 5 s default timed it out under a loaded ci:quick (2026-12-16, 16 cores shared by the whole gate run). */
const MATRIX_TIMEOUT_MS = 120_000;

const summary: string[] = [];

afterAll(() => {
  if (summary.length > 0) process.stderr.write(`${summary.join('\n')}\n`);
});

describe('account boot matrix', () => {
  it('names only envSchema fields, and REQUIRED is exactly what the env parse requires', () => {
    const fields = new Set(Object.keys(envSchema.shape));
    const stripped = Object.keys(DUMMY).filter((k) => !fields.has(k));
    expect(stripped, 'a name the env parse strips would vary nothing').toEqual([]);
    const result = envSchema.safeParse({});
    const required = result.success
      ? []
      : [...new Set(result.error.issues.map((i) => String(i.path[0])))].sort((a, b) =>
          a.localeCompare(b)
        );
    expect(required).toEqual([...REQUIRED].sort((a, b) => a.localeCompare(b)));
  });

  it(
    'serves health 200, portal/me 401 and telemetry/config 200 in every admitted case, never a request-time 500',
    async () => {
      const configs = readConfigs();
      expect(
        CONFIGS.filter((c) => !(c in configs)),
        'a config the parity dump lacks: the matrix is not seeing the tree'
      ).toEqual([]);
      const { sqliteDb } = createTestDb();
      const cases = buildCases(configs, d1Over(sqliteDb));
      expect(cases.length, 'zero cases: a green here would mean nothing').toBeGreaterThan(0);

      const findings: string[] = [];
      const refusals: string[] = [];
      let served = 0;
      for (const c of cases) {
        const verdict = await judge(c);
        findings.push(...verdict.findings);
        if (verdict.refusal) refusals.push(verdict.refusal);
        else if (verdict.findings.length === 0) served++;
      }

      summary.push(
        `account boot matrix: ${cases.length} cases over ${CONFIGS.length} configs, ${ROUTES.length} routes each; ${served} served, ${refusals.length} boot refusal(s), ${findings.length} finding(s)`,
        ...refusals,
        ...findings.map((f) => `  FINDING ${f}`)
      );
      expect(findings).toEqual([]);
      expect(served, 'no case was served: the matrix proved nothing').toBeGreaterThan(0);
    },
    MATRIX_TIMEOUT_MS
  );
});
