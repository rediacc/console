/**
 * What the commands of the web console send to the account server, driven through the real dispatch and the real command tree with a recording fetch: each call goes plain to the executor route with the caller named, and nothing goes to the tunnel or to a route the proxy egress refuses.
 *
 * The first part drives the commands whose routes were missing until 2026-12-27. The second proves the guards that src/__tests__/lib/account-routes-not-served.ts names, since the call graph of that check cannot see them.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.hoisted(async () => {
  const { WK_ACCOUNT_EGRESS_HOST } = await import('@rediacc/shared/config/well-known.generated');
  process.env.REDIACC_TELEMETRY_DISABLED = '1';
  process.env.REDIACC_TOKEN = 'PLACEHOLDER';
  process.env.REDIACC_ACCOUNT_SERVER = `http://${WK_ACCOUNT_EGRESS_HOST}`;
});

import { WK_ACCOUNT_EGRESS_HOST } from '@rediacc/shared/config/well-known.generated';
import type { RdcConfig } from '@rediacc/shared/config-schema';
import { matchExecutorRoute } from '@rediacc/shared/subscription/executor-account-routes';
import { assertAgentMayFillRetention } from '../../../commands/backup-strategy-guard.js';
import { withExecutorPrincipal } from '../../account/executor-principal.js';
import { resolveLicenseAuthority } from '../../account/free-license.js';
import { resolveMemberPass } from '../../account/ssh-pass.js';
import { auditService } from '../../core/audit.js';
import {
  bindConfigWriteback,
  type CommandRequestContext,
  runInRequestContext,
} from '../../core/request-context.js';
import { ForensicsClient, ForensicsTicket, withForensicsTicket } from '../../forensics/client.js';
import { dispatchCommand, prepareCommand } from '../command-dispatch.js';

const EXEC = '/account/api/v1/proxy/account/';
const LINEAGE = 'aaaaaaaa-1111-4111-8111-111111111111';
const WINDOW = { from: '2026-12-01T00:00:00.000Z', to: '2026-12-02T00:00:00.000Z' };
const AGENT_READ = 'eyJzIjoiMSJ9.c2ln';

const REPORT = {
  id: 'rep-1',
  fingerprint: 'f'.repeat(64),
  kind: 'bug',
  commandPath: 'repo up',
  status: 'new',
  fixedIn: null,
  occurrenceCount: 1,
  firstSeenAt: WINDOW.from,
  lastSeenAt: WINDOW.from,
};
const TERMS = { version: '9', sha256: 'a', url: 'https://example.com/terms' };

const ANSWERS: Record<string, unknown> = {
  'GET feedback': { reports: [REPORT] },
  'POST feedback': { id: 'rep-2', fingerprint: 'e'.repeat(64), duplicate: false, status: 'new' },
  'GET terms/status': {
    current: TERMS,
    upcoming: null,
    accepted: { version: '9', acceptedAt: WINDOW.from, method: 'web-checkbox' },
  },
  'GET advisories/feed': { advisories: [], nextCursor: null, cursor: null },
  'PUT backups/stores/offsite/replication': { rules: [] },
  'DELETE backups/stores/offsite/replication': { rules: [] },
  'POST console/forensics/agent-investigations': {
    id: AGENT_READ,
    scopeKind: 'repo',
    scopeRef: LINEAGE,
    ...WINDOW,
  },
  [`GET console/forensics/investigations/${AGENT_READ}/timeline`]: {
    rows: [],
    nextCursor: null,
    unreadable: 0,
  },
  [`GET console/forensics/investigations/${AGENT_READ}/incidents`]: { incidents: [] },
};

interface Sent {
  call: string;
  query: string;
  headers: Record<string, string>;
}
let sent: Sent[] = [];

const config = () =>
  ({
    schemaVersion: 3,
    id: '00000000-0000-4000-8000-0000000000c1',
    version: 5,
    credentials: { ssh: { privateKey: 'KEY' } },
    // A served command must not follow this pointer: its config came with the request.
    remote: { apiUrl: `http://${WK_ACCOUNT_EGRESS_HOST}`, configId: 'cfg-1' },
    resources: {
      machines: {
        m1: { ip: '10.1.1.1', user: 'root', port: 22, backupStrategies: ['nightly'] },
        m2: { ip: '10.1.1.2', user: 'root', port: 22 },
      },
      backupStrategies: {
        nightly: {
          schedule: '0 3 * * *',
          destinations: [
            { name: 'home', target: 'home' },
            { name: 'copy', mode: 'replicate', from: 'home', target: 'offsite' },
          ],
        },
      },
      repositories: {
        shop: {
          grand: 'latest',
          tags: { latest: { repositoryGuid: LINEAGE, credential: 'c', networkId: 2816 } },
          placement: { machine: 'm1' },
        },
      },
    },
    state: {},
    encryption: { mode: 'plaintext' },
  }) as unknown as RdcConfig;

/** The config as a session hands it out: a write is saved, here in memory. */
function sessionConfig(): RdcConfig {
  const document = config();
  let saved = document;
  bindConfigWriteback(document, {
    write: (edit) => {
      saved = edit(structuredClone(saved));
      return Promise.resolve(saved);
    },
  });
  return document;
}

function run(
  pathKey: string,
  params: Record<string, unknown> = {},
  positionals: Record<string, unknown> = {},
  ticket?: ForensicsTicket
) {
  return dispatchCommand({
    prepared: prepareCommand(pathKey, params, positionals),
    executor: { execute: () => Promise.reject(new Error('no machine in this test')) },
    onEvent: () => undefined,
    config: sessionConfig(),
    principalTokenId: 'tok-1',
    ...(ticket ? { forensicsTicket: ticket } : {}),
  });
}

const inDispatch = <T>(fn: () => T): T => withExecutorPrincipal({ tokenId: 'tok-1' }, fn);
const callsOf = () => sent.map(({ call }) => call);

beforeEach(() => {
  sent = [];
  vi.stubGlobal(
    'fetch',
    vi.fn((input: string | URL, init: RequestInit = {}) => {
      const url = new URL(input);
      const inner = url.pathname.startsWith(EXEC) ? url.pathname.slice(EXEC.length) : url.pathname;
      const call = `${init.method ?? 'GET'} ${inner}`;
      sent.push({ call, query: url.search, headers: init.headers as Record<string, string> });
      const answer = ANSWERS[call];
      return Promise.resolve(
        new Response(JSON.stringify(answer ?? { error: 'not in this test' }), {
          status: answer ? 200 : 404,
        })
      );
    })
  );
});

afterEach(() => {
  // Whatever a command sent went to a listed route, with the placeholder and the caller's token id.
  for (const { call, query, headers } of sent) {
    const [method = '', inner = ''] = call.split(' ');
    expect(matchExecutorRoute(method, inner, query), `${call}${query}`).toBeDefined();
    expect(headers['X-Rediacc-On-Behalf-Of'], call).toBe('tok-1');
    expect(headers.Authorization ?? 'Bearer PLACEHOLDER', call).toBe('Bearer PLACEHOLDER');
  }
  vi.unstubAllGlobals();
});

describe('commands of the console', () => {
  it('feedback list, with and without a status', async () => {
    const all = await run('feedback list');
    expect(all.result, all.stderr).toMatchObject({ success: true });
    expect(all.stdout).toContain('rep-1');
    await run('feedback list', { status: 'new,planned' });
    expect(sent.map(({ call, query }) => call + query)).toEqual([
      'GET feedback',
      'GET feedback?status=new%2Cplanned',
    ]);
  });

  it('feedback show and report', async () => {
    expect((await run('feedback show', {}, { id: 'rep-1' })).stdout).toContain('repo up');
    const report = await run('feedback report', { message: 'The page is empty' });
    expect(report.result, report.stderr).toMatchObject({ success: true });
    expect(callsOf()).toEqual(['GET feedback', 'POST feedback']);
  });

  it('legal terms shows what the account accepted', async () => {
    const { stdout, result } = await run('legal terms');
    expect(result.success).toBe(true);
    expect(stdout).toContain('web-checkbox');
    expect(callsOf()).toEqual(['GET terms/status']);
  });

  it('advisory list reads the feed', async () => {
    const { stdout, stderr } = await run('advisory list');
    expect(callsOf()).toEqual(['GET advisories/feed']);
    expect(JSON.parse(stdout), stderr).toMatchObject({ data: { feedError: null } });
  });

  it('backup strategy set and unbind keep the copies to another store in step', async () => {
    const set = await run('backup strategy set', { enable: true }, { strategy: 'nightly' });
    expect(callsOf(), set.stderr + set.stdout).toEqual(['PUT backups/stores/offsite/replication']);
    sent = [];
    await run('backup strategy unbind', { machine: 'm1' }, { strategy: 'nightly' });
    expect(sent.map(({ call, query }) => call + query)).toEqual([
      `DELETE backups/stores/offsite/replication?lineage=${LINEAGE}`,
    ]);
  });

  it('incident status and repo flows read under the ticket of the request', async () => {
    await run('incident status', {}, {}, new ForensicsTicket('t'));
    expect(callsOf()).toEqual([
      'POST console/forensics/agent-investigations',
      `GET console/forensics/investigations/${AGENT_READ}/incidents`,
    ]);
    sent = [];
    const flows = await run(
      'repo flows',
      { since: WINDOW.from, until: WINDOW.to },
      { ref: 'shop' },
      new ForensicsTicket('t')
    );
    expect(callsOf(), flows.stderr).toEqual([
      'POST console/forensics/agent-investigations',
      `GET console/forensics/investigations/${AGENT_READ}/timeline`,
    ]);
  });
});

describe('what a served command never sends', () => {
  it('without a ticket the forensics reads refuse before any request', async () => {
    for (const [pathKey, positionals] of [
      ['incident status', {}],
      ['repo flows', { ref: 'shop' }],
      ['repo opens', { ref: 'shop' }],
    ] as const) {
      const { result } = await run(pathKey, {}, positionals);
      expect(result.success, pathKey).toBe(false);
    }
    expect(sent).toEqual([]);
  });

  it('the regimes of an incident, with a ticket or without', async () => {
    const client = new ForensicsClient();
    for (const ticket of [null, new ForensicsTicket('t')]) {
      const read = () => inDispatch(() => client.incidentRegimes('inc-1'));
      expect(await withForensicsTicket(ticket, read)).toBeNull();
    }
    expect(sent).toEqual([]);
  });

  it('a rule about old backups, which only a person at a terminal sets', async () => {
    const set = await run('backup strategy set', { retention: 'last=3' }, { strategy: 'nightly' });
    expect(set.stdout).toContain('a person sets it at a terminal');
    await expect(
      runInRequestContext({} as CommandRequestContext, () => assertAgentMayFillRetention([LINEAGE]))
    ).rejects.toThrow('a person sets it at a terminal');
    expect(sent).toEqual([]);
  });

  it('a request for a member pass', async () => {
    expect(await inDispatch(() => resolveMemberPass('rediacc'))).toBeUndefined();
    expect(sent).toEqual([]);
  });

  it('a sign-in or a free licence: the executor always holds a token', async () => {
    const login = vi.fn();
    expect(await inDispatch(() => resolveLicenseAuthority(login))).toBe('token');
    expect(login).not.toHaveBeenCalled();
  });

  it('an audit event of its own', async () => {
    await inDispatch(async () => {
      auditService.recordOperation({
        functionName: 'repository_up',
        machineName: 'm1',
        success: true,
      } as Parameters<typeof auditService.recordOperation>[0]);
      await auditService.flush();
    });
    expect(sent).toEqual([]);
  });

  it('a pull of the config its remote pointer names', async () => {
    const { stdout } = await run('machine list');
    expect(stdout).toContain('10.1.1.1');
    expect(sent).toEqual([]);
  });
});
