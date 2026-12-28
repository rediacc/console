/**
 * The install of an app package and the publish.
 *
 * The machine is a small world in memory: repositories, records of the config, route holds and files. The install is one call to it, whose end a test chooses; what happens on the way to that end is in install-live.test.ts.
 */

import { readFileSync } from 'node:fs';
import path from 'node:path';
import type { BlueprintSource } from '@rediacc/shared/blueprint';
import { beforeEach, describe, expect, it, vi } from 'vitest';

// The source and not the build, as the other tests of the packages read it.
vi.mock('@rediacc/shared/blueprint', () => import('../../../../../shared/src/blueprint/index.js'));

import { type CatalogueEntry, readPackages } from '../catalogue.js';
import { installBlueprint } from '../install.js';
import { holdAnswer } from '../install-live.js';
import type {
  BlueprintEngine,
  HoldAnswer,
  InstallDeps,
  InstallEnd,
  InstallMachine,
  InstallOrder,
  InstallRequest,
} from '../install-types.js';
import { MachineCallError, retryAfterOf } from '../machine-call.js';
import { publishBlueprint } from '../publish.js';

const GIB = 1024 ** 3;
const SECRET = "pl'anted $ecret";
const PASSWORD = 'planted-password-of-the-admin';
const NOISE = `the program said ${PASSWORD} and ${SECRET}`;

/** WordPress with one hidden question. */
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
  /** The end of the job; without one it goes well. */
  end?: InstallEnd;
  /** The engine says that no hold stands. */
  isOpen?: boolean;
  orders: InstallOrder[] = [];
  time = 0;

  at(call: string) {
    this.calls.push(call);
    if (this.failAt === call) throw new Error(NOISE);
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
    install: soon((order): InstallEnd => {
      this.at('install');
      this.orders.push(order);
      if (this.end) return this.end;
      const { machine, repo, plan, settings } = order;
      const files = new Map<string, string>(Object.entries(JSON.parse(plan).files));
      if (settings !== '') files.set('.env', settings);
      this.records.set(repo, 'guid-1');
      this.repos.set(repo, { files, running: true, ups: 3 });
      if (!this.isOpen) this.holds.add(repo);
      this.route(repo);
      const target = { machine, repo, guid: 'guid-1' };
      return { kind: 'installed', target, held: !this.isOpen, unownedUnits: 0 };
    }),
    applyFiles: soon(({ repo }, files) => {
      this.at('files');
      for (const [name, text] of Object.entries(files)) this.stateOf(repo).files.set(name, text);
    }),
    start: soon(({ repo }) => {
      const state = this.stateOf(repo);
      state.ups += 1;
      state.running = true;
      this.route(repo);
      this.at(`start:${state.ups}`);
    }),
    health: soon(({ repo }) => {
      this.at('health');
      return this.stateOf(repo).running ? 'green' : 'wait';
    }),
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
  };

  deps: InstallDeps = {
    machine: this.machine,
    engine: this.engine,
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
  next?: string;
}
async function refusalOf(run: Promise<unknown>): Promise<Refusal> {
  try {
    await run;
  } catch (error) {
    const { code, message, details, next, data } = error as Omit<Refusal, 'next'> & {
      next?: unknown;
    };
    // Everything a person, a log or a model could read of it.
    const all = JSON.stringify({ code, message, details, next, data, text: String(error) });
    for (const planted of [SECRET, PASSWORD, 'the program said', 'sha256:', 'services:']) {
      expect(all).not.toContain(planted);
    }
    return { code, message, details, data, next: JSON.stringify(next ?? null) };
  }
  throw new Error('nothing was refused');
}

describe('an install that goes well', () => {
  it('looks at the machine first and then gives it one job', async () => {
    await install();
    expect(world.calls).toEqual(['facts', 'install']);
    expect(world.orders).toHaveLength(1);
    expect(world.orders[0]).toMatchObject({ machine: 'server-1', repo: 'web', sizeGb: 5 });
    expect(world.left).toEqual({ repos: ['web'], records: ['web'], holds: ['web'], routes: [] });
  });

  it('keeps the secret apart from the plan', async () => {
    await install();
    const [{ plan, settings }] = world.orders;
    expect(settings).toBe(`SECRET_MAIL_PASSWORD="pl'anted \\$ecret"\n`);
    expect(plan).not.toContain('anted');
    expect(Object.keys(JSON.parse(plan).files)).not.toContain('.env');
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

  it('tells what it does by fixed names only', async () => {
    const steps: string[] = [];
    await install({ onStep: (step) => steps.push(step) });
    expect(steps).toEqual(['preflight', 'install']);
  });

  it('hands on that the machine has services of no app, and is no failure for it', async () => {
    const target = { machine: 'server-1', repo: 'web', guid: 'guid-1' };
    world.end = { kind: 'installed', target, held: true, unownedUnits: 2 };
    await expect(install()).resolves.toMatchObject({ public: false, unownedUnits: 2 });
  });

  it('that nobody waits for any more names the job and the command that waits for it', async () => {
    world.end = { kind: 'running', job: 'j1-2' };
    await expect(install()).resolves.toMatchObject({
      public: false,
      firstAdmin: { user: 'admin' },
      running: { job: 'j1-2', command: 'rdc job wait j1-2' },
    });
    expect(world.calls).toEqual(['facts', 'install']);
  });
});

describe('an app that the engine does not call closed', () => {
  beforeEach(() => {
    world.isOpen = true;
  });

  it('is closed once more, and the install goes well', async () => {
    await expect(install()).resolves.toMatchObject({ public: false });
    expect(world.left).toMatchObject({ holds: ['web'], routes: [] });
  });

  it('and does not take the hold is no good install: the person is told to stop it', async () => {
    const silent: BlueprintEngine['routeHold'][] = [
      () => Promise.resolve({ held: false }),
      () => Promise.reject(new Error(NOISE)),
    ];
    for (const routeHold of silent) {
      world = new World();
      world.isOpen = true;
      world.engine.routeHold = routeHold;
      const error = await install().catch((caught: unknown) => caught as Refusal);
      expect(error).toMatchObject({ code: 'BLUEPRINT_HOLD_UNSURE' });
      expect(JSON.stringify(error)).toContain('rdc repo down web');
      expect(JSON.stringify(error)).not.toContain('the program said');
    }
  });
});

describe('a failure', () => {
  const CODES = [
    ['no_job', 'BEGIN'],
    ['no_answer', 'LOST'],
    ['cut_off', 'LOST'],
    ['LICENSE_REQUIRED', 'LICENSE'],
    ['install_plan_refused', 'PLAN'],
    ['install_exists', 'CREATE'],
    ['install_cluster', 'CLUSTER'],
    ['install_cancelled', 'CANCELLED'],
    ['install_create_failed', 'CREATE'],
    ['install_files_failed', 'FILES'],
    ['install_settings_failed', 'SETTINGS'],
    ['install_hold_failed', 'START'],
    ['install_up_failed', 'START'],
    ['install_health_failed', 'TEST', 'health'],
    ['install_writes_failed', 'TEST', 'writes'],
    ['install_copy_failed', 'TEST', 'copy'],
    ['install_restart_failed', 'TEST', 'restart'],
    ['install_data_failed', 'TEST', 'data'],
    ['install_end_failed', 'END'],
    ['install_of_a_later_engine', 'OTHER'],
    ['toString', 'OTHER'],
  ] as const;
  const DISKS = ['gone', 'there', 'unknown'] as const;

  it.each(
    CODES.flatMap(([code, step, check]) => DISKS.map((disk) => ({ code, step, check, disk })))
  )(
    '$code with a disk that is $disk says the step and what became of the app',
    async ({ code, step, check, disk }) => {
      world.end = { kind: 'failed', code, disk };
      const refusal = await refusalOf(install());
      expect(refusal.code).toBe(`BLUEPRINT_${step}_FAILED`);
      expect(refusal.message).not.toMatch(/commands\.|\{\{/);
      expect(refusal.data).toMatchObject({
        step: step.toLowerCase(),
        disk,
        ...(check && { check }),
      });
      const details = refusal.details?.join(' ') ?? '';
      const remove = 'rdc repo delete web:latest --archive-config';
      if (disk === 'gone') {
        expect(refusal.data?.left).toEqual([]);
        expect(details).toContain('Everything that was made has been removed again.');
        expect(details).not.toContain('rdc ');
      } else {
        expect(refusal.data?.left).toEqual([{ repository: 'web', command: remove }]);
        expect(details).toContain(remove);
        expect(details).toContain('rdc repo status web');
      }
    }
  );

  it('names the file on the machine and the code of a call, and nothing that a program said', async () => {
    const output = '/var/lib/rediacc/installs/x.log';
    world.end = { kind: 'failed', code: 'no_job', disk: 'gone', cause: 'LICENSE_LIMIT', output };
    const refusal = await refusalOf(install());
    expect(refusal.data).toMatchObject({ cause: 'LICENSE_LIMIT' });
    expect(refusal.details?.join(' ')).toContain(output);
  });

  it('before anything is made touches nothing', async () => {
    world.failAt = 'facts';
    expect((await refusalOf(install())).code).toBe('BLUEPRINT_PREFLIGHT_FAILED');
    expect(world.calls).toEqual(['facts']);
    expect(world.left).toEqual(NOTHING);
    world.failAt = 'install';
    expect((await refusalOf(install())).code).toBe('BLUEPRINT_BEGIN_FAILED');
  });

  it('never touches a repository of the same name that was there before', async () => {
    world.records.set('web', 'older');
    const refusal = await refusalOf(install());
    expect(refusal.code).toBe('BLUEPRINT_PREFLIGHT_FAILED');
    expect(world.calls).toEqual(['facts']);
    expect(world.records.get('web')).toBe('older');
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
    const steps = packageOf({
      steps: [...(source().steps ?? []), { id: 'certificate', installer: 'certificate' }],
    });
    expect((await refused({}, steps)).code).toBe('BLUEPRINT_NOT_SUPPORTED');
  });

  it('an engine without the install, with the command that updates it', async () => {
    world.engine.ready = soon(() => false);
    const refusal = await refused();
    expect(refusal).toMatchObject({ code: 'BLUEPRINT_NOT_SUPPORTED', details: undefined });
    expect(refusal.message).toMatch(/^The engine of the machine cannot keep [^.]*\.$/);
    expect(refusal.next).toContain('rdc machine setup server-1');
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

  const certificateAnswers = (answer: () => Promise<HoldAnswer>) => {
    const hold = world.engine.routeHold;
    world.engine.routeHold = (target, action, hosts) => {
      if (action !== 'certificate') return hold(target, action, hosts);
      world.at('order');
      return answer();
    };
  };

  it.each([
    ['CERT_NAME_ELSEWHERE', 'does not lead to this machine'],
    ['CERT_LIMIT', 'takes no more orders'],
    ['CERT_NO_ANSWER', 'did not answer'],
    ['CERT_DNS_TOKEN', 'token for the DNS zone'],
    ['CERT_HOST_TAKEN', 'Another app'],
    ['CERT_HOST_NOT_OWN', 'does not belong to the app'],
    ['CERT_BUSY', 'still running'],
    ['CERT_DNS_SLOW', 'The token is fine'],
    ['CERT_UNKNOWN', 'the reason is not known'],
  ])('says why no certificate came (%s), orders once and stays closed', async (code, words) => {
    certificateAnswers(() => Promise.reject(new MachineCallError('repository_route_hold', code)));
    const refusal = await refusalOf(publish());
    expect(refusal).toMatchObject({ code: 'BLUEPRINT_PUBLISH_FAILED', data: { cause: code } });
    expect(refusal.details?.[0]).toContain(words);
    expect(refusal.details?.at(-1)).toContain('Nothing is ordered again by itself');
    expect(world.calls.filter((one) => one === 'order')).toHaveLength(1);
    expect(world.left).toMatchObject({ holds: ['web'], routes: [] });
  });

  it.each([true, false])(
    'leaves an app alone that somebody else changed during the order (open: %s)',
    async (isOpen) => {
      certificateAnswers(() => {
        if (isOpen) world.holds.delete('web');
        return Promise.reject(new MachineCallError('repository_route_hold', 'CERT_NOT_HELD'));
      });
      const refusal = await refusalOf(publish());
      expect(refusal.code).toBe('BLUEPRINT_PUBLISH_OVERTAKEN');
      expect(refusal.message).toContain('Somebody else');
      expect(world.calls).not.toContain('hold:set');
      expect(world.holds.has('web')).toBe(!isOpen);
    }
  );

  it('names the time of the next order when the authority named one', async () => {
    const time = '2026-12-28T09:00:00Z';
    const limit = new MachineCallError('repository_route_hold', 'CERT_LIMIT', time);
    certificateAnswers(() => Promise.reject(limit));
    expect((await refusalOf(publish())).details?.join(' ')).toContain(`from ${time} on`);
  });

  it('gives no reason for a code of a wrong call, only the code', async () => {
    certificateAnswers(() =>
      Promise.reject(new MachineCallError('repository_route_hold', 'HOLD_CALL'))
    );
    const refusal = await refusalOf(publish());
    expect(refusal.data).toMatchObject({ cause: 'HOLD_CALL' });
    expect(refusal.details).toBeUndefined();
  });

  it('tells that a browser may warn, and only then', async () => {
    certificateAnswers(() => Promise.resolve({ held: true, certificate: 'unknown_authority' }));
    await expect(publish()).resolves.toMatchObject({ public: true, browserMayWarn: true });
  });

  it('passes the two warnings of a certificate on, and opens the app', async () => {
    const ends = '2027-01-02T00:00:00Z';
    // As the engine prints it: the names are a list, and the time is in UTC.
    const printed = { held: true, leads_elsewhere: ['app.example.com'], certificate_ends: ends };
    certificateAnswers(() => Promise.resolve(holdAnswer.parse(printed)));
    await expect(publish()).resolves.toMatchObject({
      public: true,
      leadsElsewhere: true,
      certificateEnds: ends,
    });
  });

  it('reads a time from a failed call and nothing else', () => {
    expect(retryAfterOf('{"held":true,"retry_after":"2026-12-28T09:00:00Z"}')).toBe(
      '2026-12-28T09:00:00Z'
    );
    for (const output of [undefined, '', '{"held":true}', '{"retry_after":"PASSWORD=x"}'])
      expect(retryAfterOf(output)).toBeUndefined();
  });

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
