/** Cloudflare's refusals are said: the client against a stand-in server, and what a push and a cleanup do with them. */
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { WK_OPT_DIR } from '@rediacc/shared/config/well-known.generated';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  type Answer,
  type Call,
  CloudflareStandIn,
  ok,
  REFUSED_RECORD,
  REFUSED_TOKEN,
} from './cloudflare-stand-in.js';

const { cloudflare, says, state } = vi.hoisted(() => ({
  cloudflare: {} as { server: import('./cloudflare-stand-in.js').CloudflareStandIn },
  says: { info: [] as string[], warn: [] as string[], fail: [] as [number, string][] },
  state: {
    config: {} as Record<string, unknown>,
    uploads: 0,
    /** What the machine answers to the look at its router's settings, and the looks it got. */
    look: (_command: string): Promise<number> => Promise.resolve(1),
    looks: [] as string[],
  },
}));

vi.mock('node:https', async (actual) => ({
  ...(await actual<typeof import('node:https')>()),
  request: (options: object, onAnswer: never) => cloudflare.server.request(options, onAnswer),
}));
vi.mock('../core/output.js', () => ({
  outputService: {
    info: (text: string) => says.info.push(text),
    warn: (text: string) => says.warn.push(text),
    fail: (code: number, text: string) => says.fail.push([code, text]),
  },
}));
vi.mock('../account/cert-cache.js', () => ({
  uploadCertCacheViaConnection: () => {
    state.uploads += 1;
    return Promise.resolve(false);
  },
}));
vi.mock('../renet/renet-execution.js', () => ({ readSSHKey: () => Promise.resolve('key') }));
vi.mock('../machine/machine-connection.js', () => ({
  machineConnections: {
    acquireFor: () =>
      Promise.resolve({
        release: () => undefined,
        sftp: {
          execStreaming: (command: string) => {
            state.looks.push(command);
            return state.look(command);
          },
        },
      }),
  },
}));
vi.mock('../config/config-resources.js', () => ({
  configService: {
    getLocalConfig: () => Promise.resolve(state.config),
    updateConfigFields: () => Promise.resolve(),
    applyDefaults: () => Promise.resolve({}),
  },
}));

import { installJobDeps } from '../../commands/__tests__/job-deps.js';
import { resolveStepHandler } from '../jobs/steps.js';
import { CloudflareDnsClient, CloudflareRefusedError } from '../provision/cloudflare-dns.js';
import {
  pushInfraConfig,
  removeClusterDnsRecords,
  removeMachineDnsRecords,
} from '../provision/infra-provision.js';

const TOKEN = 'stand-in-token';
const infra = { baseDomain: 'apps.example.com', publicIPv4: '192.0.2.7' };
const dns = { cfDnsApiToken: TOKEN, cfDnsZoneId: 'z1' };
const server = new CloudflareStandIn();
const client = new CloudflareDnsClient(TOKEN);

beforeAll(async () => {
  cloudflare.server = server;
  await server.start();
});
afterAll(() => server.stop());
beforeEach(() => {
  server.calls.length = 0;
  server.answer = () => ok([]);
  says.info.length = 0;
  says.warn.length = 0;
  says.fail.length = 0;
  state.uploads = 0;
  state.looks.length = 0;
  state.look = () => Promise.resolve(1);
});

const failure = (work: Promise<unknown>) =>
  work.then(
    () => undefined,
    (error: unknown) => error as Error
  );

describe('the client', () => {
  it.each([
    ['the zone', () => client.getZoneId('example.com')],
    ['the search', () => client.searchRecordsBySuffix('z1', 'm1.example.com')],
    ['a record', () => client.ensureRecord('z1', 'A', 'm1.example.com', '192.0.2.7')],
    ['a delete', () => client.deleteRecord('z1', 'r1')],
  ])('throws a refusal of %s with its code and message', async (_name, work) => {
    server.answer = () => REFUSED_TOKEN;
    const error = await failure(work());
    expect(error).toBeInstanceOf(CloudflareRefusedError);
    expect(error?.message).toContain('Authentication error (code 10000)');
  });

  it('never repeats the token, even when the answer does', async () => {
    server.answer = () => ({
      status: 400,
      body: { success: false, errors: [{ code: 6003, message: `bad header ${TOKEN}` }] },
    });
    const error = await failure(client.getZoneId('example.com'));
    expect(error?.message).toContain('code 6003');
    expect(error?.message).not.toContain(TOKEN);
  });

  it('names the status of an answer that is no JSON, and none of its text', async () => {
    server.answer = () => ({ status: 502, body: '<html>a page of somebody else</html>' });
    const error = await failure(client.getZoneId('example.com'));
    expect(error?.message).toBe('HTTP 502 and no JSON from the Cloudflare API');
    expect(error).not.toBeInstanceOf(CloudflareRefusedError);
  });

  it.each([429, 500])('does not take a passing fault (HTTP %i) for a refusal', async (status) => {
    server.answer = () => ({ ...REFUSED_TOKEN, status });
    const error = await failure(client.getZoneId('example.com'));
    expect(error?.message).toContain('could not answer');
    expect(error).not.toBeInstanceOf(CloudflareRefusedError);
  });

  it('takes the answer to a delete, which names no success', async () => {
    server.answer = () => ({ body: { result: { id: 'r1' } } });
    await expect(client.deleteRecord('z1', 'r1')).resolves.toBeUndefined();
  });

  it.each([true, false])('reads every page of a search (page count told: %s)', async (told) => {
    const names = Array.from({ length: 230 }, (_, i) => `r${i}.m1.example.com`);
    server.answer = ({ query }) => {
      const page = Number(query.get('page') ?? 1);
      const found = names.slice((page - 1) * 100, page * 100);
      const more = told ? { result_info: { total_pages: 3 } } : {};
      return ok(
        found.map((name) => ({ id: name, type: 'A', name })),
        more
      );
    };
    const found = await client.searchRecordsBySuffix('z1', 'm1.example.com');
    expect(found.map((record) => record.name)).toEqual(names);
    expect(server.calls).toHaveLength(3);
  });
});

describe('the cleanup of records', () => {
  const records = ['a', 'b', 'c'].map((id) => ({
    id,
    type: 'A',
    name: `${id}.m1.${'apps.example.com'}`,
  }));

  it('names the one that fails, deletes the others and counts only those', async () => {
    server.answer = ({ method, path }) => {
      if (method === 'GET') return ok(records);
      return path.endsWith('/b') ? REFUSED_RECORD : { body: { result: { id: 'x' } } };
    };
    await expect(removeMachineDnsRecords('m1', infra, dns)).resolves.toBe(2);
    expect(says.info.filter((line) => line.startsWith('Deleted'))).toHaveLength(2);
    expect(says.warn).toEqual([expect.stringMatching(/not deleted: A b\.m1.*code 10001/)]);
    expect(server.calls.filter((call) => call.method === 'DELETE')).toHaveLength(3);
  });

  it('does not take a refused search for an empty zone', async () => {
    server.answer = () => REFUSED_TOKEN;
    await expect(removeMachineDnsRecords('m1', infra, dns)).rejects.toThrow('code 10000');
    await expect(removeClusterDnsRecords('m1', 'c1', infra, dns)).rejects.toThrow('code 10000');
  });
});

describe('the infra push', () => {
  let jobs = 0;
  let restore: () => void;

  beforeEach(() => {
    jobs = 0;
    // The cached zone id is there in every test: it never replaces the question.
    state.config = { sshPrivateKey: 'key', machines: { m1: { infra } }, ...dns };
    restore = installJobDeps(() => {
      jobs += 1;
      return Promise.resolve({ success: true, exitCode: 0, durationMs: 1, state: 'succeeded' });
    });
  });
  afterEach(() => restore());

  /** The zone may be read; `write` answers the records. */
  const zoneIsRead =
    (write: Answer) =>
    ({ method, path }: Call): Answer => {
      if (path === '/zones') return ok([{ id: 'z1' }]);
      return method === 'GET' ? ok([]) : write;
    };

  it('stops at a refused token before anything reaches the machine', async () => {
    server.answer = () => REFUSED_TOKEN;
    const error = await failure(pushInfraConfig('m1'));
    expect(error?.message).toMatch(/Cloudflare refused the API token.*code 10000/);
    expect(error?.message).toContain('Nothing was changed on m1, which keeps the token it has');
    expect((error as { exitCode?: number }).exitCode).toBeGreaterThan(0);
    expect(error?.message).toContain('--cf-dns-token - (it reads the token from stdin)');
    expect([jobs, state.uploads, state.looks.length]).toEqual([0, 0, 0]);
  });

  it('stops when the token sees neither the domain nor a zone above it', async () => {
    const error = await failure(pushInfraConfig('m1'));
    expect(error?.message).toContain('no zone for apps.example.com');
    expect(server.calls.map((call) => call.query.get('name'))).toEqual([
      'apps.example.com',
      'example.com',
    ]);
    expect(jobs).toBe(0);
  });

  it('goes on when the domain lies inside a zone the token sees', async () => {
    server.answer = ({ query, path }) =>
      ok(path === '/zones' && query.get('name') === 'example.com' ? [{ id: 'z1' }] : []);
    await expect(pushInfraConfig('m1')).resolves.toBe(true);
    expect(jobs).toBe(1);
  });

  it('goes on with a warning when Cloudflare cannot be reached, as a success', async () => {
    server.answer = () => 'hang up';
    await expect(pushInfraConfig('m1')).resolves.toBe(true);
    expect(jobs).toBe(1);
    expect(says.warn[0]).toContain('could not be checked before the push');
    expect(says.fail).toEqual([]);
  });

  it('a refused record is a warning with an exit code', async () => {
    server.answer = zoneIsRead(REFUSED_RECORD);
    await expect(pushInfraConfig('m1')).resolves.toBe(true);
    expect(says.warn).toEqual([expect.stringContaining('code 10001')]);
    expect(says.fail).toEqual([[14, expect.stringContaining('code 10001')]]);
  });

  it('a new machine is set up to its end: a refusal stays a warning there', async () => {
    server.answer = () => REFUSED_TOKEN;
    const step = await resolveStepHandler('pushProvisionedInfra');
    await step({ machine: 'm1', params: {} } as Parameters<typeof step>[0]);
    expect(jobs).toBe(1);
    expect(says.warn[0]).toContain('Cloudflare refused the API token');
    expect(says.fail).toEqual([]);
  });

  const pushOfASetup = async () => {
    const step = await resolveStepHandler('pushProvisionedInfra');
    await step({ machine: 'm1', params: {} } as Parameters<typeof step>[0]);
  };

  it('a setup leaves a machine that has a token with the one it has', async () => {
    server.answer = () => REFUSED_TOKEN;
    state.look = () => Promise.resolve(0);
    await pushOfASetup();
    expect([jobs, state.uploads]).toEqual([0, 0]);
    expect(says.warn).toEqual([
      expect.stringMatching(/code 10000.*m1 has a token already and keeps/),
    ]);
    expect(says.fail).toEqual([]);
  });

  it('a setup that cannot look goes on as on a new machine', async () => {
    server.answer = () => REFUSED_TOKEN;
    state.look = () => Promise.reject(new Error('no channel'));
    await pushOfASetup();
    expect(jobs).toBe(1);
    expect(says.warn[0]).toContain('The machine gets it all the same');
  });

  it('a setup looks at nothing when Cloudflare could not be asked', async () => {
    server.answer = () => 'hang up';
    state.look = () => Promise.resolve(0);
    await pushOfASetup();
    expect([jobs, state.looks.length]).toEqual([1, 0]);
  });

  // BLOCKER: the look is a shell line for a Linux machine, which a Windows runner has no shell and no grep for.
  it.skipIf(process.platform === 'win32')(
    'the look answers yes or no and prints nothing',
    async () => {
      server.answer = () => REFUSED_TOKEN;
      await pushOfASetup();
      const folder = mkdtempSync(path.join(tmpdir(), 'rdc-router-'));
      const file = path.join(folder, 'config.env');
      const look = (text: string) => {
        writeFileSync(file, text);
        const line = state.looks[0]
          .replace('sudo -n ', '')
          .replace(`${WK_OPT_DIR}/proxy/config.env`, file);
        const { status, output } = spawnSync('sh', ['-c', line], { encoding: 'utf8' });
        return [status, output.join('')];
      };
      try {
        expect(look(`CERTBOT_EMAIL="a@example.com"\nCF_DNS_API_TOKEN="${TOKEN}"\n`)).toEqual([
          0,
          '',
        ]);
        expect(look('CF_DNS_API_TOKEN=""\n')).toEqual([1, '']);
        expect(look('# CF_DNS_API_TOKEN="x"\n')).toEqual([1, '']);
        rmSync(file);
        const gone = state.looks[0].replace('sudo -n ', '').replace(`${WK_OPT_DIR}/proxy`, folder);
        const { status, output } = spawnSync('sh', ['-c', gone], { encoding: 'utf8' });
        expect([status, output.join('')]).toEqual([2, '']);
      } finally {
        rmSync(folder, { recursive: true, force: true });
      }
    }
  );

  it.each([
    ['no token', { cfDnsApiToken: undefined }],
    ['a .local domain', { machines: { m1: { infra: { ...infra, baseDomain: 'lan.local' } } } }],
  ])('asks nothing with %s', async (_name, change) => {
    state.config = { ...state.config, ...change };
    await expect(pushInfraConfig('m1')).resolves.toBe(true);
    expect(server.calls).toEqual([]);
  });
});
