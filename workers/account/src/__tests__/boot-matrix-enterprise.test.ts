import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it, vi } from 'vitest';

/**
 * The enterprise boot matrix (agent/plans/PLAN-cloud-inventory.md box DI18, gate check:ci-account-boot-matrix).
 *
 * boot-matrix.test.ts drives the production entry under the six regional configs and the PR preview. A company Worker
 * is a seventh shape: workers/account/enterprise.template.toml rendered through the onboarding generator
 * (rediacc_ci.enterprise.configs.generate, via render_enterprise_config.py) for the fake company acme, carrying its own
 * [vars] (the forensics bucket among them, the 2026-11-28 incident's shape) and the secret set
 * rediacc_ci.enterprise.secrets pushes: no FREE_LICENSE_HMAC_KEY, no forensics triple, no SELLER_* values. This file
 * drives the same entry with every secret absent, with only the secrets the env parse requires, with the company's full
 * secret set, and with each strict subset of the all-or-none groups the company carries.
 *
 * Expected per admitted case: /account/api/v1/health 200, /account/api/v1/portal/me 401, /account/api/v1/telemetry/config
 * 200. A 500 at request time is a finding. A config the env parse refuses is a BOOT REFUSAL printed by name; the
 * required-only and full-set cases must be served. The summary line, written past vitest's console capture to stderr,
 * prints the case count.
 *
 * Control: the no-secrets case is the incident shape (bucket var present, forensics secrets absent). Re-introducing the
 * request-time throw of private/account/src/services/forensics-store.ts in a scratch copy turns it into a 500 finding.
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
const RENDER = fileURLToPath(new URL('./render_enterprise_config.py', import.meta.url));

const ROUTES: ReadonlyArray<readonly [string, number]> = [
  ['/account/api/v1/health', 200],
  ['/account/api/v1/portal/me', 401],
  ['/account/api/v1/telemetry/config', 200],
];

const TEST_ENV = getTestEnv();
/** A dummy value for every secret a company Worker can carry, valid for its envSchema field. */
const DUMMY: Record<string, string> = {
  ACCOUNT_ED25519_PUBLIC_KEY: TEST_ENV.ACCOUNT_ED25519_PUBLIC_KEY,
  ACCOUNT_X25519_PRIVATE_KEY: TEST_ENV.ACCOUNT_X25519_PRIVATE_KEY,
  ACCOUNT_X25519_PUBLIC_KEY: TEST_ENV.ACCOUNT_X25519_PUBLIC_KEY,
  ACCOUNT_SERVER_API_KEY: TEST_ENV.ACCOUNT_SERVER_API_KEY,
  ACCOUNT_JWT_SECRET: TEST_ENV.ACCOUNT_JWT_SECRET,
  ACCOUNT_CONFIG_SERVER_KEY: 'boot-matrix-config-server-key-of-32-chars',
  ACCOUNT_BACKUP_STORE_KEK: 'boot-matrix-backup-store-kek-of-32-chars!',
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
  OBS_OTLP_CREDENTIALS: '{"user":"boot-matrix","pass":"boot-matrix"}',
  OPS_HEALTH_INGEST_TOKEN: 'boot-matrix-ops-health-ingest-token',
};

const REQUIRED = [
  'ACCOUNT_ED25519_PUBLIC_KEY',
  'ACCOUNT_JWT_SECRET',
  'ACCOUNT_SERVER_API_KEY',
  'ACCOUNT_X25519_PRIVATE_KEY',
  'ACCOUNT_X25519_PUBLIC_KEY',
] as const;

/** The all-or-none groups a company carries as secrets (the forensics triple is absent by design, the bucket is a [vars] key). */
const GROUPS: Record<string, readonly string[]> = {
  ses: ['AWS_SES_ACCESS_KEY_ID', 'AWS_SES_SECRET_ACCESS_KEY'],
  backupS3: [
    'ACCOUNT_BACKUP_S3_ENDPOINT',
    'ACCOUNT_BACKUP_S3_BUCKET',
    'ACCOUNT_BACKUP_S3_ACCESS_KEY_ID',
    'ACCOUNT_BACKUP_S3_SECRET_ACCESS_KEY',
  ],
};

interface Rendered {
  config: { vars: Record<string, string>; bindings: Record<string, string[]> };
  secrets: string[];
}

function render(): Rendered {
  const stdout = execFileSync('python3', [RENDER], {
    cwd: REPO,
    encoding: 'utf-8',
    env: { ...process.env, PYTHONPATH: '.ci' },
  });
  return JSON.parse(stdout) as Rendered;
}

type Sqlite = ReturnType<typeof createTestDb>['sqliteDb'];

/** A D1Database stand-in over a better-sqlite3 handle (the shape boot-matrix.test.ts uses). */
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

const resolves =
  <T>(value: T) =>
  () =>
    Promise.resolve(value);
const stubResponse = () => Promise.resolve(new Response('boot-matrix stub', { status: 503 }));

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

function bindingsFor(config: Rendered['config'], db: unknown): Record<string, unknown> {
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
  label: string;
  env: Record<string, unknown>;
  mustServe: boolean;
}

function strictSubsets(keys: readonly string[]): string[][] {
  const out: string[][] = [];
  for (let mask = 1; mask < (1 << keys.length) - 1; mask++)
    out.push(keys.filter((_, i) => mask & (1 << i)));
  return out;
}

function pick(keys: readonly string[]): Record<string, string> {
  return Object.fromEntries(keys.map((k) => [k, DUMMY[k] as string]));
}

function buildCases(rendered: Rendered, db: unknown): Case[] {
  const base = { ...rendered.config.vars, ...bindingsFor(rendered.config, db) };
  const secrets = rendered.secrets.filter((k) => k in DUMMY);
  const cases: Case[] = [
    { label: 'every secret absent', env: { ...base }, mustServe: false },
    { label: 'required secrets only', env: { ...base, ...pick(REQUIRED) }, mustServe: true },
    { label: 'the company secret set', env: { ...base, ...pick(secrets) }, mustServe: true },
  ];
  for (const [group, all] of Object.entries(GROUPS)) {
    const members = all.filter((k) => secrets.includes(k) && !(k in rendered.config.vars));
    if (members.length < 2) continue;
    for (const subset of strictSubsets(members))
      cases.push({
        label: `${group} subset {${subset.join(', ')}}`,
        env: { ...base, ...pick(REQUIRED), ...pick(subset) },
        mustServe: false,
      });
  }
  // One isolate per case: the account app caches its services per isolate under an envHash that includes ACCOUNT_JWT_SECRET (see boot-matrix.test.ts).
  cases.forEach((c, i) => {
    if ('ACCOUNT_JWT_SECRET' in c.env)
      c.env.ACCOUNT_JWT_SECRET = `${DUMMY.ACCOUNT_JWT_SECRET}-ent-case-${i}`;
  });
  return cases;
}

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

async function wrongAnswers(env: Record<string, unknown>, where: string): Promise<string[]> {
  const wrong: string[] = [];
  for (const [path, want] of ROUTES) {
    const res = await worker.fetch(
      new Request(`https://acme.rediacc.cloud${path}`),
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

/** One case's outcome: a boot refusal (a finding too when the case must serve), or the wrong answers of a served boot. */
async function runCase(
  c: Case
): Promise<{ refusal?: string; findings: string[]; served: boolean }> {
  const where = `acme [${c.label}]`;
  const refused = bootRefusal(c.env);
  if (refused) {
    return {
      refusal: `  BOOT REFUSAL ${where}: the env parse refuses ${refused.join(', ')}`,
      findings: c.mustServe ? [`${where}: refused ${refused.join(', ')}; must be served`] : [],
      served: false,
    };
  }
  const wrong = await wrongAnswers(c.env, where);
  return { findings: wrong, served: wrong.length === 0 };
}

/** The matrix test's own budget: every case boots the app and answers three routes in series after a python config dump, about 1.3 s on an idle host, so vitest's 5 s default timed it out under a loaded ci:quick (2026-12-16, 16 cores shared by the whole gate run). */
const MATRIX_TIMEOUT_MS = 120_000;

const summary: string[] = [];

afterAll(() => {
  if (summary.length > 0) process.stderr.write(`${summary.join('\n')}\n`);
});

describe('account boot matrix, enterprise company config', () => {
  it('names only envSchema fields', () => {
    const fields = new Set(Object.keys(envSchema.shape));
    expect(Object.keys(DUMMY).filter((k) => !fields.has(k))).toEqual([]);
  });

  it('the rendered company config carries the forensics bucket and names the three secrets of its store', () => {
    const rendered = render();
    expect(rendered.config.vars.ACCOUNT_FORENSICS_S3_BUCKET).toMatch(/^forensics-/);
    expect(rendered.secrets.filter((k) => k.startsWith('ACCOUNT_FORENSICS_S3_'))).toEqual([
      'ACCOUNT_FORENSICS_S3_ENDPOINT',
      'ACCOUNT_FORENSICS_S3_ACCESS_KEY_ID',
      'ACCOUNT_FORENSICS_S3_SECRET_ACCESS_KEY',
    ]);
  });

  it(
    'serves health 200, portal/me 401 and telemetry/config 200 in every admitted case, never a request-time 500',
    async () => {
      const rendered = render();
      const { sqliteDb } = createTestDb();
      const cases = buildCases(rendered, d1Over(sqliteDb));
      expect(cases.length, 'zero cases: a green here would mean nothing').toBeGreaterThan(0);

      const findings: string[] = [];
      const refusals: string[] = [];
      let served = 0;
      for (const c of cases) {
        const result = await runCase(c);
        if (result.refusal) refusals.push(result.refusal);
        findings.push(...result.findings);
        if (result.served) served++;
      }

      summary.push(
        `account enterprise boot matrix: ${cases.length} cases, ${ROUTES.length} routes each; ${served} served, ${refusals.length} boot refusal(s), ${findings.length} finding(s)`,
        ...refusals,
        ...findings.map((f) => `  FINDING ${f}`)
      );
      expect(findings).toEqual([]);
      expect(served, 'no case was served: the matrix proved nothing').toBeGreaterThan(0);
    },
    MATRIX_TIMEOUT_MS
  );
});
