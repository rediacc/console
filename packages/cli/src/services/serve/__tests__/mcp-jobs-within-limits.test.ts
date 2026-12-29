/**
 * Which jobs of its machine a connection with a limit hears of: those of its own apps, and those that it started itself. The serve app,
 * the limit check and the commands are the real ones, the account server is a fake with real ciphertext, and the jobs lie in a list.
 * `shop` lives on the machine of the connection with the fork `shop:trial`, `bank` lives on another one, and `cellar` has no machine.
 * The original of `desk` is `desk:live`, and `desk:latest` is a fork of it.
 */

import type { RdcConfig } from '@rediacc/shared/config-schema';
import { listProxyTools } from '@rediacc/shared/mcp/registry';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ExecuteOptions, ExecuteResult } from '../../executor/types.js';
import { AgentGrantSessions } from '../agent-grant-session.js';
import { dispatchCommand, type PreparedCommand } from '../command-dispatch.js';
import { routeAgentPrincipals } from '../container-config.js';
import { serveCrypto } from '../crypto.js';
import type { ExecutorAuditEvent, ServeDeps } from '../deps.js';
import { JUDGES_ITS_JOBS } from '../mcp-call-scope.js';
import { authorize } from '../policy.js';
import { createServeApp } from '../server.js';
import { SessionStore } from '../sessions.js';
import { MAX_STARTED_JOBS, StartedJobs } from '../started-jobs.js';
import { EXECUTOR_TOKEN, fakeAccount, makeGrant, ORG_ID } from './agent-grant-harness.js';

await vi.hoisted(async () => {
  const { mkdtempSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const scratch = mkdtempSync(`${tmpdir()}/rdc-mcp-jobs-`);
  process.env.XDG_CONFIG_HOME = scratch;
  process.env.XDG_STATE_HOME = scratch;
  process.env.XDG_CACHE_HOME = scratch;
  process.env.REDIACC_TELEMETRY_DISABLED = '1';
  process.env.REDIACC_MCP_JOB_WAIT_INTERVAL_MS = '20';
});

interface Job {
  job_id: string;
  repo_guid?: string;
  error?: string;
  state: string;
}

const spool = vi.hoisted(() => ({
  jobs: [] as unknown[],
  done: [] as string[],
  contacted: [] as unknown[],
}));
vi.mock('../../executor/job-remote.js', async (original) => {
  const find = (id: string) => {
    const job = (spool.jobs as { job_id: string }[]).find((one) => one.job_id === id);
    // As renet says it (jobs.ReadStatus).
    return job
      ? Promise.resolve(job)
      : Promise.reject(new Error(`Failed to read the status of job ${id}: unknown job ${id}`));
  };
  return {
    ...(await original<object>()),
    connectForJobs: (machine: string) => {
      spool.contacted.push(machine);
      return Promise.resolve({ lease: { sftp: {}, release: () => undefined } });
    },
    listJobs: () => Promise.resolve(spool.jobs),
    readJobStatus: (_connection: unknown, _renet: string, id: string) => find(id),
    replayJobLogs: async (
      _connection: unknown,
      id: string,
      { onEvent }: { onEvent: (event: object) => void }
    ) => {
      await find(id);
      spool.done.push(`read ${id}`);
      onEvent({ type: 'output', msg: `what ${id} wrote` });
    },
    gcJobs: () => {
      spool.done.push('removed');
      return Promise.resolve({ count: 0, removed: [] });
    },
    cancelJob: (_connection: unknown, id: string) => {
      spool.done.push(`stopped ${id}`);
      return find(id);
    },
  };
});

const idOf = (n: number) => `${String(n).repeat(8)}-1111-4111-8111-${String(n).repeat(12)}`;
const [SHOP, TRIAL, BANK, BRANCH, CELLAR, UNKNOWN, LIVE, NEXT] = [1, 2, 3, 4, 5, 6, 7, 8].map(idOf);
const job = (n: string) => `j18b2c3d4e5f6a7b8-000000${n}`;
const OWN = { 'its own app': job('0a'), 'a fork of its own app': job('0b') };
const OTHERS = {
  'an app that lives elsewhere': job('0c'),
  'a fork of an app that lives elsewhere': job('0d'),
  'an app without a place': job('0e'),
  'an app that the config does not have': job('0f'),
  'no app': job('1a'),
};
const NONE = job('1b');
const OUTSIDE = Object.entries({ ...OTHERS, 'no job at all': NONE });

/** What a job says of itself besides its state. */
const ABOUT = ['its-function', 'its-command', 'its-argument', 'its-person'] as const;
const AT = '2026-12-26T03:00:00Z';
const TEXT = 'the-end-of-its-stderr';
/** A failed job as renet writes it: the end of what it wrote to stderr is in the error. */
const failed = (id: string, guid?: string) => ({
  ...{
    job_id: id,
    function: 'its-function',
    attach: 'a',
    lock_class: 'x',
    state: 'failed',
    exit_code: 7,
  },
  ...{ started_at: AT, finished_at: '2026-12-26T03:00:09Z', error: `exit 7\n${TEXT}` },
  ...{ command: 'its-command', command_args: ['its-argument'], origin: { actor: 'its-person' } },
  ...(guid && { repo_guid: guid }),
});
const JOBS: Job[] = [
  failed(OWN['its own app'], SHOP),
  failed(OWN['a fork of its own app'], TRIAL),
  failed(OTHERS['an app that lives elsewhere'], BANK),
  failed(OTHERS['a fork of an app that lives elsewhere'], BRANCH),
  failed(OTHERS['an app without a place'], CELLAR),
  failed(OTHERS['an app that the config does not have'], UNKNOWN),
  failed(OTHERS['no app']),
];

const family = (tags: Record<string, string>, placement?: object, grand = 'latest') => ({
  grand,
  ...(placement && { placement }),
  tags: Object.fromEntries(Object.entries(tags).map(([tag, id]) => [tag, { repositoryGuid: id }])),
});
const CONFIG = {
  ...{ schemaVersion: 3, id: 'cfg-o', version: 1 },
  credentials: { ssh: { privateKey: 'KEY' } },
  resources: {
    machines: {
      m1: { ip: '10.9.9.9', user: 'u', port: 22 },
      m2: { ip: '10.9.9.8', user: 'u', port: 22 },
    },
    repositories: {
      shop: family({ latest: SHOP, trial: TRIAL }, { machine: 'm1' }),
      bank: family({ latest: BANK, trial: BRANCH }, { machine: 'm2' }),
      cellar: family({ latest: CELLAR }),
      desk: family({ live: LIVE, latest: NEXT }, { machine: 'm1' }, 'live'),
    },
  },
  encryption: { mode: 'plaintext' },
} as unknown as RdcConfig;

const LISTING = {
  ...{ block_devices: [], repositories: [] },
  system: { hostname: 'h', datastore: {}, disk: {}, memory: {} },
  containers: { running_count: 0, stopped_count: 0, total_count: 0, containers: [] },
  services: { active_count: 0, failed_count: 0, total_count: 0, services: [] },
};

const LIMIT = { machines: ['m1'] };
const BACKGROUND = job('2a');
const SECOND = job('2b');

// One count for the file: an id that comes twice is the same call, repeated.
let calls = 0;

/** One executor with a connection for each scope, and what it recorded. */
async function serve(scopes: object[], now = () => Date.now()) {
  const grants = await Promise.all(
    scopes.map((scope, n) =>
      makeGrant({
        ...{ grantId: `g_${n}`, configId: 'cfg-o', machine: 'm1', config: CONFIG },
        scope: { readOnly: false, ...scope },
      })
    )
  );
  const sessions = new AgentGrantSessions({
    ...{ accountUrl: 'https://account.test', executorToken: EXECUTOR_TOKEN, orgId: ORG_ID, now },
    fetchImpl: fakeAccount(grants).fetch,
  });
  const rows: ExecutorAuditEvent[] = [];
  // As renet does it: a start whose request id is there already is answered with the job of the first one.
  const jobOf = new Map<string, string>();
  const execute = (options: ExecuteOptions): Promise<ExecuteResult> => {
    if (options.functionName !== 'list-all') {
      return Promise.resolve({ success: true, exitCode: 0, durationMs: 1, stdout: '{}' });
    }
    if (options.attachWindowMs === 0) {
      const start = String(options.requestId);
      const id = jobOf.get(start) ?? (jobOf.size === 0 ? BACKGROUND : SECOND);
      jobOf.set(start, id);
      options.onJobStarted?.(id, options.machineName);
      return Promise.resolve({
        ...{ success: true, exitCode: 0, durationMs: 1, stdout: '' },
        ...{ state: 'running', jobId: id },
      } as ExecuteResult);
    }
    const stdout = JSON.stringify({ ...LISTING, jobs: spool.jobs });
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
    authorize,
    audit: (row) => {
      rows.push(row);
      return Promise.resolve();
    },
  });
  const call = async (
    tool: string,
    args: Record<string, unknown>,
    from = 0,
    requestId = `req-${calls++}`
  ) => {
    const { grantId, secret } = grants[from];
    const response = await app.request('/v1/mcp/call', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        ...{ grantId, secret, tool, args, requestId },
        attachMs: tool === 'job_wait' ? 50 : 45_000,
      }),
    });
    return await response.text();
  };
  /** One job by its id. */
  const about = (tool: string, id: string, from = 0) =>
    call(tool, { machine: 'm1', 'job-id': id }, from);
  return { about, call, rows, sessions };
}

/** A command as it runs once a person has agreed to it. */
const agreed = (
  words: string[],
  limits?: { machines?: string[]; repos?: string[] },
  startedJobs?: { has(id: string): boolean }
) =>
  dispatchCommand({
    prepared: { argv: ['--output', 'json', '--yes', ...words] } as PreparedCommand,
    config: structuredClone(CONFIG),
    executor: { execute: () => Promise.reject(new Error('no job starts here')) },
    onEvent: () => undefined,
    ...(limits && { limits }),
    ...(startedJobs && { startedJobs }),
  });
const on = (id: string) => [id, '--machine', 'm1'];

/** An answer without the id that was asked for and without what no two runs share. */
const shapeOf = (said: string, id: string) =>
  said.replaceAll(id, 'ID').replaceAll(/(duration_?ms|waited_ms)(\\?"): ?\d+/gi, '$1$2:0');

beforeEach(() => {
  spool.jobs = JOBS;
  spool.done = [];
});

describe.each(['job_status', 'job_wait', 'job_logs'])(
  '%s over a connection with a limit',
  (tool) => {
    it.each(Object.entries(OWN))('answers for a job of %s', async (_of, id) => {
      const { about } = await serve([LIMIT]);
      expect(await about(tool, id)).toContain(tool === 'job_logs' ? `what ${id} wrote` : TEXT);
    });

    it('refuses every other job in the same way as one that is not there', async () => {
      const { about, rows } = await serve([LIMIT]);
      const answers = new Map<string, string>();
      const recorded = new Set<string>();
      for (const [of, id] of OUTSIDE) {
        rows.length = 0;
        const said = await about(tool, id);
        answers.set(of, shapeOf(said, id));
        for (const row of rows)
          recorded.add(shapeOf(JSON.stringify({ ...row, requestId: undefined }), id));
        expect(rows.length, of).toBeGreaterThan(0);
      }
      expect(new Set(answers.values()).size, JSON.stringify([...answers])).toBe(1);
      expect(recorded.size).toBe(1);
      const [said] = answers.values();
      expect(said).toContain('does not cover job ID, or there is no job of that id');
      expect(said).toContain('PERMISSION_DENIED');
      for (const kept of ['failed', AT, '03:00:09Z', TEXT, 'exit 7'])
        expect(said).not.toContain(kept);
      expect(spool.done).toEqual([]);
    });

    it('answers for each job without a limit', async () => {
      const { about } = await serve([{}]);
      for (const id of Object.values({ ...OWN, ...OTHERS })) {
        expect(await about(tool, id)).toContain(tool === 'job_logs' ? `what ${id} wrote` : TEXT);
      }
    });
  }
);

describe('job cancel, wait and gc once a person has agreed', () => {
  it('stop and follow no other job, each with the answer for one that is not there', async () => {
    for (const verb of ['cancel', 'wait', 'logs', 'status']) {
      const answers = new Set<string>();
      for (const [, id] of OUTSIDE) {
        const yes = verb === 'cancel' ? ['--yes'] : [];
        const { result, stdout, stderr } = await agreed(['job', verb, ...on(id), ...yes], LIMIT);
        answers.add(shapeOf(JSON.stringify([result, stdout, stderr]), id));
      }
      expect(answers.size, [...answers].join('\n')).toBe(1);
      expect([...answers][0]).toContain('does not cover job ID');
    }
    expect(spool.done).toEqual([]);
  });

  it('stop a job of its own app', async () => {
    spool.jobs = [{ ...failed(OWN['its own app'], SHOP), state: 'running' }];
    await agreed(['job', 'cancel', ...on(OWN['its own app']), '--yes'], LIMIT);
    expect(spool.done).toEqual([`stopped ${OWN['its own app']}`]);
  });

  it('stop each job without a limit', async () => {
    spool.jobs = JOBS.map((one) => ({ ...one, state: 'running' }));
    for (const id of Object.values(OTHERS)) {
      await agreed(['job', 'cancel', ...on(id), '--yes']);
    }
    expect(spool.done).toEqual(Object.values(OTHERS).map((id) => `stopped ${id}`));
  });

  it('remove the records of the whole machine only without a limit', async () => {
    const gc = ['job', 'gc', '--machine', 'm1', '--yes'];
    const { result, stdout, stderr } = await agreed(gc, LIMIT);
    expect(result.exitCode).not.toBe(0);
    expect(stdout + stderr).toContain('removes the records of every app');
    expect(spool.done).toEqual([]);
    await agreed(gc);
    expect(spool.done).toEqual(['removed']);
  });

  it('go by the name of the app where the limit is on apps', async () => {
    const [first, second] = [OWN['its own app'], OTHERS['an app that lives elsewhere']];
    const listed = async (repos: string[]) => {
      const said = String((await agreed(['job', 'list', '--machine', 'm1'], { repos })).stdout);
      return (spool.jobs as Job[]).map((one) => one.job_id).filter((id) => said.includes(id));
    };
    expect(await listed(['bank'])).toEqual([second]);
    // A bare name means the original of the family, whatever its tag is.
    const [live, next] = [job('3a'), job('3b')];
    spool.jobs = [...JOBS, failed(live, LIVE), failed(next, NEXT)];
    expect(await listed(['desk'])).toEqual([live]);
    expect(await listed(['desk:live'])).toEqual([live]);
    expect(await listed(['desk:latest'])).toEqual([next]);
    expect(await listed(['shop'])).toEqual([first]);
    expect(await listed(['shop:latest'])).toEqual([first]);
  });
});

describe.each([
  ['job_list', { machine: 'm1' }],
  ['machine_status', { name: 'm1' }],
])('%s over a connection with a limit', (tool, args) => {
  it('has the jobs of its own apps, and is the same as if there were no others', async () => {
    const { call } = await serve([LIMIT]);
    const said = await call(tool, args);
    for (const id of Object.values(OWN)) expect(said).toContain(id);
    spool.jobs = JOBS.slice(0, 2);
    expect(shapeOf(await call(tool, args), '-')).toBe(shapeOf(said, '-'));
  });

  it('has each job without a limit', async () => {
    const said = await (await serve([{}])).call(tool, args);
    for (const { job_id: id } of JOBS) expect(said).toContain(id);
  });
});

describe('a job of the whole machine that a connection started itself', () => {
  const start = { name: 'm1', background: true };
  beforeEach(() => {
    spool.jobs = [...JOBS, failed(BACKGROUND)];
  });

  it('can be followed by its state, code and times alone', async () => {
    const { about, call } = await serve([LIMIT]);
    expect(await about('job_status', BACKGROUND)).toContain('does not cover');
    expect(await call('machine_status', start)).toContain(`"jobId":"${BACKGROUND}"`);
    for (const tool of ['job_status', 'job_wait']) {
      const said = await about(tool, BACKGROUND);
      expect(said).toContain('failed');
      expect(said).toContain('works on the whole machine');
      for (const kept of ['exit_code', AT, '03:00:09Z']) expect(said).toContain(kept);
      for (const word of [TEXT, ...ABOUT]) expect(said).not.toContain(word);
    }
    expect(await about('job_logs', BACKGROUND)).toContain('works on the whole machine');
    expect(spool.done).toEqual([]);
    expect(await call('job_list', { machine: 'm1' })).toContain(BACKGROUND);
    const listed = await call('machine_status', { name: 'm1' });
    expect(listed).toContain(BACKGROUND);
    // The two of its own app, and not the third.
    expect(listed.split(TEXT)).toHaveLength(3);
    expect(listed.split('its-command')).toHaveLength(3);
  });

  it('is unknown to another connection of the same person', async () => {
    const { about, call } = await serve([LIMIT, LIMIT]);
    await call('machine_status', start);
    expect(await about('job_status', BACKGROUND, 0)).toContain('failed');
    expect(await about('job_status', BACKGROUND, 1)).toContain('does not cover');
  });

  it('is never the job of another start, also under the same request id', async () => {
    const { about, call } = await serve([{}, LIMIT]);
    const [first, again] = [`req-${calls++}`, `req-${calls++}`];
    expect(await call('machine_status', start, 0, first)).toContain(BACKGROUND);
    expect(await call('machine_status', start, 1, first)).toContain(SECOND);
    expect(await about('job_status', BACKGROUND, 1)).toContain('does not cover');
    // A call that is sent twice meets its own job.
    const [one, two] = [
      await call('machine_status', start, 1, again),
      await call('machine_status', start, 1, again),
    ];
    expect(two).toBe(one);
  });

  it('is forgotten when the connection ends', async () => {
    let time = Date.now();
    const ends = {
      'its person ends it': (sessions: AgentGrantSessions) => sessions.revoke('g_0'),
      'its time is over': () => {
        time += 400 * 24 * 60 * 60 * 1000;
      },
    };
    for (const [how, end] of Object.entries(ends)) {
      const { about, call, sessions } = await serve([LIMIT], () => time);
      await call('machine_status', start);
      expect(await about('job_status', BACKGROUND), how).toContain('failed');
      end(sessions);
      expect(await about('job_status', BACKGROUND), how).not.toContain('failed');
    }
  });

  it('is not stopped by the connection, as little as one that is not there', async () => {
    spool.jobs = [{ ...failed(BACKGROUND), state: 'running' }];
    const own = { has: () => true };
    const stop = (id: string) => agreed(['job', 'cancel', ...on(id), '--yes'], LIMIT, own);
    for (const id of [BACKGROUND, NONE]) {
      const { result, stdout } = await stop(id);
      expect(result.exitCode).not.toBe(0);
      expect(stdout).toContain('does not cover');
    }
    expect(spool.done).toEqual([]);
  });

  it('is one of a bounded number', () => {
    const kept = new StartedJobs();
    for (let n = 0; n <= MAX_STARTED_JOBS; n++) kept.add(`j${n}`);
    expect([kept.has('j0'), kept.has('j1'), kept.has(`j${MAX_STARTED_JOBS}`)]).toEqual([
      ...[false, true, true],
    ]);
  });
});

describe('a connection with a limit on apps', () => {
  const APPS = { repos: ['shop', 'shop:trial'] };
  beforeEach(() => {
    spool.jobs = JOBS;
    spool.done = [];
    spool.contacted = [];
  });

  it('follows the jobs of its own apps, by name and home, and hears of no other', async () => {
    const { about, call } = await serve([APPS]);
    for (const tool of ['job_status', 'job_wait']) {
      expect(await about(tool, OWN['its own app']), tool).toContain(TEXT);
      for (const [what, id] of OUTSIDE) {
        expect(await about(tool, id), `${tool} ${what}`).toContain('does not cover');
      }
    }
    expect(await about('job_logs', OWN['a fork of its own app'])).toContain('wrote');
    const listed = await call('job_list', { machine: 'm1' });
    for (const id of Object.values(OWN)) expect(listed).toContain(id);
    for (const [, id] of OUTSIDE) expect(listed).not.toContain(id);
  });

  it('asks only the machine that one of its apps lives on, and contacts no other', async () => {
    const { call } = await serve([APPS]);
    const id = OWN['its own app'];
    const said = async (machine: string) =>
      (await call('job_status', { 'job-id': id, machine })).replaceAll(machine, 'X');
    // m2 is in the config with an app that is not covered; the other name is nowhere.
    expect(await said('m2')).toContain('does not cover X, or there is nothing of that name');
    expect(await said('m2')).toBe(await said('nowhere'));
    expect(await call('job_status', { 'job-id': id })).toContain('has to name the machine');
    expect(spool.contacted).toEqual([]);
    expect(await said('m1')).toContain('failed');
    expect(spool.contacted).toEqual(['m1']);
  });

  it('meets every job tool either refused by the limit or judged by its command', async () => {
    const jobs = listProxyTools().filter(({ command }) => command.startsWith('job '));
    expect(jobs.length).toBeGreaterThan(5);
    const { about } = await serve([APPS]);
    for (const { name, command } of jobs) {
      const answer = await about(name, OTHERS['an app that lives elsewhere']);
      expect(answer, name).not.toContain(TEXT);
      if (!JUDGES_ITS_JOBS.has(command)) expect(answer, name).toContain('POLICY_DENIED');
    }
    expect(spool.done).toEqual([]);
  });
});
