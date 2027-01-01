/** Cloudflare's refusals are said: the client against a stand-in server, and what a push and a cleanup do with them. */
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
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
    look: (_command: string): Promise<number> => Promise.resolve(11),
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
vi.mock('../renet/renet-execution.js', () => ({
  readSSHKey: () => Promise.resolve('key'),
  acquireRemoteRenet: () => Promise.resolve({ remotePath: '/opt/renet' }),
}));
vi.mock('../machine/machine-connection.js', () => ({
  machineConnections: {
    acquireFor: () =>
      Promise.resolve({
        release: () => undefined,
        sftp: {
          execStreaming: (command: string) => {
            // The renet of this machine does not know private addresses.
            if (command.includes('--check')) return Promise.resolve(97);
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
    applyDefaults: () => Promise.resolve({}),
  },
}));

import { installJobDeps } from '../../commands/__tests__/job-deps.js';
import { resolveStepHandler } from '../jobs/steps.js';
import {
  CloudflareDnsClient,
  CloudflareRefusedError,
  CloudflareUnreadableRefusalError,
} from '../provision/cloudflare-dns.js';
import {
  ensureClusterDnsRecords,
  ensureRepoDnsRecords,
  pushInfraConfig,
  removeClusterDnsRecords,
  removeMachineDnsRecords,
} from '../provision/infra-provision.js';

const TOKEN = 'stand-in-token';
const infra = { baseDomain: 'apps.example.com', publicIPv4: '192.0.2.7' };
const dns = { cfDnsApiToken: TOKEN };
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
  state.look = () => Promise.resolve(11);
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

  it.each([
    [401, '<html>a page of somebody else</html>'],
    [403, { message: 'of somebody else' }],
  ])(
    'tells a "no" (HTTP %i) that is not from Cloudflare apart from its refusal',
    async (status, body) => {
      server.answer = () => ({ status, body });
      const error = await failure(client.getZoneId('example.com'));
      expect(error).toBeInstanceOf(CloudflareUnreadableRefusalError);
      expect(error?.message).toBe(`HTTP ${status} and no answer from Cloudflare that can be read`);
    }
  );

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
      if (path === '/zones') return ok([{ id: 'z1' }]);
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

describe('the zone of a base domain', () => {
  /** The answer to the search for the zone `name`, in an account that holds `zones`, each with the id `id-<name>`. */
  const zoneSearch = (zones: string[], name: string): Answer =>
    ok(zones.includes(name) ? [{ id: `id-${name}` }] : []);
  const holding =
    (...zones: string[]) =>
    ({ method, path, query }: Call): Answer => {
      if (path === '/zones') return zoneSearch(zones, String(query.get('name')));
      return method === 'GET' ? ok([]) : ok({ id: 'r1' });
    };
  const written = () =>
    server.calls.filter((call) => call.method === 'POST').map((call) => call.path);
  const asked = () =>
    server.calls.filter((call) => call.path === '/zones').map((call) => call.query.get('name'));
  const address = { publicIPv4: '192.0.2.7', publicIPv6: '2001:db8::7' };

  it('is asked for each base domain, whatever zone id a saved config holds', async () => {
    server.answer = holding('one.example', 'two.example');
    // A config saved by an earlier rdc holds the id of the zone it asked for first.
    const saved = { cfDnsApiToken: TOKEN, cfDnsZoneId: 'id-one.example' };
    await ensureRepoDnsRecords('m1', 'mail', { ...address, baseDomain: 'one.example' }, saved);
    await ensureRepoDnsRecords('m2', 'mail', { ...address, baseDomain: 'two.example' }, saved);
    expect(written()).toEqual([
      '/zones/id-one.example/dns_records',
      '/zones/id-one.example/dns_records',
      '/zones/id-two.example/dns_records',
      '/zones/id-two.example/dns_records',
    ]);

    server.calls.length = 0;
    await removeMachineDnsRecords('m2', { ...address, baseDomain: 'two.example' }, saved);
    expect(server.calls.at(-1)?.path).toBe('/zones/id-two.example/dns_records');
  });

  it('is the zone above a base domain that has none of its own, asked once per call', async () => {
    server.answer = holding('example.com');
    await ensureClusterDnsRecords(
      'm1',
      'c1',
      { ...address, baseDomain: 'apps.example.com' },
      { cfDnsApiToken: TOKEN }
    );
    expect(written()).toEqual(Array(4).fill('/zones/id-example.com/dns_records'));
    expect(asked()).toEqual(['apps.example.com', 'example.com']);
  });

  it('is the closest one when a deeper and a higher zone both exist', async () => {
    server.answer = holding('example.com', 'apps.example.com');
    await expect(client.getZoneId('eu.apps.example.com')).resolves.toBe('id-apps.example.com');
  });

  it('that no label leads to is named by the whole domain', async () => {
    server.answer = holding();
    await expect(client.getZoneId('apps.example.com')).rejects.toThrow(
      'Cloudflare zone not found for "apps.example.com"'
    );
    expect(asked()).toEqual(['apps.example.com', 'example.com']);
  });
});

describe('the infra push', () => {
  let jobs = 0;
  let restore: () => void;

  beforeEach(() => {
    jobs = 0;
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
    expect(error?.message).toMatch(
      /^The Cloudflare API token cannot be used: Cloudflare refused .*code 10000/
    );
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
    expect(says.warn[0]).toContain('The Cloudflare API token cannot be used: Cloudflare refused');
    expect(says.fail).toEqual([]);
  });

  const pushOfASetup = async () => {
    const step = await resolveStepHandler('pushProvisionedInfra');
    await step({ machine: 'm1', params: {} } as Parameters<typeof step>[0]);
  };

  it('a setup leaves a machine that has a token with the one it has', async () => {
    server.answer = () => REFUSED_TOKEN;
    state.look = () => Promise.resolve(10);
    await pushOfASetup();
    expect([jobs, state.uploads]).toEqual([0, 0]);
    expect(says.warn).toEqual([
      expect.stringMatching(/code 10000.*m1 has a token already and keeps/),
    ]);
    expect(says.fail).toEqual([]);
  });

  it.each([
    ['the connection fails', () => Promise.reject(new Error('no channel'))],
    ['sudo is refused', () => Promise.resolve(1)],
    ['the look ends with a code of its own', () => Promise.resolve(0)],
  ])(
    'a setup that gets no answer to its look, since %s, leaves the machine as it is',
    async (_name, look) => {
      server.answer = () => REFUSED_TOKEN;
      state.look = look;
      await pushOfASetup();
      expect([jobs, state.uploads]).toEqual([0, 0]);
      expect(says.warn).toEqual([
        expect.stringMatching(/code 10000.*m1 could not be asked whether it has a token already/),
      ]);
    }
  );

  /** What Cloudflare never said, though the way to it answers with the same code. */
  const NOT_CLOUDFLARE: Answer = { status: 403, body: '<html>sign in to this network</html>' };

  it('stops at a "no" that is not from Cloudflare, and does not call it a refusal', async () => {
    server.answer = () => NOT_CLOUDFLARE;
    const error = await failure(pushInfraConfig('m1'));
    expect(error?.message).toContain('HTTP 403 and no answer from Cloudflare that can be read');
    expect(error?.message).toContain('Nothing was changed on m1');
    expect(error?.message).not.toContain('refused');
    expect((error as { exitCode?: number }).exitCode).toBe(14);
    expect([jobs, state.uploads, state.looks.length]).toEqual([0, 0, 0]);
  });

  it('a setup takes such a "no" like a refusal', async () => {
    server.answer = () => NOT_CLOUDFLARE;
    state.look = () => Promise.resolve(10);
    await pushOfASetup();
    expect(jobs).toBe(0);
    expect(says.warn).toEqual([expect.stringMatching(/HTTP 403.*m1 has a token already/)]);
  });

  describe('that was handed back still running', () => {
    /** Runs the DNS step as a later command does, with the parameters the push planned. */
    const laterStep = async (push: () => Promise<unknown>) => {
      let planned: { name: string; params?: Record<string, unknown> }[] = [];
      restore();
      restore = installJobDeps((options) => {
        planned = options.jobSteps ?? [];
        return Promise.resolve({ success: true, exitCode: 0, durationMs: 1, state: 'running' });
      });
      server.answer = zoneIsRead(REFUSED_RECORD);
      await push();
      expect([says.warn, says.fail]).toEqual([[], []]);
      const step = await resolveStepHandler('ensureMachineDns');
      const params = planned.find(({ name }) => name === 'ensureMachineDns')?.params;
      return failure(
        Promise.resolve(step({ machine: 'm1', params } as Parameters<typeof step>[0]))
      );
    };

    it('fails its DNS step at a refused record, with the code of the push', async () => {
      const error = await laterStep(() => pushInfraConfig('m1'));
      expect(error?.message).toMatch(/^The DNS records were not all written: .*code 10001/);
      expect((error as { exitCode?: number }).exitCode).toBe(14);
    });

    it('in a setup only says it', async () => {
      await expect(laterStep(pushOfASetup)).resolves.toBeUndefined();
      expect(says.warn).toEqual([expect.stringContaining('code 10001')]);
    });
  });

  it('a setup looks at nothing when Cloudflare could not be asked', async () => {
    server.answer = () => 'hang up';
    state.look = () => Promise.resolve(10);
    await pushOfASetup();
    expect([jobs, state.looks.length]).toEqual([1, 0]);
  });

  // BLOCKER: the look is a shell line for a Linux machine, which a Windows runner has no shell and no grep for.
  describe.skipIf(process.platform === 'win32')('the look, in a real shell', () => {
    const TAKES = 'shift; exec "$@"';
    /** What a setup makes of a router with these settings; `prepare` writes them. `sudo` is a program of the test. */
    const seen = async (prepare: (file: string) => void, sudo = TAKES) => {
      const folder = mkdtempSync(path.join(tmpdir(), 'rdc-router-'));
      const file = path.join(folder, 'config.env');
      const printed: string[] = [];
      state.look = (command) => {
        const line = command.replaceAll(`${WK_OPT_DIR}/proxy/config.env`, file);
        const env = { ...process.env, PATH: `${folder}:${process.env.PATH}` };
        const { status, output } = spawnSync('sh', ['-c', line], { encoding: 'utf8', env });
        printed.push(output.join(''));
        return Promise.resolve(status ?? -1);
      };
      try {
        writeFileSync(path.join(folder, 'sudo'), `#!/bin/sh\n${sudo}\n`, { mode: 0o755 });
        prepare(file);
        server.answer = () => REFUSED_TOKEN;
        await pushOfASetup();
      } finally {
        rmSync(folder, { recursive: true, force: true });
      }
      expect(printed).toEqual(['']);
      if (jobs === 1) return 'none';
      return says.warn[0].includes('could not be asked') ? 'unknown' : 'one';
    };
    const settings = (text: string) => (file: string) => writeFileSync(file, text);

    it.each([
      ['in double quotes', `CERTBOT_EMAIL="a@example.com"\nCF_DNS_API_TOKEN="${TOKEN}"\n`],
      ['in single quotes', `CF_DNS_API_TOKEN='${TOKEN}'\n`],
      ['without quotes', `CF_DNS_API_TOKEN=${TOKEN}\n`],
      ['after a blank', `  CF_DNS_API_TOKEN="${TOKEN}"\n`],
      ['after a tab', `\tCF_DNS_API_TOKEN=${TOKEN}\n`],
      ['after export', `export CF_DNS_API_TOKEN="${TOKEN}"\n`],
      ['with blanks around the sign', `CF_DNS_API_TOKEN = ${TOKEN}\n`],
      ['with a colon', `CF_DNS_API_TOKEN: ${TOKEN}\n`],
      ['beside an empty one', `CF_DNS_API_TOKEN=""\nexport CF_DNS_API_TOKEN=${TOKEN}\n`],
    ])('sees a token %s and prints nothing', async (_name, text) => {
      expect(await seen(settings(text))).toBe('one');
    });

    it.each([
      'CF_DNS_API_TOKEN=""',
      "CF_DNS_API_TOKEN=''",
      'CF_DNS_API_TOKEN=',
      'CF_DNS_API_TOKEN= ',
      'CF_DNS_API_TOKEN="" # none yet',
      'CF_DNS_API_TOKEN=""\r',
      '  export CF_DNS_API_TOKEN=""',
      '# CF_DNS_API_TOKEN="x"',
      '  # export CF_DNS_API_TOKEN="x"',
      'MY_CF_DNS_API_TOKEN="x"',
      'CERTBOT_EMAIL="a@example.com"',
    ])('sees none in %j', async (line) => {
      expect(await seen(settings(`${line}\n`))).toBe('none');
    });

    it.each([
      '"CF_DNS_API_TOKEN"="x"',
      'CF_DNS_API_TOKEN',
      'declare -x CF_DNS_API_TOKEN="x"',
      'PORT=1; CF_DNS_API_TOKEN="x"',
      'CF_DNS_API_TOKEN=" x"',
      'CF_DNS_API_TOKEN=#x',
      'CF_DNS_API_TOKEN="#x"',
      'export CF_DNS_API_TOKEN= #x',
      'CF_DNS_API_TOKEN=""#x',
      'CF_DNS_API_TOKEN=""\n"CF_DNS_API_TOKEN"="x"',
    ])('does not judge %j', async (line) => {
      expect(await seen(settings(`${line}\n`))).toBe('unknown');
    });

    it('sees none where the router has no settings yet', async () => {
      expect(await seen(() => undefined)).toBe('none');
    });

    it('does not know when sudo is refused, though a token is there', async () => {
      expect(await seen(settings(`CF_DNS_API_TOKEN="${TOKEN}"\n`), 'exit 1')).toBe('unknown');
    });

    it('does not know when the settings cannot be read', async () => {
      expect(await seen((file) => mkdirSync(file))).toBe('unknown');
    });
  });

  describe('that writes no DNS records', () => {
    const noToken = { cfDnsApiToken: undefined };
    const domain = (baseDomain?: string) => ({
      machines: { m1: { infra: { ...infra, baseDomain } } },
    });
    const noAddress = { machines: { m1: { infra: { baseDomain: infra.baseDomain } } } };

    it.each([
      ['no token', noToken, /no Cloudflare API token.*infra set m1 --cf-dns-token/],
      ['no address', noAddress, /m1 has no public IPv4 address.*infra set m1 --public-ipv4/],
    ])('says so once with %s, in a push and in a setup', async (_name, change, line) => {
      server.answer = zoneIsRead(REFUSED_RECORD);
      state.config = { ...state.config, ...change };
      await expect(pushInfraConfig('m1')).resolves.toBe(true);
      expect(says.warn).toEqual([expect.stringMatching(line)]);
      says.warn.length = 0;
      await pushOfASetup();
      expect(says.warn).toEqual([expect.stringMatching(line)]);
    });

    it.each([
      ['a .local domain', domain('lan.local')],
      ['no domain', domain()],
      ['a .local domain and no token', { ...domain('lan.local'), ...noToken }],
    ])('says it only with --debug for %s', async (_name, change) => {
      state.config = { ...state.config, ...change };
      await pushInfraConfig('m1');
      expect([says.warn, says.info]).toEqual([[], []]);
      await pushInfraConfig('m1', { debug: true });
      expect(says.warn).toEqual([]);
      expect(says.info).toEqual([expect.stringContaining('.local domain')]);
    });
  });

  it('a DNS step planned by an rdc without this parameter is taken up and only warns, as that rdc did', async () => {
    server.answer = zoneIsRead(REFUSED_RECORD);
    const step = await resolveStepHandler('ensureMachineDns');
    const planned = {
      jobId: 'j',
      machine: 'm1',
      params: { machine: 'm1' },
      state: 'succeeded' as const,
    };
    await expect(Promise.resolve(step(planned))).resolves.toBeUndefined();
    expect(says.warn).toEqual([expect.stringMatching(/^DNS warning: .*code 10001/)]);
  });

  it.each([
    ['no token', { cfDnsApiToken: undefined }],
    ['a .local domain', { machines: { m1: { infra: { ...infra, baseDomain: 'lan.local' } } } }],
  ])('asks nothing with %s', async (_name, change) => {
    state.config = { ...state.config, ...change };
    await expect(pushInfraConfig('m1')).resolves.toBe(true);
    expect(server.calls).toEqual([]);
  });
});
