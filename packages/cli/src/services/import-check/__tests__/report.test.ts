import { describe, expect, it, vi } from 'vitest';
import { outputService } from '../../core/output.js';
import type { Acceptance, AcceptanceCheck } from '../accept.js';
import { parseFacts } from '../facts.js';
import { renderReport } from '../render.js';
import { checkFacts } from '../report.js';
import type { AppReport, ImportReport } from '../types.js';

const CANARY = 'CANARY-value-7f3a';

/** A record as the collect script prints it. */
const record = (type: string, ...fields: string[]): string =>
  [type, ...fields.map((f) => Buffer.from(f).toString('base64'))].join('\t');

function container({ env = [], ...over }: { env?: string[]; [key: string]: unknown }): string {
  const names = record('env', `id-${String(over.name)}`, env.join('\n'));
  return `${containerRecord(over)}\n${names}`;
}

function containerRecord(over: Record<string, unknown>): string {
  return record(
    'container',
    JSON.stringify({
      id: `id-${String(over.name)}`,
      name: `/${String(over.name)}`,
      state: 'running',
      image: 'nginx:1.27',
      imageId: 'sha256:web',
      user: '',
      project: null,
      service: null,
      workingDir: null,
      configFiles: null,
      stack: null,
      pod: null,
      mounts: [],
      ports: {},
      networks: ['bridge', null],
      restart: 'no',
      privileged: false,
      pid: '',
      ipc: 'private',
      uts: '',
      capAdd: null,
      devices: null,
      securityOpt: null,
      runtime: 'runc',
      networkMode: 'bridge',
      ...over,
    })
  );
}

const image = (id: string, digests = 1): string[] => [
  record(
    'image',
    JSON.stringify({ id, os: 'linux', architecture: 'amd64', size: 1024 ** 3, digests })
  ),
  record('imageuser', id, ''),
];

const BASE = [
  record('system', 'Linux', 'x86_64', 'Ubuntu 26.04', 'yes'),
  record('docker', 'ok', '29.0.0', 'linux', 'inactive'),
];

const SHOP = `
services:
  web:
    image: nginx:1.27
    ports: ["8080:80"]
    environment: { INLINE_TOKEN: ${CANARY} }
    command: --password=${CANARY}
    volumes:
      - /srv/shop/html:/html:ro
      - /srv/conf/extra.conf:/etc/extra.conf:ro
  db:
    image: postgres:16
    environment: ["POSTGRES_PASSWORD=${CANARY}"]
    volumes: [pgdata:/var/lib/postgresql/data]
volumes: { pgdata: }
`;

const compose = (
  name: string,
  service: string,
  over: { env?: string[]; [key: string]: unknown } = {}
): string =>
  container({
    name,
    service,
    project: 'shop',
    workingDir: '/srv/shop',
    configFiles: '/srv/shop/docker-compose.yml',
    ...over,
  });

const shopRecords = (text = SHOP): string[] => [
  ...BASE,
  compose('shop-db-1', 'db', {
    image: 'postgres:16',
    imageId: 'sha256:db',
    env: ['POSTGRES_PASSWORD'],
    mounts: [
      {
        Type: 'volume',
        Name: 'shop_pgdata',
        Source: '/var/lib/docker/volumes/shop_pgdata/_data',
        Destination: '/var/lib/postgresql/data',
      },
    ],
  }),
  compose('shop-web-1', 'web', { env: ['INLINE_TOKEN'] }),
  ...image('sha256:web'),
  ...image('sha256:db'),
  record('size', '/srv/shop', '2048'),
  record('size', '/srv/conf/extra.conf', '4'),
  record('path', '/srv/conf/extra.conf', 'file'),
  record('size', '/var/lib/docker/volumes/shop_pgdata/_data', '4096'),
  record('compose', '/srv/shop/docker-compose.yml', text),
];

/** Stands in for renet: refuses an absolute bind (softly), and privileged mode and the docker socket (hard). The real rule is tested in renet. */
const fakeRenet: AcceptanceCheck = (text) => {
  const answer: Acceptance = { denials: [] };
  const services = /^\s*\{/.test(text)
    ? (
        JSON.parse(text) as {
          services: Record<string, { volumes?: string[]; privileged?: boolean }>;
        }
      ).services
    : {};
  for (const [service, s] of Object.entries(services)) {
    const deny = (field: string, tier: string) =>
      answer.denials.push({
        service,
        field,
        tier,
        message: `${field} refused`,
        kind: 'gate_refused',
      });
    if (s.privileged) deny('Privileged', 'hard');
    for (const v of s.volumes ?? []) if (v.startsWith('/')) deny('Binds', 'soft');
  }
  return Promise.resolve(answer);
};

async function run(records: string[], accept: AcceptanceCheck = fakeRenet): Promise<ImportReport> {
  const facts = parseFacts([...records, record('end')].join('\n'));
  if (!facts) throw new Error('the records did not end');
  const result = await checkFacts(facts, {
    source: { ssh: 'admin@192.0.2.10', port: 2222 },
    target: 'server-1',
    accept,
  });
  return {
    schemaVersion: 1,
    source: {
      kind: 'machine',
      name: 'old',
      os: 'Linux',
      architecture: 'x86_64',
      distribution: '',
      docker: { status: 'ok', version: '' },
    },
    ...result,
    checklist: [],
  };
}

const codes = (app: AppReport): string[] => app.changes.map((c) => `${c.service}:${c.code}`);

describe('a compose app with a database', () => {
  it('is planned with every change, the data outside the project and a stop before the copy', async () => {
    const [app] = (await run(shopRecords())).apps;
    expect(app.verdict).toBe('needs-changes');
    expect(app.databases).toEqual([{ service: 'db', engine: 'PostgreSQL', running: true }]);
    expect(codes(app)).toEqual(['web:absolutePath', 'web:hostPath', 'web:ports', 'db:volume']);
    expect(app.secretNames).toEqual(['INLINE_TOKEN', 'POSTGRES_PASSWORD']);
    const steps = app.plan?.steps ?? [];
    expect(steps.map((s) => s.code)).toEqual([
      'stop',
      'prepare',
      'copy',
      'copy',
      'copy',
      'start',
      'dump',
      'edit',
      'create',
      'preview',
      'upload',
      'ownership',
      'up',
      'verify',
    ]);
    // The database stops last and is the one kind of step that touches the source.
    expect(steps[0].command).toBe("docker stop 'shop-web-1' 'shop-db-1'");
    expect(steps.filter((s) => s.changesSource).map((s) => s.code)).toEqual(['stop', 'start']);
    const copies = steps.filter((s) => s.code === 'copy').map((s) => s.command);
    expect(copies[1]).toContain("/srv/conf/extra.conf' './shop/data/extra.conf'");
    expect(copies[2]).toContain("/_data/' './shop/data/pgdata/'");
    expect(copies[0]).toContain('ssh -p 2222');
    // Two 1 GiB images and 6 MiB of data: 1.5 times that, plus 2 GiB.
    expect(app.plan).toMatchObject({ size: '6G', sizeComplete: true, repository: 'shop' });
  });

  it('marks the commands an agent needs an opt-in for, from the CLI contract', async () => {
    const [app] = (await run(shopRecords())).apps;
    const optIn = Object.fromEntries((app.plan?.steps ?? []).map((s) => [s.code, s.agentOptIn]));
    expect(optIn).toMatchObject({
      create: true,
      upload: true,
      up: true,
      verify: false,
      stop: false,
    });
  });

  it('gives no verdict when the rules could not be checked', async () => {
    const [app] = (await run(shopRecords(), () => Promise.resolve(undefined))).apps;
    expect(app).toMatchObject({ verdict: 'unknown', plan: null, acceptance: { checked: false } });
    expect(app.reasons.map((r) => r.code)).toEqual(['checkNotRun']);
  });

  it('gives no verdict for a file it cannot read, combine or resolve', async () => {
    const unreadable = shopRecords().filter((r) => !r.startsWith('compose\t'));
    const broken = shopRecords('services: [');
    const extended = shopRecords(
      'services: { web: { extends: { file: base.yml, service: web } } }'
    );
    const variable = shopRecords(
      'services: { web: { image: x, volumes: ["${DATA_DIR}/files:/files"] } }'
    );
    for (const [records, code] of [
      [unreadable, 'composeUnreadable'],
      [broken, 'composeUnreadable'],
      [extended, 'composeStructure'],
      [variable, 'unresolvedPath'],
    ] as const) {
      const [app] = (await run(records)).apps;
      expect(app).toMatchObject({ verdict: 'unknown', plan: null });
      expect(app.reasons.map((r) => r.code)).toContain(code);
    }
  });

  it('cannot move when renet still refuses the changed file', async () => {
    const [app] = (await run(shopRecords('services: { web: { image: x, privileged: true } }')))
      .apps;
    expect(app).toMatchObject({ verdict: 'cannot-move', plan: null });
    expect(app.acceptance.afterChanges).toEqual(['web: Privileged refused']);
  });

  it('reports an unmeasured volume as unknown and the size as a lower bound', async () => {
    const [app] = (
      await run(
        shopRecords().filter(
          (r) => !r.includes(record('size', '/var/lib/docker/volumes/shop_pgdata/_data', '4096'))
        )
      )
    ).apps;
    expect(app.data.find((d) => d.source === 'pgdata')?.sizeBytes).toBeNull();
    expect(app.plan?.sizeComplete).toBe(false);
  });

  it('names a volume the image declares and the compose file does not mention', async () => {
    const text = 'services: { db: { image: "postgres:16" } }';
    const [app] = (await run(shopRecords(text))).apps;
    expect(codes(app)).toEqual(['db:undeclaredVolume']);
  });
});

describe('plain containers', () => {
  const records = [
    ...BASE,
    container({
      name: 'api',
      env: ['API_KEY'],
      networks: ['shared', null],
      ports: { '80/tcp': [{ HostIp: '127.0.0.1', HostPort: '8080' }] },
    }),
    record('command', 'id-api', 'same'),
    container({
      name: 'cache',
      image: 'redis:7',
      imageId: 'sha256:local',
      env: ['API_KEY'],
      networks: ['shared', null],
      mounts: [
        { Type: 'volume', Name: 'a'.repeat(64), Source: '/v/anon/_data', Destination: '/data' },
      ],
    }),
    record('command', 'id-cache', 'changed'),
    container({
      name: 'socket',
      mounts: [
        { Type: 'bind', Source: '/var/run/docker.sock', Destination: '/var/run/docker.sock' },
      ],
    }),
    record('command', 'id-socket', 'same'),
    ...image('sha256:web'),
    ...image('sha256:local', 0),
  ];

  it('are grouped by their network and drafted from names alone', async () => {
    const apps = (await run(records)).apps;
    expect(apps.map((a) => a.name)).toEqual(['shared', 'socket']);
    const [app] = apps;
    expect(app.verdict).toBe('needs-changes');
    // One name with a value in each container becomes two variables.
    expect(app.plan?.compose).toContain('API_KEY: ${API_KEY}');
    expect(app.plan?.compose).toContain('API_KEY: ${CACHE_API_KEY}');
    expect(app.plan?.compose).toContain('./data/cache-data:/data');
    expect(app.plan?.compose).not.toContain('PATH');
    expect(codes(app)).toEqual(
      expect.arrayContaining(['null:newCompose', 'null:localImage', 'cache:command', 'api:ports'])
    );
    expect(codes(app)).not.toContain('api:command');
  });

  it('get the socket of the repository instead of the system one', async () => {
    const app = (await run(records)).apps[1];
    expect(codes(app)).toContain('socket:dockerSocket');
    expect(app.plan?.compose).toContain('${DOCKER_SOCKET}:/var/run/docker.sock');
  });
});

describe('services outside containers', () => {
  const records = [
    record('system', 'Linux', 'x86_64', '', 'no'),
    record('docker', 'refused', '', '', ''),
    record('systemd', 'yes'),
    record(
      'unit',
      'shop.service',
      '/etc/systemd/system/shop.service',
      '/opt/shop',
      '/opt/shop/bin/server'
    ),
    record(
      'unit',
      'postgresql@16-main.service',
      '/usr/lib/systemd/system/postgresql@.service',
      '',
      '/usr/bin/pg_ctlcluster'
    ),
    record('unit', 'cron.service', '/usr/lib/systemd/system/cron.service', '', '/usr/sbin/cron'),
    record('listener', '0.0.0.0:3000', 'server', '0::/system.slice/shop.service'),
    record('listener', '0.0.0.0:9999', 'python3', '0::/user.slice/session.scope'),
    record('listener', '[::]:7777', '', ''),
  ];

  it('need a container first, get no plan, and leave unexplained ports named', async () => {
    const result = await run(records);
    expect(result.apps.map((a) => [a.name, a.verdict, a.plan])).toEqual([
      ['shop', 'needs-container', null],
      ['postgresql@16-main', 'needs-container', null],
    ]);
    expect(result.apps[0].ports[0].hostPort).toBe('3000');
    expect(result.apps[1].databases).toEqual([
      { service: 'postgresql@16-main', engine: 'PostgreSQL', running: true },
    ]);
    expect(result.listeners).toEqual([
      { address: '[::]', port: 7777, process: null },
      { address: '0.0.0.0', port: 9999, process: 'python3' },
    ]);
    expect(result.notSeen.map((n) => n.code)).toEqual(
      expect.arrayContaining(['dockerRefused', 'notRoot', 'systemServices', 'always'])
    );
  });
});

describe('the output', () => {
  it('holds no secret value, as JSON or as text', async () => {
    const report = await run(shopRecords());
    const text: string[] = [];
    const take = (s: unknown) => void text.push(String(s));
    vi.spyOn(outputService, 'report').mockImplementation(take);
    vi.spyOn(outputService, 'print').mockImplementation(take);
    renderReport(report);
    vi.restoreAllMocks();
    expect(text.join('\n')).toContain('POSTGRES_PASSWORD');
    expect(text.join('\n')).not.toContain(CANARY);
    expect(JSON.stringify(report)).not.toContain(CANARY);
  });

  it('answers first with one line per app, then the details, then what was not checked', async () => {
    const text: string[] = [];
    const take = (s: unknown) => void text.push(String(s));
    vi.spyOn(outputService, 'report').mockImplementation(take);
    vi.spyOn(outputService, 'print').mockImplementation(take);
    renderReport(await run(shopRecords()));
    vi.restoreAllMocks();
    const at = (part: string): number => text.findIndex((line) => line.includes(part));
    expect(text[3]).toBe(
      '  - shop: needs changes. A repository accepts the compose file after 4 changes.'
    );
    expect(at('Changes to the compose file')).toBeGreaterThan(3);
    expect(at('Steps (nothing')).toBeGreaterThan(at('Changes to the compose file'));
    expect(at('Not checked')).toBeGreaterThan(at('Steps (nothing'));
  });

  it('is refused when the script was cut short', () => {
    expect(parseFacts(BASE.join('\n'))).toBeUndefined();
  });
});
