/**
 * What a connection with a limit on machines hears of the apps on its machine. The serve app, the limit check and the commands are the
 * real ones, the account server is a fake with real ciphertext, and the machine answers with one listing that has every section.
 * `shop` lives on the machine of the connection, `bank` on another one with a copy on this one, and `cellar` is in no config.
 */

import type { RdcConfig } from '@rediacc/shared/config-schema';
import type { ListResult } from '@rediacc/shared/renet-contract/data/list-types.generated';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { _resetAgentEnvironment } from '../../../utils/agent-environment.js';
import { writeStderr } from '../../core/request-context.js';
import { createEventLineReader } from '../../executor/job-client.js';
import { renderJobEvent } from '../../executor/job-remote.js';
import { createStdoutHandler } from '../../executor/renet-output.js';
import type { ExecuteOptions, ExecuteResult, RenetEvent } from '../../executor/types.js';
import { listingWithinLimits } from '../../machine/listing-within-limits.js';
import { type AgentGrantHandle, AgentGrantSessions } from '../agent-grant-session.js';
import { dispatchCommand, type PreparedCommand } from '../command-dispatch.js';
import { routeAgentPrincipals } from '../container-config.js';
import { serveCrypto } from '../crypto.js';
import type { ServeDeps } from '../deps.js';
import { cleanedError } from '../mcp-error-words.js';
import { authorize } from '../policy.js';
import { createServeApp } from '../server.js';
import { SessionStore } from '../sessions.js';
import { EXECUTOR_TOKEN, fakeAccount, makeGrant, ORG_ID } from './agent-grant-harness.js';

await vi.hoisted(async () => {
  const { mkdtempSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const scratch = mkdtempSync(`${tmpdir()}/rdc-mcp-answers-`);
  process.env.XDG_CONFIG_HOME = scratch;
  process.env.XDG_STATE_HOME = scratch;
  process.env.XDG_CACHE_HOME = scratch;
  process.env.REDIACC_TELEMETRY_DISABLED = '1';
});

const idOf = (n: number) => `${String(n).repeat(8)}-1111-4111-8111-${String(n).repeat(12)}`;
const SHOP = idOf(1);
const BANK = idOf(2);
const CELLAR = idOf(3);
const APPS = { shop: SHOP, bank: BANK, cellar: CELLAR };
const NETWORK = { shop: 2816, bank: 2880, cellar: 2944 };
type Name = keyof typeof APPS;
const JOB = {
  shop: 'j18b2c3d4e5f6a7b8-0000000a',
  bank: 'j18b2c3d4e5f6a7b8-0000000b',
  cellar: 'j18b2c3d4e5f6a7b8-0000000c',
};
const NAMES = Object.keys(APPS) as Name[];

const CONFIG = {
  schemaVersion: 3,
  id: 'cfg-o',
  version: 1,
  credentials: { ssh: { privateKey: 'KEY' } },
  resources: {
    machines: {
      m1: { ip: '10.9.9.9', user: 'u', port: 22, backupStrategies: ['nightly'] },
      m2: { ip: '10.9.9.8', user: 'u', port: 22 },
    },
    backupStrategies: {
      nightly: { schedule: '0 3 * * *', enabled: true, destinations: [{ storage: 's' }] },
    },
    repositories: {
      shop: {
        ...{ grand: 'latest', placement: { machine: 'm1' } },
        tags: { latest: { repositoryGuid: SHOP } },
      },
      bank: {
        ...{ grand: 'latest', placement: { machine: 'm2' } },
        tags: { latest: { repositoryGuid: BANK } },
      },
    },
  },
  state: {
    repos: {
      shop: { latest: { networkId: NETWORK.shop } },
      bank: { latest: { networkId: NETWORK.bank } },
    },
  },
  encryption: { mode: 'plaintext' },
} as unknown as RdcConfig;

const AT = '2026-12-26T03:00:00Z';
const each = <T>(row: (name: Name, id: string) => T): T[] =>
  NAMES.map((name) => row(name, APPS[name]));

/** What `renet list all` answers, with a word that names the app in every text that a machine can write about it. */
const LISTING = {
  block_devices: [],
  system: { hostname: 'h', datastore: {}, disk: {}, memory: {} },
  repositories: each((name, id) => ({
    ...{ name: id, repo_name: name, network_id: NETWORK[name], mounted: true, accessible: true },
    ...{ docker_running: true, containers_running: true, container_count: 1, service_count: 1 },
    ...{ size: 1, size_human: '1 B', modified: 1, modified_human: 'now', volume_status: 'ok' },
    ...{ start_error: `${name}-start`, start_failures: 3, record_error: `${name}-record` },
    ...{ lineage: 'unproven', is_fork: true, grand_guid: id },
    ...{ external_volumes: 1, external_volume_names: [`${name}-volume`], total_volumes: 1 },
    ...{ image_path: `/r/${id}`, mount_path: `/m/${id}`, egress: `${name}-egress` },
  })),
  containers: {
    ...{ running_count: 3, stopped_count: 0, total_count: 3 },
    containers: each((name, id) => ({
      ...{ id: `c-${id}`, name: `${name}-web`, repository: id, state: 'running', status: 'Up' },
      ...{ image: `${name}-image`, command: `${name}-command`, created: AT, ports: '' },
      labels: { 'traefik.rule': `Host(${name}.example.com)` },
      ...{ mounts: `/${name}-data`, networks: `${name}-net`, port_mappings: [] },
      health: {
        ...{ status: 'unhealthy', failing_streak: 9 },
        log: [{ start: AT, end: AT, output: `${name}-log` }],
      },
    })),
  },
  services: {
    ...{ active_count: 3, failed_count: 0, total_count: 3 },
    services: each((name, id) => ({
      ...{ name: `${name}-unit`, service_name: `${name}-unit.service`, repository: id },
      ...{ description: `${name}-text`, active_state: 'active', sub_state: 'running' },
      ...{ load_state: 'loaded', main_pid: 1, restart_count: 9 },
    })),
  },
  license_statuses: each((name, id) => ({
    ...{ repositoryGuid: id, installed: true, runtimeValid: false, status: 'expired' },
    message: `${name}-license`,
    blockedBackup: {
      ...{ at: AT, code: 'X', message: `${name}-blocked`, reason: 'expired' },
      ...{ repositoryGuid: id, source: 's' },
    },
    lastRenewal: { keyId: 'k', outcome: 'failed', message: `${name}-renewal`, repositoryGuid: id },
  })),
  storage_health: {
    repositories: each((name, id) => ({ guid: id, name, status: 'ok' })),
  },
  jobs: each((name, id) => ({
    ...{ job_id: JOB[name], attach: 'a', lock_class: 'repo', started_at: AT, state: 'failed' },
    ...{ repo_guid: id, command: `rdc repo up ${name}`, error: `${name}-error` },
    origin: { actor: `${name}-owner` },
  })),
  interrupted: each((name, id) => ({
    ...{ guid: id, repo_name: name, operation: 'merge', path: `/r/${id}` },
    ...{ text: `${name} was cut off`, command: `rdc repo up ${name}`, backups_skipped: [name] },
  })),
  all_repositories: {
    repositories: each((name, id) => ({ guid: id, kubernetes: false, repo_name: name })),
  },
  backup_coverage: {
    repos: each((name, id) => ({
      ...{ guid: id, name, age_days: 9, last_verify_status: 'failed', last_verify_at: AT },
      ...{ last_skip_reason: `${name}-skip`, last_skipped_at: AT },
    })),
    last_run: {
      ...{ at: AT, result: 'failed' },
      missed: Object.fromEntries(each((name, id) => [id, `${name}-missed`])),
    },
    last_runs: [
      {
        ...{ at: AT, datastore: '/d', result: 'failed', schedule: 'nightly' },
        missed: Object.fromEntries(each((name, id) => [id, `${name}-missed`])),
        not_running: Object.fromEntries(
          each((name, id) => [id, `${name}-down did not start again`])
        ),
      },
    ],
  },
  health_drift: {
    updated_at: AT,
    entries: each((name) => ({
      ...{ container: `${name}-web`, repo: name, network_id: String(NETWORK[name]) },
      ...{ failing_streak: 9, status: 'unhealthy', first_seen: AT, last_seen: AT },
    })),
  },
  certificates: {
    status: 'ok',
    delegated_names: each((name) => `_acme.${name}.example.com`),
    certificates: each((name) => ({
      ...{ main: `${name}.example.com`, sans: [`www.${name}.example.com`], not_after: AT },
      challenges: [{ name: `${name}.example.com`, unknown: true }],
    })),
  },
  transfers: {
    put_aside: each((name, id) => ({
      ...{ name: id, allocated: 1, datastore: '/d', from: `${name}-from`, path: `/a/${id}` },
      written: AT,
    })),
    push_refused: each((name, id) => ({
      ...{ name: id, datastore: '/d', from: `${name}-from`, last: AT, since: AT, why: 'busy' },
    })),
    sent_whole: each((_name, id) => ({
      ...{ name: id, allocated: 7, datastore: '/d', in_use: true, since: AT },
    })),
  },
} as unknown as ListResult;

/** What `renet repository health --all` answers. */
const HEALTH = {
  repositories: each((name, id) => ({
    ...{ guid: id, name, network_id: NETWORK[name], level: 'error', state: 'running' },
    ...{ detail: `${name}-detail`, error: `${name}-health` },
    files: [{ file: `${name}.sh`, exit: 1, level: 'error', detail: `${name}-output` }],
  })),
  never_started: [],
  left_disks: each((name, id) => ({
    ...{ guid: id, app: name, bytes: 1, path: `/r/${id}`, command: `rdc repo delete ${name}` },
  })),
  left_disks_text: each((name) => `the disk of ${name} is left`),
  containers_aside: each((name, id) => ({
    ...{ guid: id, app: name, bytes: 1 },
    containers: [{ name: `${name}-old`, as: `${name}-aside`, at: AT, bytes: 1 }],
  })),
  containers_aside_text: each((name) => `${name}: ${name}-aside lies aside`),
};

/** What `renet` answers for the backups that lie on the machine, and what the units of a schedule wrote. */
const STORED = { path: '/r', entries: each((_name, id) => ({ name: id, size: 1, modTime: AT })) };
const JOURNAL = each((name) => `${name}-journal is backed up`).join('\n');

const ANSWERS: Record<string, unknown> = {
  repository_list: LISTING.repositories,
  repository_health: HEALTH,
  backup_list: STORED,
  'backup-journal': JOURNAL,
};

type Scope = Parameters<typeof makeGrant>[0]['scope'];
let calls = 0;
/** The whole answer of one tool over a connection, and what ran for it. */
async function answerOf(
  tool: string,
  args: Record<string, unknown>,
  scope: Partial<NonNullable<Scope>>,
  listing: ListResult = LISTING,
  judge: NonNullable<ServeDeps['authorize']> = authorize
) {
  const grant = await makeGrant({
    ...{ grantId: 'g_1', configId: 'cfg-o', machine: 'm1', config: CONFIG },
    scope: { readOnly: false, ...scope },
  });
  const sessions = new AgentGrantSessions({
    ...{ accountUrl: 'https://account.test', executorToken: EXECUTOR_TOKEN, orgId: ORG_ID },
    fetchImpl: fakeAccount([grant]).fetch,
  });
  const ran: string[] = [];
  const execute = (options: ExecuteOptions): Promise<ExecuteResult> => {
    ran.push(`${options.functionName} on ${options.machineName}`);
    const isListing = options.functionName === 'list-all';
    const answer = isListing ? listing : (ANSWERS[options.functionName] ?? {});
    const stdout = typeof answer === 'string' ? answer : JSON.stringify(answer);
    return Promise.resolve({ success: true, exitCode: 0, durationMs: 1, stdout });
  };
  const app = createServeApp({
    mode: 'container',
    auth: {
      verify: () => Promise.reject(new Error('the call route takes no bearer')),
      canWriteAudit: () => Promise.resolve({ ok: true }),
    } as unknown as ServeDeps['auth'],
    sessions: new SessionStore(),
    crypto: serveCrypto,
    executor: { execute },
    loadConfig: routeAgentPrincipals(() => Promise.reject(new Error('no user')), sessions),
    agentGrants: sessions,
    authorize: judge,
    audit: () => Promise.resolve(),
  });
  const response = await app.request('/v1/mcp/call', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      ...{ grantId: grant.grantId, secret: grant.secret, tool, args },
      ...{ requestId: `req-${calls++}`, attachMs: 45_000 },
    }),
  });
  return { said: await response.text(), ran };
}

/** One command as the serve layer runs it, with what went out while it ran. */
async function dispatched(
  argv: string[],
  limits?: { machines: string[] },
  during: (options: ExecuteOptions) => void = () => undefined,
  result?: ExecuteResult
) {
  const live: RenetEvent[] = [];
  const outcome = await dispatchCommand({
    prepared: { argv } as PreparedCommand,
    config: structuredClone(CONFIG),
    onEvent: (event) => {
      live.push(event);
    },
    executor: {
      execute: (options) => {
        during(options);
        if (result) return Promise.resolve(result);
        const stdout = JSON.stringify(LISTING);
        return Promise.resolve({ success: true, exitCode: 0, durationMs: 1, stdout });
      },
    },
    ...(limits && { limits }),
  });
  return { outcome, live };
}

it('a service that no app can be told for is counted within limits, and named without', async () => {
  const unowned = {
    unowned_unit_names: ['bank-web'],
    unowned_units_text: ['look at bank-web'],
    exposure_text: 'the mark on /mnt/bank is lost',
    own_address6_text: 'no own address: /sys/bank',
  };
  ANSWERS.repository_health = { ...HEALTH, ...unowned };
  try {
    const limited = await answerOf('machine_health', { name: 'm1' }, { machines: ['m1'] });
    expect(limited.said).toMatch(/unowned_units\W+1\b/);
    expect(limited.said).not.toMatch(
      /bank-web|unowned_unit_names|unowned_units_text|exposure_text|own_address6_text/
    );
    const whole = await answerOf('machine_health', { name: 'm1' }, {});
    expect(whole.said).toMatch(/unowned_unit_names[^\]]*bank-web/);
    expect(whole.said).toMatch(/exposure_text/);
    expect(whole.said).toMatch(/own_address6_text/);
    expect(whole.said).not.toMatch(/mnt.bank|sys.bank/);
  } finally {
    ANSWERS.repository_health = HEALTH;
  }
});

it('containers that lie aside are named for the apps that are covered, and never in the words of the machine', async () => {
  const limited = await answerOf('machine_health', { name: 'm1' }, { machines: ['m1'] });
  expect(limited.said).toContain('shop-aside');
  expect(limited.said).not.toMatch(/bank-aside|bank-old|containers_aside_text/);
  const whole = await answerOf('machine_health', { name: 'm1' }, {});
  expect(whole.said).toContain('bank-aside');
  expect(whole.said).not.toContain('containers_aside_text');
});

it('what the machine says of containers has each field for the apps that are covered, and none of its words', async () => {
  const notes = each((name, id) => ({
    ...{ guid: id, app: `old-${name}`, before_update: true },
    ...{ silent: `bank-lock is held for ${name}`, text: [`old-${name}: bank-lock`] },
  }));
  const jane = { app: 'jane', text: ['jane: bank-lock'] };
  ANSWERS.repository_health = { ...HEALTH, containers: [...notes, jane] };
  const read = async (scope: Parameters<typeof answerOf>[2]) => {
    const { said } = await answerOf('machine_health', { name: 'm1' }, scope);
    const { result } = JSON.parse(said) as { result: { content: { text: string }[] } };
    const { data } = JSON.parse(result.content[0].text) as { data: { containers: object[] } };
    return { said, containers: data.containers };
  };
  try {
    const limited = await read({ machines: ['m1'] });
    const silent = 'the reason is not given to this connection';
    expect(limited.containers).toEqual([{ guid: SHOP, app: 'shop', silent }]);
    expect(limited.said).not.toMatch(/bank-lock|old-|jane|before_update/);
    // Control: without a limit each of them is there, with the name of the config where it has one.
    const whole = await read({});
    expect(whole.containers).toMatchObject([
      { guid: SHOP, app: 'shop', before_update: true, silent: 'bank-lock is held for shop' },
      { guid: BANK, app: 'bank', silent: 'bank-lock is held for bank' },
      { guid: CELLAR, app: 'old-cellar', silent: 'bank-lock is held for cellar' },
      { app: 'jane' },
    ]);
  } finally {
    ANSWERS.repository_health = HEALTH;
  }
});

/** Every word of an answer that has the name of the app in it. */
const wordsOf = (said: string, name: Name): string[] =>
  [...new Set(said.match(new RegExp(`[\\w.-]*${name}[\\w.-]*`, 'g')))].sort((a, b) =>
    a.localeCompare(b)
  );

/** Why something of an app failed, and what the machine says of its health, is given to nobody with limits. */
const isReason = (word: string): boolean =>
  /-(start|record|health|missed|down|skip|license|blocked|renewal)\.?$/.test(word);

describe.each<[string, Record<string, string>]>([
  ['machine_status', { name: 'm1' }],
  ['machine_health', { name: 'm1' }],
  ['machine_containers', { name: 'm1' }],
  ['machine_repos', { name: 'm1' }],
  ['machine_services', { name: 'm1' }],
  ['repo_list', { machine: 'm1' }],
  ['backup_list', { machine: 'm1' }],
])('%s %j over a connection', (tool, args) => {
  let limited: Awaited<ReturnType<typeof answerOf>>;
  let whole: Awaited<ReturnType<typeof answerOf>>;
  beforeAll(async () => {
    limited = await answerOf(tool, args, { machines: ['m1'] });
    whole = await answerOf(tool, args, {});
  });

  it('names the app that lives on the machine of the connection as it does without a limit', () => {
    const heard = wordsOf(whole.said, 'shop').filter((word) => !isReason(word));
    expect(wordsOf(limited.said, 'shop')).toEqual(heard);
    expect(wordsOf(limited.said, 'shop')).toContain('shop');
  });

  it('asks no machine outside of the limit', () => {
    expect(limited.ran.filter((one) => !one.endsWith(' on m1'))).toEqual([]);
  });

  it('gives every other app by its id alone', () => {
    for (const other of ['bank', 'cellar'] as const) {
      expect(wordsOf(limited.said, other)).toEqual([]);
      expect(limited.said).toContain(APPS[other]);
    }
    // The id, and neither a word in its place nor whether the config has the app.
    expect(limited.said).not.toMatch(/another app|not in the config/);
    // Control: without a limit each text about it is in the answer.
    const ofShop = wordsOf(whole.said, 'shop').map((word) => word.replaceAll('shop', 'bank'));
    expect(wordsOf(whole.said, 'bank')).toEqual(ofShop.sort((a, b) => a.localeCompare(b)));
  });
});

describe('machine_health over a connection with a limit on the machine', () => {
  it('judges the machine as it does without a limit', async () => {
    const [limited, whole] = await Promise.all(
      [{ machines: ['m1'] }, {}].map(async (scope) => {
        const { said } = await answerOf('machine_health', { name: 'm1' }, scope);
        const { result } = JSON.parse(said) as { result: { content: { text: string }[] } };
        const { data } = JSON.parse(result.content[0].text) as { data: Record<string, unknown> };
        const { details, exitCode, issues } = data;
        return { details, exitCode, issues: issues as string[] };
      })
    );
    expect([limited.exitCode, limited.details]).toEqual([whole.exitCode, whole.details]);
    expect(whole).toMatchObject({ details: { licenses: { total: 2, untracked: 1 } } });
    // Each app outside whose last start failed has a sentence of its own without a limit, and here both are one with their number.
    expect(limited.issues).toHaveLength(whole.issues.length - 1);
    const ofOthers = limited.issues.filter((text) =>
      text.includes('does not cover did not end well')
    );
    expect(ofOthers).toEqual([expect.stringContaining('The last start of 2 app(s)')]);
    for (const one of ['bank', 'cellar', BANK, CELLAR]) expect(ofOthers[0]).not.toContain(one);
  });
});

describe('the health of an app over a connection with a limit on the machine', () => {
  it('has what its own check printed, without the name of an app outside, and not what the machine says', async () => {
    const detail = 'shop-check cannot reach bank at /srv/db';
    const files = [{ file: 'shop.sh', exit: 1, level: 'error', detail }];
    const row = { guid: SHOP, name: 'shop', network_id: NETWORK.shop, level: 'error' };
    ANSWERS.repository_health = {
      repositories: [{ ...row, detail, files, error: 'its last start failed (bank holds /srv/x)' }],
    };
    try {
      const args = { name: 'm1' };
      const whole = await answerOf('machine_health', args, {});
      expect(whole.said).toContain(detail);
      expect(whole.said).toContain('bank holds /srv/x');
      const limited = await answerOf('machine_health', args, { machines: ['m1'] });
      expect(limited.said.split('shop-check cannot reach another app at /srv/db')).toHaveLength(3);
      expect(limited.said).toContain('shop needs a look (repo.health.error): the reason is not');
      expect(wordsOf(limited.said, 'bank')).toEqual([]);
      expect(limited.said).not.toContain('/srv/x');
    } finally {
      ANSWERS.repository_health = HEALTH;
    }
  });
});

describe('an app of the connection in the last backup run', () => {
  const NOT_GIVEN = 'the reason is not given to this connection';
  const RUN = `The last run of the backup schedule nightly (${AT})`;
  const missed = 'made no backup of shop: ';
  const down = `${RUN}: shop did not run again at its end: `;

  it('that has no backup: the run, its time and the app are said, and not why', async () => {
    const limited = await answerOf('machine_health', { name: 'm1' }, { machines: ['m1'] });
    expect(limited.said).toContain(`${RUN} ${missed}${NOT_GIVEN}`);
    expect(limited.said).not.toContain('shop-missed');
    const whole = await answerOf('machine_health', { name: 'm1' }, {});
    expect(whole.said).toContain(`${RUN} ${missed}shop-missed`);
  });

  it('that did not start again: the run, its time and the app are said, and not why', async () => {
    const limited = await answerOf('machine_health', { name: 'm1' }, { machines: ['m1'] });
    expect(limited.said).toContain(`${down}${NOT_GIVEN}`);
    expect(limited.said).not.toContain('shop-down');
    const whole = await answerOf('machine_health', { name: 'm1' }, {});
    expect(whole.said).toContain(`${RUN}: shop-down did not start again`);
  });

  it('has neither reason in the status of the machine', async () => {
    const limited = await answerOf('machine_status', { name: 'm1' }, { machines: ['m1'] });
    expect(limited.said).toContain(NOT_GIVEN);
    expect(limited.said).not.toMatch(/shop-(missed|down)/);
    const whole = await answerOf('machine_status', { name: 'm1' }, {});
    expect(whole.said).toMatch(/shop-missed/);
    expect(whole.said).toMatch(/shop-down/);
  });
});

describe('a backup run that did not come to its end', () => {
  const REASON = 'the copy of bank found no room';
  const runs = { last_runs: [{ at: AT, datastore: '/d', result: 'failed', reason: REASON }] };
  const listing = {
    ...LISTING,
    backup_coverage: { ...LISTING.backup_coverage, ...runs },
  } as ListResult;
  const own = (rows: object[] | null | undefined) => rows?.slice(0, 1);
  const onlyShop = {
    ...{ ...listing, repositories: own(LISTING.repositories) },
    backup_coverage: { repos: own(LISTING.backup_coverage?.repos), ...runs },
  } as unknown as ListResult;

  it.each(['machine_health', 'machine_status'])(
    '%s says why to no connection with limits, and to every other one',
    async (tool) => {
      const ask = (scope: Partial<NonNullable<Scope>>, all: ListResult) =>
        answerOf(tool, { name: 'm1' }, scope, all).then(({ said }) => said);
      const limited = await ask({ machines: ['m1'] }, listing);
      expect(limited).not.toContain(REASON);
      expect(limited).toContain('the reason is not given to this connection');
      // One that covers every app of the machine is one with limits too.
      expect(await ask({ machines: ['m1'] }, onlyShop)).not.toContain(REASON);
      expect(await ask({}, listing)).toContain(REASON);
    }
  );
});

describe('a field that a newer renet adds', () => {
  const LATER = 'later';
  const OWN = new RegExp(`shop|${SHOP}`);
  /** Every section of a listing, each with a field that no type has: in the section, in its runs and in each row of another app. */
  const isRow = (one: unknown): one is object => typeof one === 'object' && one !== null;
  const rowsOf = (rows: unknown[], at: string) =>
    rows.map((row, n) =>
      isRow(row) && !OWN.test(JSON.stringify(row)) ? { ...row, [LATER]: `${at}-${n}` } : row
    );
  const sectionOf = (key: string, section: object) =>
    Array.isArray(section)
      ? rowsOf(section, key)
      : {
          ...Object.fromEntries(
            Object.entries(section).map(([field, value]) => [
              field,
              Array.isArray(value) ? rowsOf(value, `${key}.${field}`) : value,
            ])
          ),
          [LATER]: key,
        };
  const all = {
    ...LISTING,
    block_devices: [{ name: 'sda' }],
    datastore_problems: [{ datastore: '/d', problem: 'full' }],
    network: { interfaces: [] },
    stale_processes: { status: 'ok', processes: [{ exe: '/usr/bin/renet', pid: 1, unit: '-' }] },
    system_containers: { containers: [{ id: 'c', name: 'proxy' }] },
    backup_coverage: {
      ...LISTING.backup_coverage,
      last_run: { at: AT, result: 'failed', [LATER]: 'last_run' },
      last_runs: [{ at: AT, datastore: '/d', result: 'failed' }],
    },
  };
  const newer = {
    ...Object.fromEntries(
      Object.entries<unknown>(all).map(([key, value]) => [key, sectionOf(key, value as object)])
    ),
    [LATER]: { [LATER]: 'section' },
  } as unknown as ListResult;

  const givenTo = async (limits?: { machines: string[] }) => {
    let given: ListResult | undefined;
    await dispatched(['machine', 'status', 'm1'], limits, () => {
      given = listingWithinLimits(newer);
    });
    return given ?? expect.fail('the machine was not asked');
  };

  it('hears that no site answers without an address or the log of the router, and so does an AI without limits', async () => {
    const text = 'does not listen on 443. Its log ends with: listen tcp [2001:db8::1]:443, run x';
    const listing = { ...LISTING, router_not_serving_text: text } as unknown as ListResult;
    const said = (one: ListResult | undefined) =>
      (one as unknown as Record<string, string>).router_not_serving_text;
    // A command can ask the machine more than once, and each time it hears the same.
    const heard = async (limits?: { machines: string[] }) => {
      let given: ListResult | undefined;
      await dispatched(['machine', 'status', 'm1'], limits, () => {
        given = listingWithinLimits(listing);
      });
      return given;
    };
    const limited = said(await heard({ machines: ['m1'] }));
    expect(limited).toContain('no site of this machine answers');
    expect(limited).not.toMatch(/2001|log|run x/);
    expect(await heard()).toBe(listing);
    vi.stubEnv('REDIACC_AGENT', '1');
    _resetAgentEnvironment();
    try {
      expect(listingWithinLimits(listing)).toEqual({
        ...listing,
        router_not_serving_text: limited,
      });
    } finally {
      vi.unstubAllEnvs();
      _resetAgentEnvironment();
    }
  });

  const OTHER = 'rediacc-bank.service at 203.0.113.9 in /srv/bank, 7 of them';
  it.each([
    {
      ...{ section: 'docker_wait', says: 'waits for its start' },
      value: { unit: 'docker.service', waits_for: [OTHER], since: AT, text: OTHER },
      fields: ['since', 'text', 'unit', 'waits_for'],
    },
    {
      ...{ section: 'docker_bridge', says: 'default network' },
      value: { interface: 'docker0', live_restore: false, running: 7, text: OTHER, apps: [OTHER] },
      fields: ['interface', 'live_restore', 'text'],
    },
    {
      ...{ section: 'router_not_serving_text', says: 'no site of this machine answers' },
      value: OTHER,
      fields: undefined,
    },
  ])(
    'hears of $section in one sentence, without another app, an address, a path or a number',
    async (one) => {
      const listing = { ...LISTING, [one.section]: one.value } as unknown as ListResult;
      let given: unknown;
      await dispatched(['machine', 'status', 'm1'], { machines: ['m1'] }, () => {
        given = (listingWithinLimits(listing) as unknown as Record<string, unknown>)[one.section];
      });
      const said = JSON.stringify(given).replace(AT, '');
      expect(said).toContain(one.says);
      expect(said).not.toMatch(/bank|203\.0|\/srv|7/);
      if (one.fields) expect(new Set(Object.keys(given as object))).toEqual(new Set(one.fields));
    }
  );

  it('is in no section, no run and no row of another app for a connection with limits', async () => {
    const given = await givenTo({ machines: ['m1'] });
    expect(JSON.stringify(given)).not.toContain(`"${LATER}"`);
    // Every section is still there, and what is listed of it as well.
    expect(new Set(Object.keys(given))).toEqual(new Set(Object.keys(all)));
    expect(given.system).toMatchObject({ hostname: 'h' });
    expect(given.system_containers).toEqual(all.system_containers);
    expect(given.stale_processes).toEqual(all.stale_processes);
    expect(given.transfers?.sent_whole).toEqual(LISTING.transfers?.sent_whole);
  });

  it('why an app could not be read, did not start or has no record is said to no connection with limits, of no app', async () => {
    const reason = 'the record of another app at /d/x is cut';
    const unread = {
      ...LISTING,
      repositories: LISTING.repositories.map((row) => ({
        ...row,
        look_error: reason,
      })),
    };
    const every = LISTING.all_repositories?.repositories.map((row) => ({
      ...row,
      look_error: reason,
    }));
    const listing = {
      ...unread,
      all_repositories: { repositories: every },
    } as unknown as ListResult;
    let given: unknown;
    await dispatched(['machine', 'status', 'm1'], { machines: ['m1'] }, () => {
      given = listingWithinLimits(listing);
    });
    const { repositories, all_repositories: all } = given as {
      repositories: { look_error?: string }[];
      all_repositories: { repositories: { look_error?: string }[] };
    };
    for (const rows of [repositories, all.repositories]) {
      expect(rows).toHaveLength(Object.keys(APPS).length);
      for (const row of rows)
        expect(row.look_error).toMatch(/^this app could not be read; .*machine health$/);
    }
    // The one that it covers: that its start failed, and how often, stays.
    const own = repositories.find((row) => (row as { name?: string }).name === SHOP);
    const why = expect.stringMatching(
      /^the reason is not given to this connection; .*machine status$/
    );
    expect(own).toMatchObject({ start_failures: 3, start_error: why, record_error: why });
    expect(JSON.stringify(given)).not.toMatch(/\/d\/x|shop-start|shop-record/);
    // Control: without limits it is whole.
    await dispatched(['machine', 'status', 'm1'], undefined, () => {
      given = listingWithinLimits(listing);
    });
    expect(given).toEqual(listing);
  });
  it('stays without limits', async () => {
    expect(await givenTo()).toEqual(newer);
  });
});

describe('an option that is for a person', () => {
  it.each(['purge-backups', 'purge_backups'])(
    '%s is refused in a call of an assistant before a machine is asked',
    async (option) => {
      const { said, ran } = await answerOf('repo_delete', { ref: 'shop', [option]: true }, {});
      expect(said).toMatch(
        /no purge.backups field|Policy does not allow|Only a person may delete the cloud backups/
      );
      expect(ran).toEqual([]);
    }
  );
});

describe('what a machine writes while a command runs', () => {
  const LINES = {
    bank: ['bank is slow', '/srv/bank-data is full', 'Host(www.bank.example.com)', 'on m2:22'],
    shop: ['shop is slow', '/srv/shop-data is full', `${BANK} is slow`, 'the banker is on m1'],
  };
  const write = [...LINES.bank, ...LINES.shop];
  const events = (['log', 'step_failed'] as const).flatMap((type) =>
    write.map((text) => ({ type, name: 'mount', msg: text, detail: text, data: { path: text } }))
  );
  const during = (options: ExecuteOptions) => {
    for (const event of events) options.onEvent?.(event as RenetEvent);
    writeStderr(write.join('\n'));
  };
  const status = ['machine', 'status', 'm1'];

  it('has no name from outside of the limits, in no live event and in no line', async () => {
    const { outcome, live } = await dispatched(status, { machines: ['m1'] }, during);
    for (const said of [JSON.stringify(live), outcome.stderr]) {
      expect(said).not.toMatch(/\bbank\b|\bm2\b/);
      for (const line of LINES.shop) expect(said).toContain(line);
      expect(said).toContain('another app is slow');
    }
    expect(live).toHaveLength(events.length);
  });

  it('stays as it is without limits', async () => {
    const { outcome, live } = await dispatched(status, undefined, during);
    for (const line of write) {
      expect(JSON.stringify(live)).toContain(line);
      expect(outcome.stderr).toContain(line);
    }
  });

  /** What each way out of a command says: its own stdout, and the words of its last machine call. */
  const words = async (argv: string[], limits?: { machines: string[] }) => {
    const text = `${write.join('\n')}\n`;
    const { outcome } = await dispatched(
      argv,
      limits,
      () => createEventLineReader(() => undefined)(Buffer.from(text)),
      {
        success: false,
        exitCode: 1,
        durationMs: 1,
        error: text,
        stdout: text,
        errorGuidance: 'Ask "bank".',
      }
    );
    return { own: outcome.stdout, error: outcome.result.error, last: outcome.result.stdout };
  };

  it('has none in a line that is no event, in an error and in the words of the last call', async () => {
    for (const said of Object.values(await words(status, { machines: ['m1'] }))) {
      expect(said).not.toMatch(/\bbank\b|\bm2\b/);
      for (const line of LINES.shop) expect(said).toContain(line);
    }
    // Control: a connection without limits.
    for (const said of Object.values(await words(status))) expect(said).toContain('bank is slow');
  });

  it('has none in what each reader of a machine prints by itself', async () => {
    const line = 'bank is slow, shop is slow';
    const readers = [
      () =>
        createStdoutHandler(
          {} as ExecuteOptions,
          { consume: () => undefined } as never
        )(Buffer.from(`${line}\n`)),
      () =>
        renderJobEvent({
          type: 'step_done',
          name: 'mount',
          duration_ms: 1,
          detail: line,
        } as RenetEvent),
    ];
    for (const read of readers) {
      const { outcome } = await dispatched([...status, '-o', 'table'], { machines: ['m1'] }, read);
      const all = outcome.stdout + outcome.stderr;
      expect(all).toContain('another app is slow, shop is slow');
      expect(all).not.toMatch(/\bbank\b/);
    }
  });

  it('keeps what a program writes for the call that asked for it', async () => {
    const { last } = await words(['repo', 'exec', 'shop', '-c', 'web', 'ls'], { machines: ['m1'] });
    expect(last).toContain('bank is slow');
  });
});

describe('backup_status over a connection', () => {
  const ask = { machine: 'm1', strategy: 'nightly' };

  it('with a limit on the machine reads no log of the schedule, and says so', async () => {
    const limited = await answerOf('backup_status', ask, { machines: ['m1'] });
    expect(limited.ran).toEqual(['backup-status on m1']);
    expect(limited.said).toContain('The log lines of the schedule are not given');
    expect((await answerOf('backup_status', ask, {})).ran).toEqual([
      'backup-status on m1',
      'backup-journal on m1',
    ]);
  });
});

describe('a failure that nobody foresaw', () => {
  const failing = () => {
    throw new TypeError('no way from shop@m1 to bank on m2');
  };
  const ask = (scope: Partial<NonNullable<Scope>>) =>
    answerOf('repo_status', { ref: 'shop' }, scope, LISTING, failing);

  it('of a check is told with the names inside of the limits alone', async () => {
    const { said, ran } = await ask({ machines: ['m1'] });
    expect(ran).toEqual([]);
    expect(said).toContain('no way from shop@m1 to another app on another machine');
    expect(said).not.toMatch(/\bbank\b|\bm2\b/);
  });

  it('of the call itself is told the same way', () => {
    const told = (scope: object) =>
      cleanedError(new TypeError('no way from shop@m1 to bank on m2'), {
        config: CONFIG,
        scope,
      } as unknown as AgentGrantHandle);
    const { name, message } = told({ readOnly: false, machines: ['m1'] });
    expect(`${name}: ${message}`).toBe(
      'TypeError: no way from shop@m1 to another app on another machine'
    );
    expect(told({ readOnly: false }).message).toBe('no way from shop@m1 to bank on m2');
  });

  it('is told as it is without limits', async () => {
    const { said } = await ask({});
    expect(said).toContain('no way from shop@m1 to bank on m2');
  });
});
