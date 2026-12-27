/**
 * The install of an app package, its test start, the undo and the publish.
 *
 * The machine is a small world in memory: repositories, records of the config, route holds and files. A failure can be planted at every call, and afterwards the world shows what is left.
 */

import { readFileSync } from 'node:fs';
import path from 'node:path';
import type { BlueprintSource } from '@rediacc/shared/blueprint';
import { beforeEach, describe, expect, it, vi } from 'vitest';

// The source and not the build, as the other tests of the packages read it.
vi.mock('@rediacc/shared/blueprint', () => import('../../../../../shared/src/blueprint/index.js'));

import { type CatalogueEntry, readPackages } from '../catalogue.js';
import { installBlueprint } from '../install.js';
import type {
  BlueprintEngine,
  InstallDeps,
  InstallMachine,
  InstallRequest,
  RepoTarget,
} from '../install-types.js';
import { publishBlueprint } from '../publish.js';
import { COPY_TAG } from '../test-start.js';

const GIB = 1024 ** 3;
const SECRET = "pl'anted $ecret";
const PASSWORD = 'planted-password-of-the-admin';
const NOISE = `the program said ${PASSWORD} and ${SECRET}`;

/** WordPress with one hidden question and one step outside the machine. */
function source(change: Partial<BlueprintSource> = {}): BlueprintSource {
  const file = path.resolve(import.meta.dirname, '../../../../blueprints/wordpress/blueprint.json');
  const base = JSON.parse(readFileSync(file, 'utf8')) as BlueprintSource;
  return {
    ...base,
    asks: [
      ...base.asks,
      { id: 'mail_password', label: 'What is the password of the mailbox?', secret: true },
    ],
    blocks: base.blocks.map((block) =>
      block.use === 'web'
        ? { ...block, env: { ...block.env, MAIL_PASSWORD: '{{ask:mail_password}}' } }
        : block
    ),
    steps: [...(base.steps ?? []), { id: 'certificate', installer: 'certificate' }],
    testedOn: { version: '5.0.0', date: '2026-12-27' },
    ...change,
  };
}
const packageOf = (change?: Partial<BlueprintSource>): CatalogueEntry =>
  readPackages({ wordpress: { manifest: JSON.stringify(source(change)), files: {} } })[0];

/** Answers as a call to a machine does: later, and with a rejection for a throw. */
const soon =
  <Args extends unknown[], Result>(run: (...args: Args) => Result) =>
  (...args: Args): Promise<Result> =>
    new Promise((resolve) => {
      resolve(run(...args));
    });

class World {
  calls: string[] = [];
  repos = new Map<string, { files: Map<string, string>; running: boolean; ups: number }>();
  records = new Map<string, string>();
  holds = new Set<string>();
  routes = new Set<string>();
  certificates: string[] = [];
  /** The call that fails, with the raw output of a program in its error. */
  failAt?: string;
  /** Further calls that fail. */
  alsoFail = new Set<string>();
  sick = new Set<string>();
  writes: { service: string; path: string }[] = [];
  keptAfterRestart = 3;
  time = 0;
  names = 0;

  private at(call: string) {
    this.calls.push(call);
    if (this.failAt === call || this.alsoFail.has(call)) throw new Error(NOISE);
  }

  private make(repo: string, machine: string, grand?: string): RepoTarget {
    this.names += 1;
    const guid = `guid-${this.names}`;
    this.records.set(repo, guid);
    return { machine, repo, guid, ...(grand ? { grand } : {}) };
  }

  /** A route comes with every start that no hold stands against. */
  private route(repo: string) {
    if (this.repos.get(repo)?.running && !this.holds.has(repo)) this.routes.add(repo);
    else this.routes.delete(repo);
  }

  private stateOf(repo: string) {
    const found = this.repos.get(repo);
    if (!found) throw new Error(`no repository ${repo}`);
    return found;
  }

  machine: InstallMachine = {
    machineState: soon(() => 'ready'),
    nameState: soon((repo) => (this.records.has(repo) ? 'taken' : 'free')),
    planSizeGb: soon(() => 10),
    facts: soon(() => {
      this.at('facts');
      return { memoryBytes: 8 * GIB, diskBytes: 100 * GIB, listeners: [] };
    }),
    create: soon(({ machine, repo }, onMade) => {
      if (this.records.has(repo)) throw new Error('taken');
      onMade(this.make(repo, machine));
      this.at('create:registered');
      this.repos.set(repo, { files: new Map(), running: false, ups: 0 });
      this.at('create');
    }),
    applyFiles: soon(({ repo }, files) => {
      this.at('files');
      for (const [name, text] of Object.entries(files)) this.stateOf(repo).files.set(name, text);
    }),
    writeSettings: soon(({ repo }, text) => {
      this.at('settings');
      this.stateOf(repo).files.set('.env', text);
    }),
    start: soon(({ repo }) => {
      const state = this.stateOf(repo);
      state.ups += 1;
      state.running = true;
      this.route(repo);
      this.at(repo.includes(':') ? 'start:copy' : `start:${state.ups}`);
    }),
    stop: soon(({ repo }) => {
      this.at('stop');
      this.stateOf(repo).running = false;
    }),
    health: soon(({ repo }) => {
      this.at('health');
      return this.sick.has(repo) || !this.stateOf(repo).running ? 'wait' : 'green';
    }),
    programs: soon(({ repo }) => {
      this.at('programs');
      const sick = this.sick.has(repo);
      return [
        { service: 'db', state: 'healthy' },
        { service: 'app', state: sick ? 'unhealthy' : 'healthy' },
        // The engine holds the timers of a fork back.
        { service: 'cron', state: 'stopped' },
      ];
    }),
    kept: soon(({ repo }) => {
      this.at('kept');
      const count = this.stateOf(repo).ups > 2 ? this.keptAfterRestart : 3;
      return { settings: 'digest', folders: { db: 3, html: count } };
    }),
    copy: soon((target, tag, onMade) => {
      const copy = this.make(`${target.repo}:${tag}`, target.machine, target.guid);
      onMade(copy);
      this.at('copy:registered');
      this.repos.set(copy.repo, { files: new Map(), running: false, ups: 0 });
      if (this.holds.has(target.repo)) this.holds.add(copy.repo);
      this.at('copy');
      return copy;
    }),
    remove: soon(({ repo, guid }) => {
      if (this.records.get(repo) !== guid) throw new Error('not the repository of this run');
      this.at(repo.includes(':') ? 'remove:copy' : 'remove');
      this.repos.delete(repo);
      this.holds.delete(repo);
      this.routes.delete(repo);
      this.records.delete(repo);
    }),
    leaveMark: soon(() => this.at('mark')),
    settle: soon(() => this.at('settle')),
    find: soon((repo) => {
      const guid = this.records.get(repo);
      return guid ? { machine: 'server-1', repo, guid } : undefined;
    }),
    readFile: soon(({ repo }, name) => {
      this.at('read');
      return this.stateOf(repo).files.get(name) ?? '';
    }),
    baseDomain: soon(() => 'example.com'),
    makeDns: soon(() => this.at('dns')),
  };

  engine: BlueprintEngine = {
    ready: soon(() => true),
    routeHold: soon(({ repo }, action, hosts) => {
      this.at(`hold:${action}`);
      if (action === 'set') this.holds.add(repo);
      if (action === 'lift') this.holds.delete(repo);
      if (action === 'certificate') this.certificates.push(...(hosts ?? []));
      this.route(repo);
      return { held: this.holds.has(repo) };
    }),
    writesOutside: soon(() => {
      this.at('writes');
      return this.writes.map((write) => ({ ...write, change: 'added' as const }));
    }),
  };

  deps: InstallDeps = {
    machine: this.machine,
    engine: this.engine,
    installerSteps: { certificate: soon(() => this.at('installer')) },
    clock: {
      now: () => this.time,
      sleep: soon((ms) => {
        this.time += ms;
      }),
    },
  };

  get left() {
    return {
      repos: [...this.repos.keys()],
      records: [...this.records.keys()],
      holds: [...this.holds],
      routes: [...this.routes],
    };
  }
}

const NOTHING = { repos: [], records: [], holds: [], routes: [] };
const request = (change: Partial<InstallRequest> = {}): InstallRequest => ({
  machine: 'server-1',
  repo: 'web',
  answers: { admin_email: 'me@example.com' },
  secrets: { mail_password: SECRET },
  ...change,
});

let world: World;
beforeEach(() => {
  world = new World();
});

const install = (change?: Partial<InstallRequest>, app = packageOf()) =>
  installBlueprint(app, request(change), world.deps);

interface Refusal {
  code: string;
  message: string;
  details?: string[];
  data?: Record<string, unknown>;
}
async function refusalOf(run: Promise<unknown>): Promise<Refusal> {
  try {
    await run;
  } catch (error) {
    const { code, message, details, next, data } = error as Refusal & { next?: unknown };
    // Everything a person, a log or a model could read of it.
    const all = JSON.stringify({ code, message, details, next, data, text: String(error) });
    for (const planted of [SECRET, PASSWORD, 'the program said', 'sha256:', 'services:']) {
      expect(all).not.toContain(planted);
    }
    return { code, message, details, data };
  }
  throw new Error('nothing was refused');
}

describe('an install that goes well', () => {
  it('goes through the steps in their order and starts nothing before the hold', async () => {
    await install();
    const order = ['facts', 'create', 'files', 'settings', 'hold:set', 'start:1'];
    expect(world.calls.filter((call) => order.includes(call))).toEqual(order);
    expect(world.calls.indexOf('installer')).toBeGreaterThan(world.calls.indexOf('start:1'));
    expect(world.calls.indexOf('writes')).toBeGreaterThan(world.calls.indexOf('installer'));
  });

  it('leaves the app running, held and without a route, and the copy gone', async () => {
    await install();
    expect(world.left).toEqual({ repos: ['web'], records: ['web'], holds: ['web'], routes: [] });
    expect(world.repos.get('web')?.running).toBe(true);
  });

  it('writes the secret into the settings file and nowhere else', async () => {
    await install();
    const files = world.repos.get('web')?.files ?? new Map<string, string>();
    expect(files.get('.env')).toBe(`SECRET_MAIL_PASSWORD="pl'anted \\$ecret"\n`);
    files.delete('.env');
    expect(JSON.stringify([...files])).not.toContain('anted');
  });

  it('says where the first password is, and never the password', async () => {
    const result = await install();
    expect(result).toEqual({
      app: 'wordpress',
      repository: 'web',
      machine: 'server-1',
      sizeGb: 5,
      public: false,
      firstAdmin: {
        user: 'admin',
        file: '.env',
        line: 'PASSWORD_ADMIN',
        command: 'rdc repo cat web --remote-file .env',
      },
      next: 'rdc blueprint publish web',
    });
  });

  it.each(['public', 'login', 'private', 'closed'] as const)(
    'writes the reach %s down and ends private all the same',
    async (reach) => {
      const result = await install({ reach });
      expect(world.left).toMatchObject({ holds: ['web'], routes: [] });
      const record = world.repos.get('web')?.files.get('blueprint.json') ?? '';
      expect(JSON.parse(record)).toMatchObject({ app: 'wordpress', reach });
      expect(result).toMatchObject({ public: false, reach });
      expect(result.next).toBe(reach === 'public' ? 'rdc blueprint publish web' : undefined);
    }
  );

  it('tells the steps by fixed names only', async () => {
    const steps: string[] = [];
    await installBlueprint(
      packageOf(),
      request({ onStep: (step) => steps.push(step) }),
      world.deps
    );
    expect(steps).toEqual(['preflight', 'create', 'files', 'settings', 'start', 'steps', 'test']);
  });

  it('never has two calls at once, since each keeps the output quiet for its own time', async () => {
    let open = 0;
    let most = 0;
    const counted = Object.entries(world.machine).map(([name, method]) => [
      name,
      async (...args: unknown[]) => {
        open += 1;
        most = Math.max(most, open);
        try {
          return await (method as (...values: unknown[]) => Promise<unknown>)(...args);
        } finally {
          open -= 1;
        }
      },
    ]);
    world.deps.machine = Object.fromEntries(counted) as InstallMachine;
    await install();
    expect(most).toBe(1);
  });

  it('keeps the app when only the backup plan could not be renewed afterwards', async () => {
    world.failAt = 'settle';
    await expect(install()).resolves.toMatchObject({ repository: 'web' });
    expect(world.left.repos).toEqual(['web']);
  });
});

describe('a failure', () => {
  /** Every call of a good run that can fail once the repository is being made. */
  const CALLS = [
    'create:registered',
    'create',
    'files',
    'settings',
    'hold:set',
    'start:1',
    'installer',
    'mark',
    'start:2',
    'health',
    'writes',
    'kept',
    'copy:registered',
    'copy',
    'hold:status',
    'stop',
    'start:copy',
    'programs',
    'start:3',
  ] as const;

  it('knows every call of a good run', async () => {
    await install();
    const last = ['facts', 'remove:copy', 'settle'];
    const seen = world.calls.filter((call) => !last.includes(call));
    expect(new Set(seen)).toEqual(new Set(CALLS));
  });

  it.each(CALLS)('at %s leaves no repository, route or record', async (call) => {
    world.failAt = call;
    const refusal = await refusalOf(install());
    expect(refusal.code).toMatch(/^BLUEPRINT_[A-Z]+_FAILED$/);
    expect(refusal.data).toMatchObject({ left: [] });
    expect(world.left).toEqual(NOTHING);
  });

  it('of the engine to confirm the hold starts nothing', async () => {
    const hold = world.engine.routeHold;
    world.engine.routeHold = async (target, action, hosts) => ({
      ...(await hold(target, action, hosts)),
      held: false,
    });
    expect((await refusalOf(install())).code).toBe('BLUEPRINT_START_FAILED');
    expect(world.calls.filter((call) => call.startsWith('start'))).toEqual([]);
    expect(world.left).toEqual(NOTHING);
  });

  it('before anything is made touches nothing', async () => {
    world.failAt = 'facts';
    await refusalOf(install());
    expect(world.calls).toEqual(['facts']);
    expect(world.left).toEqual(NOTHING);
  });

  it('never touches a repository of the same name that was there before', async () => {
    world.records.set('web', 'older');
    world.repos.set('web', { files: new Map([['kept', 'yes']]), running: true, ups: 1 });
    const refusal = await refusalOf(install());
    expect(refusal.code).toBe('BLUEPRINT_PREFLIGHT_FAILED');
    expect(world.calls).toEqual(['facts']);
    expect(world.repos.get('web')?.files.get('kept')).toBe('yes');
  });

  it('nor one that came between the look and the creation', async () => {
    world.machine.nameState = soon(() => {
      world.records.set('web', 'older');
      world.repos.set('web', { files: new Map(), running: true, ups: 1 });
      return 'free';
    });
    const refusal = await refusalOf(install());
    expect(refusal.code).toBe('BLUEPRINT_CREATE_FAILED');
    expect(world.calls).not.toContain('remove');
    expect(world.records.get('web')).toBe('older');
    expect(world.repos.has('web')).toBe(true);
  });

  it('of the undo says what is left and the one command that removes it', async () => {
    world.failAt = 'files';
    world.alsoFail.add('remove');
    const refusal = await refusalOf(install());
    expect(refusal.data).toMatchObject({
      left: [{ repository: 'web', command: 'rdc repo delete web:latest --archive-config' }],
    });
    expect(refusal.details?.join(' ')).toContain('rdc repo delete web:latest --archive-config');
  });

  it('of the removal of the copy still removes the repository', async () => {
    world.failAt = 'start:copy';
    world.alsoFail.add('remove:copy');
    const refusal = await refusalOf(install());
    expect(refusal.data).toMatchObject({
      left: [{ command: `rdc repo delete web:${COPY_TAG} --archive-config` }],
    });
    expect(world.left.repos).toEqual([`web:${COPY_TAG}`]);
  });
});

describe('the test start', () => {
  it('stops at an app that does not turn green within its time', async () => {
    world.sick.add('web');
    const refusal = await refusalOf(install());
    expect(refusal.data).toMatchObject({ step: 'test', check: 'health' });
    // 180 s of the app, 120 s of the database and a minute to spare.
    expect(world.time).toBeGreaterThanOrEqual(360_000);
    expect(world.time).toBeLessThan(400_000);
    expect(world.left).toEqual(NOTHING);
  });

  it('stops at a copy that does not turn green', async () => {
    world.sick.add(`web:${COPY_TAG}`);
    expect((await refusalOf(install())).data).toMatchObject({ check: 'copy' });
    expect(world.left).toEqual(NOTHING);
  });

  it('stops when kept data is gone after the restart', async () => {
    world.keptAfterRestart = 0;
    expect((await refusalOf(install())).data).toMatchObject({ check: 'data' });
  });

  it('does not start a copy that no hold stands on', async () => {
    const hold = world.engine.routeHold;
    world.engine.routeHold = async (target, action, hosts) =>
      action === 'status' ? { held: false } : hold(target, action, hosts);
    expect((await refusalOf(install())).data).toMatchObject({ check: 'copy' });
    expect(world.calls).not.toContain('start:copy');
  });

  it('allows /run and the name cache, and nothing beside them', async () => {
    world.writes = [
      { service: 'app', path: '/run/apache2.pid' },
      { service: 'app', path: '/var/cache/nscd/hosts' },
      { service: 'app', path: '/var' },
      { service: 'app', path: '/var/www/html' },
    ];
    await install();
    for (const stray of ['/srv/upload', '/runner/x', '/var/cache/nscd2', '/var/www/html2']) {
      world = new World();
      world.writes = [{ service: 'app', path: stray }];
      expect((await refusalOf(install())).data).toMatchObject({ check: 'writes' });
      expect(world.left).toEqual(NOTHING);
    }
  });
});

describe('refused before anything is made', () => {
  const refused = async (change?: Partial<InstallRequest>, app?: CatalogueEntry) => {
    const refusal = await refusalOf(install(change, app));
    expect(world.calls.filter((call) => call !== 'facts')).toEqual([]);
    expect(world.left).toEqual(NOTHING);
    return refusal;
  };

  it('an app that is not offered', async () => {
    const app = packageOf({ notOffered: 'It needs a larger server.' });
    expect(await refused({}, app)).toMatchObject({
      code: 'BLUEPRINT_NOT_OFFERED',
      message: expect.stringContaining('It needs a larger server.'),
    });
  });

  it('an undo step or an installer step nobody knows', async () => {
    const undo = packageOf({ undo: ['remove-dns-records', 'remove-repository'] });
    expect((await refused({}, undo)).code).toBe('BLUEPRINT_NOT_SUPPORTED');
    world.deps.installerSteps = {};
    expect((await refused()).code).toBe('BLUEPRINT_NOT_SUPPORTED');
  });

  it('an engine without the hold', async () => {
    world.engine.ready = soon(() => false);
    const refusal = await refused();
    expect(refusal).toMatchObject({ code: 'BLUEPRINT_NOT_SUPPORTED', details: undefined });
    expect(refusal.message).toMatch(/^The engine of the machine cannot keep [^.]*\.$/);
    expect(world.calls).toEqual([]);
  });

  it('a question without an answer, named by its words', async () => {
    const refusal = await refused({ answers: {} });
    expect(refusal.code).toBe('BLUEPRINT_ANSWER_MISSING');
    expect(refusal.message).toContain('Which mail address does the administrator have?');
  });

  it('a hidden question without an answer', async () => {
    const refusal = await refused({ secrets: {} });
    expect(refusal.code).toBe('BLUEPRINT_ANSWER_MISSING');
    expect(refusal.message).toContain('What is the password of the mailbox?');
  });

  it('a secret among the plain answers, without the value', async () => {
    const answers = { admin_email: 'me@example.com', mail_password: SECRET };
    expect((await refused({ answers })).code).toBe('BLUEPRINT_ANSWER_SECRET');
  });

  it('an answer to no question, without its name or value', async () => {
    const answers = { admin_email: 'me@example.com', [SECRET]: PASSWORD };
    expect((await refused({ answers })).code).toBe('BLUEPRINT_ANSWER_UNKNOWN');
    const secrets = { mail_password: 'x', [SECRET]: PASSWORD };
    expect((await refused({ secrets })).code).toBe('BLUEPRINT_ANSWER_UNKNOWN');
  });

  it('a secret that no quoting carries', async () => {
    const refusal = await refused({ secrets: { mail_password: `${SECRET}\n${PASSWORD}` } });
    expect(refusal.code).toBe('BLUEPRINT_ANSWER_REFUSED');
  });

  it('a size that is none', async () => {
    expect((await refused({ size: 'large' })).code).toBe('BLUEPRINT_SIZE');
  });

  it('an unknown machine', async () => {
    world.machine.machineState = soon(() => 'unknown');
    expect((await refused()).code).toBe('BLUEPRINT_MACHINE');
  });
});

describe('publish', () => {
  const HOST = 'app.web.server-1.example.com';
  beforeEach(async () => {
    await install();
    world.calls = [];
  });
  const publish = (isByPerson = true) =>
    publishBlueprint('web', isByPerson, world.deps, [packageOf()]);
  const recordOf = () =>
    JSON.parse(world.repos.get('web')?.files.get('blueprint.json') ?? '{}') as { reach?: string };
  const reachIs = (reach: string) =>
    world.repos.get('web')?.files.set('blueprint.json', JSON.stringify({ ...recordOf(), reach }));

  it('orders the certificate first and lifts the hold last', async () => {
    await expect(publish()).resolves.toEqual({
      repository: 'web',
      machine: 'server-1',
      public: true,
      address: `https://${HOST}`,
    });
    expect(world.certificates).toEqual([HOST]);
    expect(world.calls).toEqual([
      'hold:status',
      'read',
      'dns',
      'hold:certificate',
      'files',
      'start:4',
      'health',
      'hold:lift',
    ]);
    expect(world.left.routes).toEqual(['web']);
  });

  it('opens an app nobody has chosen a reach for only when a person runs it', async () => {
    expect(recordOf()).not.toHaveProperty('reach');
    expect((await refusalOf(publish(false))).code).toBe('BLUEPRINT_REACH_OPEN');
    expect(world.calls).toEqual(['hold:status', 'read']);
    expect(world.left).toMatchObject({ holds: ['web'], routes: [] });
    await expect(publish()).resolves.toMatchObject({ public: true });
  });

  it('opens an app installed for everybody for anyone who may publish, and keeps the choice', async () => {
    reachIs('public');
    await expect(publish(false)).resolves.toMatchObject({ public: true });
    expect(recordOf().reach).toBe('public');
  });

  it.each(['login', 'private', 'closed'])(
    'keeps an app installed for %s private',
    async (reach) => {
      reachIs(reach);
      for (const isByPerson of [true, false]) {
        const refusal = await refusalOf(publish(isByPerson));
        expect(refusal).toMatchObject({ code: 'BLUEPRINT_REACH', data: { public: false, reach } });
        expect(refusal.message).toMatch(/stays closed\.$/);
      }
      expect(world.certificates).toEqual([]);
      expect(world.left).toMatchObject({ holds: ['web'], routes: [] });
    }
  );

  it('refuses a record with a reach nobody knows', async () => {
    reachIs('everyone');
    expect((await refusalOf(publish())).code).toBe('BLUEPRINT_REPOSITORY');
  });

  it('gives the app its address and leaves the settings file alone', async () => {
    const files = world.repos.get('web')?.files;
    const settings = files?.get('.env');
    await publish();
    expect(files?.get('docker-compose.yml')).toContain(`https://${HOST}`);
    expect(files?.get('.env')).toBe(settings);
  });

  it.each(['read', 'dns', 'hold:certificate', 'files', 'start:4', 'health', 'hold:lift'])(
    'a failure at %s leaves the hold on and the repository there',
    async (call) => {
      world.failAt = call;
      const refusal = await refusalOf(publish());
      expect(refusal.code).toBe('BLUEPRINT_PUBLISH_FAILED');
      expect(world.left).toEqual({ repos: ['web'], records: ['web'], holds: ['web'], routes: [] });
    }
  );

  it('sets the hold again when it was lifted and the answer was lost', async () => {
    const hold = world.engine.routeHold;
    world.engine.routeHold = async (target, action, hosts) => {
      const answer = await hold(target, action, hosts);
      if (action === 'lift') throw new Error(NOISE);
      return answer;
    };
    await refusalOf(publish());
    expect(world.left).toMatchObject({ holds: ['web'], routes: [] });
  });

  it('says so when nobody can tell whether the app is closed', async () => {
    const hold = world.engine.routeHold;
    let isLost = false;
    world.engine.routeHold = (target, action, hosts) => {
      isLost ||= action === 'lift';
      return isLost ? Promise.reject(new Error(NOISE)) : hold(target, action, hosts);
    };
    const refusal = await refusalOf(publish());
    expect(refusal.code).toBe('BLUEPRINT_PUBLISH_UNSURE');
  });

  it('refuses without a domain, for an unknown repository, and for one that is public', async () => {
    world.machine.baseDomain = soon(() => undefined);
    expect((await refusalOf(publish())).code).toBe('BLUEPRINT_NO_DOMAIN');
    expect((await refusalOf(publishBlueprint('other', true, world.deps))).code).toBe(
      'BLUEPRINT_REPOSITORY'
    );
    world.holds.delete('web');
    expect((await refusalOf(publish())).code).toBe('BLUEPRINT_PUBLIC_ALREADY');
  });

  it('never opens an app that a person has closed, before the start or meanwhile', async () => {
    const hold = world.engine.routeHold;
    const closedFrom = (first: string) => {
      let isClosed = false;
      world.engine.routeHold = (target, action, hosts) => {
        isClosed ||= action === first;
        return isClosed
          ? Promise.resolve({ held: true, reason: 'person' })
          : hold(target, action, hosts);
      };
    };
    closedFrom('status');
    expect((await refusalOf(publish())).code).toBe('BLUEPRINT_CLOSED_BY_PERSON');
    expect(world.calls).toEqual([]);
    closedFrom('lift');
    expect((await refusalOf(publish())).code).toBe('BLUEPRINT_CLOSED_BY_PERSON');
    expect(world.left.routes).toEqual([]);
  });

  it.each(['', '{', '{"app":"wordpress"}', `{"app":"${PASSWORD}","answers":{},"given":{}}`])(
    'refuses a repository whose record reads %j',
    async (text) => {
      world.repos.get('web')?.files.set('blueprint.json', text);
      expect((await refusalOf(publish())).code).toBe('BLUEPRINT_REPOSITORY');
      expect(world.left.holds).toEqual(['web']);
    }
  );
});
