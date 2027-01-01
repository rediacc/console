/** `machine infra set --public-ipv6 none`: what is saved, which DNS records go, and who is asked. Cloudflare is a server of this test. */
import { Command } from 'commander';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { toContractOption } from '../../../../scripts/lib/contract-options.js';
import {
  type Call,
  CloudflareStandIn,
  ok,
  REFUSED_RECORD,
  REFUSED_TOKEN,
} from '../../../services/__tests__/cloudflare-stand-in.js';

const { cloudflare, state, says } = vi.hoisted(() => ({
  cloudflare: {} as {
    server: import('../../../services/__tests__/cloudflare-stand-in.js').CloudflareStandIn;
  },
  state: {
    infra: {} as Record<string, unknown>,
    token: 'stand-in-token' as string | undefined,
    clusters: {} as Record<string, object>,
    ai: false,
    yes: false,
    answer: undefined as boolean | undefined,
    /** What happened, in its order. */
    steps: [] as string[],
    failsToSave: false,
  },
  says: [] as string[],
}));

vi.mock('node:https', async (actual) => ({
  ...(await actual<typeof import('node:https')>()),
  request: (options: object, onAnswer: never) => cloudflare.server.request(options, onAnswer),
}));
vi.mock('../../../services/core/output.js', () => ({
  outputService: {
    info: (text: string) => says.push(text),
    warn: (text: string) => says.push(text),
    success: (text: string) => says.push(text),
  },
}));
vi.mock('../../../services/config/config-resources.js', () => ({
  configService: {
    getLocalMachine: () => Promise.resolve({ ip: '192.0.2.7', user: 'u', infra: state.infra }),
    getLocalConfig: () => Promise.resolve({ cfDnsApiToken: state.token }),
    setMachineInfra: (_machine: string, change: object) => {
      if (state.failsToSave) return Promise.reject(new Error('the disk is full'));
      state.steps.push('save');
      state.infra = JSON.parse(JSON.stringify({ ...state.infra, ...change })) as typeof state.infra;
      return Promise.resolve();
    },
    listRepositories: () =>
      Promise.resolve([
        { name: 'shop:latest', config: { placement: { machine: 'm1' } } },
        { name: 'shop:test', config: { placement: { machine: 'm1' } } },
        { name: 'wiki:latest', config: { placement: { datastore: 'big' } } },
        { name: 'elsewhere:latest', config: { placement: { machine: 'm2' } } },
        { name: 'unplaced:latest', config: {} },
      ]),
    getCurrent: () =>
      Promise.resolve({
        resources: { clusters: state.clusters },
        state: { datastores: { big: { attachedTo: 'm1' } } },
      }),
  },
}));
vi.mock('../../../utils/ai-asking.js', () => ({ isAiAsking: () => state.ai }));
vi.mock('../../../services/core/request-context.js', async (actual) => ({
  ...(await actual<typeof import('../../../services/core/request-context.js')>()),
  yesGiven: () => state.yes,
}));
vi.mock('../../../utils/prompt.js', async (actual) => ({
  ...(await actual<typeof import('../../../utils/prompt.js')>()),
  askConfirm: () => {
    state.steps.push(`ask after ${says.length} lines`);
    return Promise.resolve(state.answer);
  },
}));
vi.mock('../../../utils/errors.js', async (actual) => ({
  ...(await actual<typeof import('../../../utils/errors.js')>()),
  handleError: (error: unknown) => {
    throw error;
  },
}));

const { registerInfraCommands } = await import('../infra.js');

it('a form takes the word as well: no address alone is asked of the options that can take it', () => {
  const program = new Command('rdc');
  registerInfraCommands(program.command('machine'), program);
  const infra = program.commands[0].commands[0];
  const options = infra.commands.find((one) => one.name() === 'set')?.options ?? [];
  const resolver = { findDescriptionKey: () => null } as unknown as Parameters<
    typeof toContractOption
  >[1];
  const takes = options.filter(({ long }) => /-(ipv4|ipv6|address)$/.test(long ?? ''));
  expect(takes).toHaveLength(3);
  for (const option of takes) {
    expect(toContractOption(option, resolver, 'machine infra set')).not.toHaveProperty('format');
  }
});

const V6 = '2001:db8::7';
const server = new CloudflareStandIn();
/** The records of the zone. */
let zone: { id: string; type: string; name: string; content: string }[] = [];

const standIn = ({ method, path, query }: Call) => {
  if (path === '/zones') return ok(query.get('name') === 'example.com' ? [{ id: 'z1' }] : []);
  if (method === 'DELETE') {
    const id = path.split('/').at(-1);
    state.steps.push(`delete ${id}`);
    zone = zone.filter((one) => one.id !== id);
    return ok({ id });
  }
  const found = zone.filter(
    (one) => one.type === query.get('type') && one.name === query.get('name')
  );
  return ok(found);
};

const set = async (...options: string[]) => {
  const program = new Command('rdc').option('-o, --output <format>', '', 'table').exitOverride();
  registerInfraCommands(program.command('machine'), program);
  await program.parseAsync(['node', 'rdc', 'machine', 'infra', 'set', 'm1', ...options]);
};

const record = (id: string, name: string, content = V6, type = 'AAAA') => ({
  ...{ id, type, content },
  name: `${name}.example.com`,
});
const ids = () => zone.map(({ id }) => id);
const said = () => says.join('\n');

let isTty: boolean | undefined;
beforeAll(async () => {
  cloudflare.server = server;
  await server.start();
});
afterAll(() => server.stop());
beforeEach(() => {
  isTty = process.stdin.isTTY;
  process.stdin.isTTY = false;
  server.calls.length = 0;
  server.answer = standIn;
  says.length = 0;
  Object.assign(state, {
    ...{ infra: { baseDomain: 'example.com', publicIPv4: '192.0.2.7', publicIPv6: V6 } },
    ...{ token: 'stand-in-token', clusters: {}, ai: false, yes: false, answer: undefined },
    ...{ steps: [], failsToSave: false },
  });
  zone = [
    record('v4', 'm1', '192.0.2.7', 'A'),
    record('machine', 'm1'),
    record('below', '*.m1'),
    record('shop', '*.shop.m1'),
    record('wiki', '*.wiki.m1'),
    record('unknown', '*.somebody.m1'),
    record('elsewhere', '*.elsewhere.m2'),
    record('other-machine', 'm2'),
  ];
});
afterEach(() => {
  process.stdin.isTTY = isTty as boolean;
});

describe('the settings', () => {
  it('lose the address, and the push is named as what makes it count', async () => {
    await set('--public-ipv6', 'none');
    expect(state.infra).toEqual({ baseDomain: 'example.com', publicIPv4: '192.0.2.7' });
    expect(said()).toContain('rdc machine infra push m1');
  });

  it.each([[['--public-ipv6', 'none', '--public-ipv4', 'none']], [['--public-ipv4', 'NONE']]])(
    'never lose the last address, and nothing is read or changed then: %j',
    async (options) => {
      if (options.length === 2)
        state.infra = { baseDomain: 'example.com', publicIPv4: '192.0.2.7' };
      const before = { ...state.infra };
      await expect(set(...options)).rejects.toThrow('no public address any more');
      expect(state.infra).toEqual(before);
      expect(server.calls).toEqual([]);
    }
  );

  it('lose an IPv4 address beside a new IPv6 one, and that no records come any more is said', async () => {
    state.infra = { baseDomain: 'example.com', publicIPv4: '192.0.2.7' };
    await set('--public-ipv4', 'none', '--public-ipv6', V6);
    expect(state.infra).toEqual({ baseDomain: 'example.com', publicIPv6: V6 });
    expect(said()).toContain('A records at Cloudflare still have the address 192.0.2.7');
    expect(said()).toContain('only for a machine with a public IPv4 address');
  });

  it.each([[['--public-ipv6', '2001:db8::8']], [['--tcp-ports', '25']]])(
    'control: a change that takes nothing away asks Cloudflare nothing: %j',
    async (options) => {
      await set(...options);
      expect(state.steps).toEqual(['save']);
      expect(server.calls).toEqual([]);
    }
  );

  it('control: an address that is not there is taken away without a word about records', async () => {
    state.infra = { baseDomain: 'example.com', publicIPv4: '192.0.2.7' };
    await set('--public-ipv6', 'none');
    expect(state.steps).toEqual(['save']);
    expect(server.calls).toEqual([]);
  });
});

describe('the DNS records', () => {
  it('go with --yes after the save: those of the machine and of the apps that this config has on it', async () => {
    state.yes = true;
    await set('--public-ipv6', 'none');
    expect(state.steps).toEqual([
      'save',
      'delete machine',
      'delete below',
      'delete shop',
      'delete wiki',
    ]);
    expect(ids()).toEqual(['v4', 'unknown', 'elsewhere', 'other-machine']);
    for (const name of ['m1', '*.m1', '*.shop.m1', '*.wiki.m1']) {
      expect(says).toContain(`Deleted DNS record: AAAA ${name}.example.com`);
    }
    expect(said()).toContain('that this config does not have on m1 are left');
    expect(said()).not.toContain('somebody');
  });

  it('go for a cluster whose control node the machine is, and only the one with this address', async () => {
    state.yes = true;
    const pools = [{ name: 'main', role: 'k8s-server' }];
    state.clusters = {
      prod: { controlNode: 'm1', pools },
      far: { controlNode: 'm2', pools },
      empty: { pools: [] },
    };
    zone = [
      record('here', 'prod.m1'),
      record('second', 'prod.m1', '2001:db8::99'),
      record('names', '*.prod.m1'),
      record('far', 'far.m2'),
    ];
    await set('--public-ipv6', 'none');
    expect(ids()).toEqual(['second', 'far']);
  });

  it('stay when they have another address or type, and are no fault then', async () => {
    state.yes = true;
    zone = [
      record('other-address', 'm1', '2001:db8::99'),
      record('other-type', '*.m1', '192.0.2.7', 'A'),
    ];
    await set('--public-ipv6', 'none');
    expect(ids()).toEqual(['other-address', 'other-type']);
    expect(said()).not.toMatch(/2001:db8::99|not deleted|still have/);
  });

  it('are known in every spelling of the address', async () => {
    state.yes = true;
    zone = [record('long', 'm1', '2001:0DB8:0:0:0:0:0:7')];
    await set('--public-ipv6', 'none');
    expect(ids()).toEqual([]);
  });

  it('stay when somebody has changed one since it was read', async () => {
    state.yes = true;
    zone = [record('machine', 'm1'), record('below', '*.m1')];
    server.answer = (call) => {
      if (state.steps.includes('save'))
        zone = zone.map((one) => (one.id === 'machine' ? { ...one, content: '2001:db8::1' } : one));
      return standIn(call);
    };
    await set('--public-ipv6', 'none');
    expect(ids()).toEqual(['machine']);
    expect(said()).toContain('AAAA record m1.example.com has another address by now and stays');
  });

  it('are named when Cloudflare refuses one, and the others go', async () => {
    state.yes = true;
    server.answer = (call) =>
      call.method === 'DELETE' && call.path.endsWith('/machine') ? REFUSED_RECORD : standIn(call);
    await set('--public-ipv6', 'none');
    expect(ids()).toEqual(['v4', 'machine', 'unknown', 'elsewhere', 'other-machine']);
    expect(said()).toContain('DNS record not deleted: AAAA m1.example.com');
  });

  it('stay when the settings are not saved', async () => {
    state.yes = true;
    state.failsToSave = true;
    await expect(set('--public-ipv6', 'none')).rejects.toThrow('the disk is full');
    expect(state.steps).toEqual([]);
    expect(zone).toHaveLength(8);
  });
});

describe('a question', () => {
  it('names the records first, and a yes deletes them after the save', async () => {
    process.stdin.isTTY = true;
    state.answer = true;
    await set('--public-ipv6', 'none');
    expect(says.slice(1, 5)).toEqual(
      ['m1', '*.m1', '*.shop.m1', '*.wiki.m1'].map((name) => `  AAAA ${name}.example.com -> ${V6}`)
    );
    expect(state.steps.slice(0, 3)).toEqual(['ask after 5 lines', 'save', 'delete machine']);
  });

  it.each([
    ['a no at the terminal', () => Object.assign(state, { answer: false })],
    ['nobody at a terminal', () => void (process.stdin.isTTY = false)],
    ['an AI, whatever it says', () => Object.assign(state, { ai: true, yes: true })],
  ])(
    'leaves them for %s: the address goes, and they are named with the command',
    async (_who, as) => {
      process.stdin.isTTY = true;
      as();
      await set('--public-ipv6', 'none');
      expect(state.infra).not.toHaveProperty('publicIPv6');
      expect(zone).toHaveLength(8);
      expect(said()).toContain(
        `still have the address ${V6}: m1.example.com, *.m1.example.com, *.shop.m1.example.com, *.wiki.m1.example.com`
      );
      expect(said()).toContain(
        `rdc machine infra set m1 --public-ipv6 ${V6}, then: rdc machine infra set m1 --public-ipv6 none --yes`
      );
    }
  );
});

describe('records that nobody could read', () => {
  it.each([
    ['no token', () => Object.assign(state, { token: undefined }), 'has no Cloudflare API token'],
    ['a refused token', () => void (server.answer = () => REFUSED_TOKEN), 'Authentication error'],
  ])('are named as possible, with the reason: %s', async (_why, make, reason) => {
    state.yes = true;
    make();
    await set('--public-ipv6', 'none');
    expect(state.infra).not.toHaveProperty('publicIPv6');
    expect(said()).toContain(reason);
    expect(said()).toContain(
      'can still have the address: m1.example.com, *.m1.example.com, *.shop.m1'
    );
    expect(zone).toHaveLength(8);
  });

  it.each(['apps.local', undefined])(
    'control: nothing is said of them for the domain %s',
    async (baseDomain) => {
      state.infra = { ...state.infra, baseDomain };
      await set('--public-ipv6', 'none');
      expect(server.calls).toEqual([]);
      expect(said()).not.toContain('records');
    }
  );
});
