import { spawnSync } from 'node:child_process';
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { BlueprintSource } from '@rediacc/shared/blueprint';
import { afterEach, describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import {
  DIGEST,
  mailSource,
  observabilitySource,
  webSource,
} from '../../../../../shared/src/blueprint/__tests__/fixtures.js';
import { blueprintSchema } from '../../../../../shared/src/blueprint/manifest.js';
import type { ComposeService, Fragment } from '../blocks.js';
import { type ComposeInput, composeBlueprint, joinFragments } from '../compose.js';

const compose = (source: BlueprintSource, input: ComposeInput = {}) =>
  composeBlueprint(blueprintSchema.parse(source), input);

const webInput: ComposeInput = { answers: { admin_email: 'me@example.com' } };
const mailInput: ComposeInput = {
  answers: { first_mailbox: 'me@example.com' },
  publicHost: 'mail.example.com',
};
const setInput: ComposeInput = { given: { metrics_days: '15' } };

type Block = BlueprintSource['blocks'][number];

/** The smallest manifest around some blocks: one program that keeps one folder. */
function around(blocks: Block[], change: Partial<BlueprintSource> = {}): BlueprintSource {
  const base = observabilitySource();
  return {
    ...base,
    kind: 'web',
    answers: { ...base.answers, web_port: 8080, data: [], names: {} },
    blocks: [
      ...blocks,
      ...(blocks.some((b) => b.use === 'web') ? [] : [web]),
      ...(blocks.some((b) => b.use === 'health') ? [] : [health]),
    ],
    firstAdmin: { how: 'no_admin' },
    ...change,
  };
}

const image = (name: string) => `${name}@${DIGEST}`;
const web: Block = {
  use: 'web',
  id: 'app',
  image: image('example/app:1.0'),
  port: 8080,
  public: true,
  kept: [{ folder: 'app', in: '/srv/app' }],
};
const health: Block = { use: 'health', program: 'app', withinSeconds: 60, command: ['true'] };
const passwords = (...ids: string[]): Block => ({ use: 'passwords', ids });

const GOLDEN: Record<string, () => ReturnType<typeof compose>> = {
  web: () =>
    compose(
      around(
        [
          {
            ...web,
            env: { TITLE: '{{ask:title}}', URL: '{{address:url}}' },
            files: [{ file: 'app.conf', in: '/etc/app.conf' }],
            user: '1000:1000',
            kept: [{ folder: 'app', in: '/srv/app', owner: '1000:1000' }],
          } as Block,
        ],
        { asks: [{ id: 'title', label: 'Which title?', default: 'Hello' }] }
      ),
      { publicHost: 'app.example.com' }
    ),
  'extra-port': () =>
    compose(
      around(
        [
          web,
          { use: 'extra_port', program: 'app', port: 2222, protocol: 'tcp', public: true },
          { use: 'extra_port', program: 'app', port: 2223, protocol: 'tcp', public: true },
          { use: 'extra_port', program: 'app', port: 3478, protocol: 'udp', public: true },
          { use: 'extra_port', program: 'app', port: 9000, protocol: 'tcp' },
        ],
        {
          answers: {
            ...around([]).answers,
            ports: ['2222/tcp', '2223/tcp', '3478/udp'],
          },
        }
      )
    ),
  postgresql: () =>
    compose(
      around(
        [
          {
            use: 'postgresql',
            id: 'db',
            image: image('postgres:18.1'),
            database: 'app',
            user: 'app',
            password: 'db',
          },
          {
            ...web,
            after: ['db'],
            env: { DATABASE_URL: 'postgresql://app:{{password:db}}@db:5432/app' },
          } as Block,
          passwords('db'),
        ],
        { kind: 'web_with_database' }
      )
    ),
  mariadb: () =>
    compose(
      around(
        [
          {
            use: 'mariadb',
            id: 'db',
            image: image('mariadb:11.8'),
            database: 'app',
            user: 'app',
            password: 'db',
            rootPassword: 'root',
          },
          passwords('db', 'root'),
        ],
        { kind: 'web_with_database' }
      )
    ),
  redis: () =>
    compose(
      around([
        { use: 'redis', id: 'cache', image: image('redis:8.2'), password: 'cache' },
        passwords('cache'),
      ])
    ),
  process: () =>
    compose(
      around([
        { ...web, env: { MODE: 'web' } } as Block,
        {
          use: 'process',
          id: 'worker',
          sameAs: 'app',
          command: ['worker', '--queue', 'mail'],
          env: { MODE: 'worker' },
        },
      ])
    ),
  timer: () =>
    compose(
      around([
        web,
        {
          use: 'timer',
          id: 'cron',
          sameAs: 'app',
          everyMinutes: 5,
          command: ['app', 'cron', "it's $HOME"],
        },
      ])
    ),
  passwords: () =>
    compose(
      around([
        { ...web, env: { ADMIN_PASSWORD: '{{password:admin}}' } } as Block,
        passwords('admin'),
      ])
    ),
  health: () =>
    compose(
      around([
        web,
        {
          use: 'health',
          program: 'app',
          withinSeconds: 90,
          with: 'wget',
          port: 8080,
          path: '/health?full=1',
        },
      ])
    ),
  rediaccfile: () => compose(webSource(), webInput),
  'several-programs': () => compose(observabilitySource(), setInput),
  'ordered-steps': () => compose(mailSource(), mailInput),
};

const service = (text: string, name: string) => parse(text).services[name];

describe('golden files', () => {
  it.each(Object.keys(GOLDEN))('%s', async (name) => {
    const result = GOLDEN[name]();
    await expect(result.compose).toMatchFileSnapshot(`golden/${name}.compose.txt`);
    await expect(result.rediaccfile).toMatchFileSnapshot(`golden/${name}.rediaccfile.txt`);
  });

  it.each(Object.keys(GOLDEN))('%s asks for no rights and stays in the repository', (name) => {
    const services = Object.values(parse(GOLDEN[name]().compose).services) as object[];
    for (const one of services) {
      const text = JSON.stringify(one);
      expect(text).not.toMatch(/privileged|docker\.sock|network_mode|cap_add|devices|"pid"|"ipc"/);
      for (const volume of (one as { volumes?: string[] }).volumes ?? []) {
        expect(volume).toMatch(/^\.\/(?:data|files)\/[^:]+:\/[^:]+(?::ro)?$/);
      }
    }
  });
});

describe('the joiner refuses what no block may ask for', () => {
  const planted = (add: object): Fragment => ({
    services: { app: { image: image('example/app:1.0'), ...add } },
  });

  it.each([
    ['a label renet sets', { labels: { 'rediacc.service_ip': '127.0.0.2' } }],
    ['the label for a host service', { labels: { 'rediacc.install_as': 'systemd' } }],
    ['a routing rule of its own', { labels: { 'traefik.enable': 'true' } }],
  ])('%s', (_name, add) => {
    expect(() => joinFragments([planted(add)])).toThrow(/label/);
  });

  it.each([
    ['privileged mode', { privileged: true }],
    ['the host network', { network_mode: 'host' }],
    ['the Docker socket', { volumes: ['/var/run/docker.sock:/var/run/docker.sock'] }],
    ['a folder above the repository', { volumes: ['./data/../../x:/x'] }],
    ['an image without digest', { image: 'example/app:1.0' }],
  ])('%s', (_name, add) => {
    expect(() => joinFragments([planted(add)])).toThrow();
  });

  it('accepts the plain fragment, and refuses two values for one field', () => {
    expect(() => joinFragments([planted({})])).not.toThrow();
    expect(() =>
      joinFragments([planted({ user: '1' }), { services: { app: { user: '2' } } }])
    ).toThrow(/user/);
  });
});

describe('values from outside', () => {
  const HOSTILE = [
    'a: b # c',
    '"; rm -rf / #',
    "it's `id` $(id) ${HOME} $HOME",
    '\\" - x: y',
    '{{password:db}}',
    '- !!binary x',
    '*anchor &anchor <<',
    '1_000',
    'no',
    'ünïcödé ✓',
  ] as const;

  it.each(HOSTILE)('%s arrives as it was typed', (value) => {
    const result = compose(webSource(), { answers: { ...webInput.answers, site_title: value } });
    // Compose reads "$$" as one "$" and leaves no other variable of the value.
    const setting = service(result.compose, 'setup').environment.SITE_TITLE as string;
    expect(setting.replaceAll('$$', '')).not.toContain('$');
    expect(setting.replaceAll('$$', '$')).toBe(value);
    expect(Object.keys(parse(result.compose).services)).toEqual(['db', 'app', 'cron', 'setup']);
    expect(result.rediaccfile).toBe(compose(webSource(), webInput).rediaccfile);
  });

  it.each([
    ['a line break', { answers: { admin_email: 'a\nb' } }],
    ['a line separator', { answers: { admin_email: 'a\u2028b' } }],
    ['a value of 201 characters', { answers: { admin_email: 'x'.repeat(201) } }],
    ['a missing answer', {}],
    ['an answer to no question', { answers: { ...webInput.answers, other: 'x' } }],
    ['a host name with a slash', { ...webInput, publicHost: 'a.example.com/x' }],
    ['a variable of the engine', { answers: { ...webInput.answers, site_title: '$SERVICE_IP' } }],
  ])('refuses %s', (_name, input) => {
    expect(() => compose(webSource(), input)).toThrow();
  });

  it('refuses an answer outside the choices', () => {
    const source = webSource();
    source.asks[0] = { id: 'site_title', label: 'Which?', choices: ['a', 'b'], default: 'a' };
    const answer = (site_title: string) => () =>
      compose(source, { answers: { ...webInput.answers, site_title } });
    expect(answer('b')).not.toThrow();
    expect(answer('c')).toThrow(/site_title/);
  });

  it('refuses an answer that would be read as an option of the command', () => {
    const source = around([{ ...web, command: ['serve', '{{ask:title}}'] } as Block], {
      asks: [{ id: 'title', label: 'Which title?' }],
    });
    expect(() => compose(source, { answers: { title: 'x' } })).not.toThrow();
    expect(() => compose(source, { answers: { title: '--allow-root' } })).toThrow(/title/);
  });

  it('refuses a missing given value, and leaves the address out while there is none', () => {
    expect(() => compose(observabilitySource())).toThrow(/metrics_days/);
    const grafana = service(compose(observabilitySource(), setInput).compose, 'grafana');
    expect(grafana.environment).not.toHaveProperty('GF_SERVER_ROOT_URL');
  });

  it('keeps a secret answer out of every text and names its variable', () => {
    const source = around([{ ...web, env: { TOKEN: '{{ask:token}}' } } as Block], {
      asks: [{ id: 'token', label: 'The token', secret: true }],
    });
    const result = compose(source);
    expect(result.secrets).toEqual([{ ask: 'token', variable: 'SECRET_TOKEN' }]);
    expect(service(result.compose, 'app').environment.TOKEN).toBe('${SECRET_TOKEN}');
    expect(() => compose(source, { answers: { token: 'planted-token' } })).toThrow(
      expect.objectContaining({ message: expect.not.stringContaining('planted-token') })
    );
  });
});

describe('what the installer gets beside the texts', () => {
  it('names the fixed files, the first admin and the steps of its own', () => {
    expect(compose(observabilitySource(), setInput).files).toEqual([
      'prometheus.yml',
      'loki.yml',
      'collector.yml',
      'datasources.yml',
    ]);
    const mail = compose(mailSource(), mailInput);
    expect(mail.firstAdmin).toEqual({ user: 'me@example.com', variable: 'PASSWORD_MAILBOX' });
    expect(mail.installerSteps).toEqual([
      { id: 'certificate', installer: 'certificate-into-app', mark: 'data/.steps/certificate' },
      { id: 'dns-records', installer: 'mail-dns-records', mark: 'data/.steps/dns-records' },
    ]);
  });
});

/** The Rediaccfile runs in bash, with stand-ins for renet and docker that write down how they were called. */
describe('the Rediaccfile at work', () => {
  const made: string[] = [];
  afterEach(() => {
    for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
  });

  function repository(rediaccfile: string) {
    const root = mkdtempSync(path.join(tmpdir(), 'blueprint-'));
    made.push(root);
    const bin = path.join(root, 'bin');
    const repo = path.join(root, 'repo');
    mkdirSync(bin);
    mkdirSync(repo);
    const program = (name: string, body: string) => {
      writeFileSync(path.join(bin, name), `#!/bin/bash\n${body}\n`);
      chmodSync(path.join(bin, name), 0o755);
    };
    program(
      'renet',
      'printf "%s|" "$@" >> "$LOG"; echo >> "$LOG"\nif [[ -n "$FAIL" && "$*" == *"$FAIL"* ]]; then cat .env; exit 1; fi\nif [[ "$*" == *" exec "* || "$*" == *" run "* ]]; then cat .env; fi'
    );
    program('docker', '[[ -n "$ABSENT" && "$*" == *"=$ABSENT "* ]] || echo "$STATUS"');
    writeFileSync(path.join(repo, 'Rediaccfile'), rediaccfile);
    const log = path.join(root, 'calls');
    const run = (name: string, env: Record<string, string> = {}) => {
      writeFileSync(log, '');
      const result = spawnSync('bash', ['-c', `source ./Rediaccfile && ${name}`], {
        cwd: repo,
        encoding: 'utf8',
        env: {
          PATH: `${bin}:${process.env.PATH}`,
          LOG: log,
          FAIL: '',
          STATUS: '',
          ABSENT: '',
          ...env,
        },
      });
      return {
        code: result.status,
        output: result.stdout + result.stderr,
        calls: readFileSync(log, 'utf8').trim().split('\n').filter(Boolean),
      };
    };
    const secrets = () =>
      readFileSync(path.join(repo, '.env'), 'utf8')
        .trim()
        .split('\n')
        .map((entry) => entry.split('='));
    return { repo, run, secrets };
  }

  it('makes the passwords once, readable by the owner alone, and prints none', () => {
    const { repo, run, secrets } = repository(compose(webSource(), webInput).rediaccfile);
    const first = run('up');
    expect(first.output + first.code).toMatch(/0$/);
    const before = secrets();
    expect(before.map(([name]) => name)).toEqual([
      'PASSWORD_DB',
      'PASSWORD_DB_ROOT',
      'PASSWORD_ADMIN',
    ]);
    expect(new Set(before.map(([, value]) => value)).size).toBe(3);
    expect(statSync(path.join(repo, '.env')).mode & 0o777).toBe(0o600);
    // The stand-in for the step prints the whole password file, as a careless tool could.
    for (const [, value] of before) {
      expect(value).toMatch(/^[a-f0-9]{48}$/);
      expect(first.output).not.toContain(value);
    }
    expect(statSync(path.join(repo, 'data/.steps/first-admin.log')).mode & 0o777).toBe(0o600);
    expect(run('up').code).toBe(0);
    expect(secrets()).toEqual(before);
  });

  it('runs a step once, after the start, and again when it failed', () => {
    const { repo, run } = repository(compose(webSource(), webInput).rediaccfile);
    const failed = run('up', { FAIL: 'wp core install' });
    expect(failed.code).toBe(1);
    expect(failed.output).toContain('The step first-admin failed.');
    expect(existsSync(path.join(repo, 'data/.steps/first-admin'))).toBe(false);
    const again = run('up');
    expect(again.code).toBe(0);
    const start = again.calls.findIndex((call) => call.includes('|up|-d|'));
    const step = again.calls.findIndex((call) => call.includes('wp core install'));
    expect(start).toBeGreaterThanOrEqual(0);
    expect(step).toBeGreaterThan(start);
    expect(run('up').calls.some((call) => call.includes('wp core install'))).toBe(false);
  });

  it('stops at a step of the installer and goes on when its mark is there', () => {
    const { repo, run } = repository(compose(mailSource(), mailInput).rediaccfile);
    const mailbox = (calls: string[]) => calls.some((call) => call.includes('setup email add'));
    const waiting = run('up');
    expect(waiting.code).toBe(0);
    expect(waiting.output).toContain('The step certificate waits for the installer.');
    expect(mailbox(waiting.calls)).toBe(false);
    writeFileSync(path.join(repo, 'data/.steps/certificate'), '');
    const onward = run('up');
    expect(mailbox(onward.calls)).toBe(true);
    expect(onward.output).toContain('The step dns-records waits for the installer.');
  });

  it('does not start without the secret answers', () => {
    const { repo, run } = repository(
      compose(
        around([{ ...web, env: { TOKEN: '{{ask:token}}' } } as Block], {
          asks: [{ id: 'token', label: 'The token', secret: true }],
        })
      ).rediaccfile
    );
    const refused = run('up');
    expect(refused.code).toBe(1);
    expect(refused.output).toContain('SECRET_TOKEN');
    expect(refused.calls).toEqual([]);
    writeFileSync(path.join(repo, '.env'), 'SECRET_TOKEN=x\n');
    expect(run('up').code).toBe(0);
  });

  it('does not start when a folder cannot get its owner', () => {
    const { run } = repository(compose(observabilitySource(), setInput).rediaccfile);
    const refused = run('up', { FAIL: 'chown' });
    expect(refused.code).toBe(1);
    expect(refused.calls.some((call) => call.includes('|up|'))).toBe(false);
  });

  it.each([
    ['Up 2 minutes (healthy)', 0],
    ['Up 2 seconds (health: starting)', 75],
    ['Up 2 minutes (unhealthy)', 2],
    ['Up 2 minutes', 0],
    ['Restarting (1) 3 seconds ago', 2],
    ['', 2],
  ])('reports "%s" as %i', (status, code) => {
    const { run } = repository(compose(webSource(), webInput).rediaccfile);
    expect(run('health', { STATUS: status }).code).toBe(code);
  });

  describe('a timer in a copy', () => {
    const timed = GOLDEN.timer();
    const [timer] = Object.entries(parse(timed.compose).services as Record<string, ComposeService>)
      .filter(([, service]) => service.labels?.['rediacc.park'] === 'scheduler')
      .map(([name]) => name);
    const health = (env: Record<string, string>) =>
      repository(timed.rediaccfile).run('health', env);
    const UP = 'Up 2 minutes (healthy)';

    it('rests while the engine holds the workers back, and that is no error', () => {
      expect(timer).toBeDefined();
      const copy = health({ STATUS: UP, ABSENT: timer, REDIACC_PARKED: '1' });
      expect(copy.code).toBe(0);
      expect(copy.output).toContain(`${timer}: rests in this copy`);
    });

    it('is an error when it runs and is unhealthy, and so is another missing program', () => {
      const parked = { REDIACC_PARKED: '1' };
      expect(health({ STATUS: 'Up 2 minutes (unhealthy)', ...parked }).code).toBe(2);
      expect(health({ STATUS: '', ...parked }).code).toBe(2);
    });

    it('is missed in the original', () => {
      expect(health({ STATUS: UP, ABSENT: timer }).code).toBe(2);
    });
  });
});

it.each(Object.keys(GOLDEN))(
  '%s has no password in a command, where a list of processes shows it',
  (name) => {
    const services = Object.values(parse(GOLDEN[name]().compose).services) as ComposeService[];
    for (const { command, entrypoint, healthcheck } of services) {
      const run = JSON.stringify([command, entrypoint, healthcheck?.test]);
      expect(run).not.toMatch(/[$][{](PASSWORD|SECRET)_/);
    }
  }
);

describe('the address on which the stores listen', () => {
  it.each([
    ['postgresql', 'db', ['-c', 'listen_addresses=0.0.0.0']],
    ['mariadb', 'db', ['--bind-address=0.0.0.0']],
  ] as const)('%s takes IPv4 alone, so the machine leads it to the app', (block, id, command) => {
    expect(service(GOLDEN[block]().compose, id).command).toEqual(command);
  });

  it('redis takes IPv4 alone', () => {
    const [, , script] = service(GOLDEN.redis().compose, 'cache').entrypoint;
    expect(script.split('\n')).toContain('bind 0.0.0.0');
  });
});

describe('folders whose content may be lost', () => {
  const withScratch = (scratch: string[]) => around([{ ...web, scratch } as Block]);

  it('lie in memory, small, and not on the disk of the app', () => {
    const app = service(compose(withScratch(['/run/nscd', '/var/cache/nscd'])).compose, 'app');
    expect(app.tmpfs).toEqual(['/run/nscd:size=16m', '/var/cache/nscd:size=16m']);
  });

  it.each(['/run', '/proc/1', '/dev/shm', '/tmp/../etc', 'run/nscd', '/run/a:mode=777'])(
    'refuses %s',
    (folder) => {
      expect(() => compose(withScratch([folder]))).toThrow();
    }
  );

  it('refuses one that hides a kept folder or lies in it', () => {
    const kept = [{ folder: 'app', in: '/srv/app/data' }];
    for (const folder of ['/srv/app', '/srv/app/data', '/srv/app/data/cache']) {
      const source = around([{ ...web, kept, scratch: [folder] } as Block]);
      expect(() => compose(source), folder).toThrow(/may be lost/);
    }
  });
});
