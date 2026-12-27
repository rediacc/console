/** The real calls behind an install: which function runs with which parameters, and that a secret goes over standard input only. */

import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { WK_DATASTORE_PATH } from '@rediacc/shared/config/well-known.generated';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  execute: vi.fn(),
  exec: vi.fn(),
  release: vi.fn(),
  repos: new Map<string, Record<string, unknown>>(),
  register: vi.fn(),
  registerFork: vi.fn(),
  present: vi.fn(),
  license: vi.fn(),
  status: vi.fn(),
  functions: ['repository_route_hold', 'repository_writes'],
  networkId: vi.fn(),
  output: { isQuiet: vi.fn(() => false), setQuiet: vi.fn(), getWarnings: () => mocks.warnings },
  warnings: [] as string[],
}));

vi.mock('@rediacc/shared/renet-contract', async (original) => ({
  ...(await original<typeof import('@rediacc/shared/renet-contract')>()),
  isRenetFunction: (name: string) => mocks.functions.includes(name),
}));
vi.mock('../../core/output.js', () => ({ outputService: mocks.output }));
vi.mock('../../executor/executor-factory.js', () => ({
  getExecutor: () => ({ execute: mocks.execute }),
  requestNetworkIdAuto: mocks.networkId,
}));
vi.mock('../../machine/machine-connection.js', () => ({
  machineConnections: {
    acquire: async () => ({ sftp: { execStreaming: mocks.exec }, release: mocks.release }),
  },
}));
vi.mock('../../machine/machine-status.js', () => ({ fetchMachineStatus: mocks.status }));
vi.mock('../../account/license-retire.js', () => ({ settleDeletedRepoLicense: mocks.license }));
vi.mock('../../repo/repo-mount-check.js', () => ({ probeRepoPresent: mocks.present }));
vi.mock('../../../commands/repo-create-delete.js', () => ({
  registerNewRepo: mocks.register,
  knownRepoKeys: async () => [...mocks.repos.keys()],
}));
vi.mock('../../../commands/repo-fork-registration.js', () => ({
  registerFork: mocks.registerFork,
}));
vi.mock('../../config/config-resources.js', () => ({
  configService: {
    getRepository: async (ref: string) => mocks.repos.get(ref),
    getLiveGrand: async (name: string) => mocks.repos.get(name),
    removeRepository: async (ref: string) => void mocks.repos.delete(ref),
    getLocalConfig: async () => ({ machines: { m1: { ip: '192.0.2.1', user: 'root' } } }),
    getCurrent: async () => ({
      resources: {
        machines: { m1: {}, node: { cluster: { cluster: 'c1' } } },
        repositories: { web: { placement: { machine: 'm1' } } },
      },
    }),
  },
}));

import { liveInstallDeps } from '../install-live.js';
import type { RepoTarget } from '../install-types.js';

const GUID = '11111111-1111-4111-8111-111111111111';
const target: RepoTarget = { machine: 'm1', repo: 'web', guid: GUID };
const SECRET = "SECRET_X='planted value'\n";

const answer = (stdout: unknown = '') => ({
  success: true,
  exitCode: 0,
  durationMs: 1,
  stdout: typeof stdout === 'string' ? stdout : JSON.stringify(stdout),
});
/** The script on the machine answers with `text`. */
const says = (text: string, code = 0) =>
  mocks.exec.mockImplementation(
    (_command: string, options: { onStdout?: (data: Buffer) => void }) => {
      options.onStdout?.(Buffer.from(text));
      return code;
    }
  );
const calls = () => mocks.execute.mock.calls.map(([options]) => options);

beforeEach(() => {
  vi.clearAllMocks();
  mocks.repos.clear();
  mocks.warnings.length = 0;
  mocks.execute.mockResolvedValue(answer());
  says('');
});
const { machine, engine } = liveInstallDeps();

describe('the settings file', () => {
  it('travels on the standard input and on nothing else', async () => {
    await machine.writeSettings(target, SECRET);
    const [command, { stdin }] = mocks.exec.mock.calls[0];
    expect(stdin).toBe(SECRET);
    expect(command).not.toContain('planted');
    expect(command).toContain(`/mounts/${GUID}'`);
    expect(mocks.execute).not.toHaveBeenCalled();
  });

  it('fails when the machine did not write it', async () => {
    says('', 3);
    await expect(machine.writeSettings(target, SECRET)).rejects.toThrow();
    await machine.writeSettings(target, SECRET).catch((error) => {
      expect(String(error)).not.toContain('planted');
    });
  });
});

describe('create and remove', () => {
  it('hands the record over before the machine is reached', async () => {
    mocks.register.mockResolvedValue({ repositoryGuid: GUID });
    const order: string[] = [];
    mocks.execute.mockImplementation(() => {
      order.push('machine');
      return answer();
    });
    await machine.create({ machine: 'm1', repo: 'web', sizeGb: 10 }, (made) => {
      order.push(made.guid);
    });
    expect(order).toEqual([GUID, 'machine']);
    expect(calls()[0]).toMatchObject({
      functionName: 'repository_create',
      params: { repository: 'web', size: '10G', guid: GUID },
    });
  });

  it('claims no record another request has made', async () => {
    mocks.register.mockResolvedValue({ repositoryGuid: GUID, reattached: true });
    const onMade = vi.fn();
    await expect(
      machine.create({ machine: 'm1', repo: 'web', sizeGb: 10 }, onMade)
    ).rejects.toThrow();
    expect(onMade).not.toHaveBeenCalled();
    expect(mocks.execute).not.toHaveBeenCalled();
  });

  it('removes data, licence and record', async () => {
    mocks.repos.set('web', { repositoryGuid: GUID });
    await machine.remove(target);
    expect(calls()[0]).toMatchObject({
      functionName: 'repository_delete',
      params: { repository: 'web' },
    });
    expect(mocks.license).toHaveBeenCalledWith('web', GUID);
    expect(mocks.repos.has('web')).toBe(false);
  });

  it('never removes a repository of that name with another GUID', async () => {
    mocks.repos.set('web', { repositoryGuid: 'older' });
    await expect(machine.remove(target)).rejects.toThrow();
    expect(mocks.execute).not.toHaveBeenCalled();
    expect(mocks.repos.has('web')).toBe(true);
  });

  it.each([
    [false, false],
    [true, true],
    [undefined, true],
  ])('after a failed removal and data there: %s, keeps the record: %s', async (there, kept) => {
    mocks.repos.set('web', { repositoryGuid: GUID });
    mocks.execute.mockResolvedValue({ ...answer(), success: false, exitCode: 1 });
    mocks.present.mockResolvedValue(there);
    await machine.remove(target).catch(() => undefined);
    // The record has the only key of the data.
    expect(mocks.repos.has('web')).toBe(kept);
  });

  it('makes the copy as a fork that is not started', async () => {
    mocks.repos.set('web', { repositoryGuid: GUID });
    mocks.registerFork.mockResolvedValue({ repositoryGuid: 'copy-guid', networkId: 7 });
    const onMade = vi.fn();
    const copy = await machine.copy(target, 'install-test', onMade);
    expect(copy).toEqual({
      machine: 'm1',
      repo: 'web:install-test',
      guid: 'copy-guid',
      grand: GUID,
    });
    expect(onMade).toHaveBeenCalledWith(copy);
    expect(calls()[0]).toMatchObject({
      functionName: 'repository_fork',
      params: { repository: 'web', tag: 'copy-guid', network_id: 7 },
    });
    expect(calls()[0].params).not.toHaveProperty('up');
    await machine.start(copy);
    expect(calls()[1].params).toEqual({ repository: 'web:install-test', mount: true, grand: GUID });
  });
});

describe('every machine call', () => {
  it('captures the output, shows no step and waits for the end', async () => {
    await machine.start(target);
    await machine.applyFiles(target, { Rediaccfile: 'x' });
    for (const options of calls()) {
      expect(options).toMatchObject({ captureOutput: true, quietSpinners: true });
      expect(options.attachWindowMs).toBeGreaterThan(60 * 60_000);
    }
  });

  it('takes a job that still runs, and a failed one, for a failure without its output', async () => {
    const noise = { stdout: 'planted', stderr: 'planted', error: 'planted' };
    for (const change of [
      { state: 'running' },
      { success: false, errorCode: 'LICENSE_REQUIRED' },
    ]) {
      mocks.execute.mockResolvedValue({ ...answer(), ...noise, ...change });
      const error = await machine.start(target).catch((caught: unknown) => caught as Error);
      expect(error).toBeInstanceOf(Error);
      expect(JSON.stringify([String(error), error])).not.toContain('planted');
    }
  });

  it('keeps the words of the services it uses out of the output', async () => {
    mocks.repos.set('web', { repositoryGuid: GUID });
    mocks.license.mockImplementation(() => {
      mocks.warnings.push('planted');
    });
    await machine.remove(target);
    expect(mocks.warnings).toEqual([]);
    expect(mocks.output.setQuiet.mock.calls).toEqual([[true], [false]]);
  });
});

describe('what is read of a machine', () => {
  it('reads memory, space and the ports of others', async () => {
    says(
      [
        'memory\t2048',
        'disk\t4096',
        'listener\ttcp\t0.0.0.0:25\tusers:(("master",pid=1,fd=1))',
        'listener\ttcp\t0.0.0.0:443\tusers:(("traefik",pid=2,fd=1))',
        'listener\ttcp\t127.0.0.1:5432\tusers:(("postgres",pid=3,fd=1))',
        'listener\tudp\t[::]:53\t',
        'end',
      ].join('\n')
    );
    mocks.status.mockResolvedValue({
      containers: { containers: [{ labels: { 'rediacc.tcp_ports': '465, 993' } }] },
    });
    const facts = await machine.facts('m1');
    expect(facts).toMatchObject({ memoryBytes: 2048, diskBytes: 4096 });
    expect(facts.listeners).toEqual(
      expect.arrayContaining([
        { protocol: 'tcp', port: 25 },
        { protocol: 'udp', port: 53 },
        { protocol: 'tcp', port: 465 },
        { protocol: 'tcp', port: 993 },
      ])
    );
    expect(facts.listeners).not.toContainEqual({ protocol: 'tcp', port: 443 });
    expect(facts.listeners).not.toContainEqual({ protocol: 'tcp', port: 5432 });
  });

  it('leaves out what it could not read', async () => {
    says('memory\t\ndisk\t\nunread\nend');
    mocks.status.mockResolvedValue({});
    expect(await machine.facts('m1')).toEqual({
      memoryBytes: undefined,
      diskBytes: undefined,
      listeners: undefined,
    });
    says('memory\t2048');
    await expect(machine.facts('m1')).rejects.toThrow();
  });

  it('knows a machine, a member of a cluster and a name that is taken', async () => {
    expect(await machine.machineState('m1')).toBe('ready');
    expect(await machine.machineState('node')).toBe('cluster');
    expect(await machine.machineState('other')).toBe('unknown');
    mocks.repos.set('web', { repositoryGuid: GUID });
    expect(await machine.nameState('web')).toBe('taken');
    expect(await machine.nameState('Not A Name')).toBe('invalid');
    expect(await machine.nameState('web:tag')).toBe('invalid');
    expect(await machine.nameState('shop')).toBe('free');
  });

  it.each([
    ['healthy', 'green'],
    ['warming', 'wait'],
    ['unhealthy', 'wait'],
    ['unknown', 'wait'],
  ])('reads the health %s as %s', async (state, expected) => {
    mocks.execute.mockResolvedValue(answer({ state, detail: 'planted' }));
    expect(await machine.health(target)).toBe(expected);
    expect(calls()[0].probe).toBe(true);
  });

  it('takes the health of each program from its container', async () => {
    const container = (service: string, repo: string, more: object) => ({
      labels: { 'rediacc.repo_name': repo, 'com.docker.compose.service': service },
      state: 'running',
      status: 'Up 1 minute',
      ...more,
    });
    mocks.status.mockResolvedValue({
      containers: {
        containers: [
          container('db', 'web', { health: { status: 'healthy', failing_streak: 0 } }),
          container('app', 'web', { status: 'Up 1 minute (unhealthy)' }),
          container('cache', 'web', { status: 'Up 1 minute (health: starting)' }),
          container('worker', 'web', {}),
          container('cron', 'web', { state: 'exited' }),
          container('loop', 'web', { state: 'restarting' }),
          container('app', 'web:other', {}),
        ],
      },
    });
    const states = await machine.programs(target);
    expect(Object.fromEntries(states.map(({ service, state }) => [service, state]))).toEqual({
      db: 'healthy',
      app: 'unhealthy',
      cache: 'starting',
      worker: 'running',
      cron: 'stopped',
      loop: 'starting',
    });
  });

  it('counts the kept files and reads the record', async () => {
    says('settings\tabc\nfolder\thtml\t12\nfolder\tdb\t0\nend\n');
    expect(await machine.kept(target, ['html', 'db'])).toEqual({
      settings: 'abc',
      folders: { html: 12, db: 0 },
    });
    const text = Buffer.from('{"app":"x"}').toString('base64');
    mocks.execute.mockResolvedValue(answer(`noise\nRDC_CAT_B64:${text}\n`));
    expect(await machine.readFile(target, 'blueprint.json')).toBe('{"app":"x"}');
  });
});

describe('the scripts, run by a real shell', () => {
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(path.join(tmpdir(), 'install-live-'));
    // Stands for the root rights of the machine.
    writeFileSync(path.join(dir, 'sudo'), '#!/bin/sh\nshift\nexec "$@"\n', { mode: 0o755 });
    mocks.exec.mockImplementation(
      (command: string, options: { stdin?: string; onStdout?: (data: Buffer) => void }) => {
        const here = command.replaceAll(/'[^']*\/mounts\/[^']*'/g, `'${dir}'`);
        const run = spawnSync('sh', ['-c', here.replace(WK_DATASTORE_PATH, dir)], {
          input: options.stdin,
          env: { ...process.env, PATH: `${dir}:${process.env.PATH}` },
        });
        options.onStdout?.(run.stdout);
        return run.status ?? 1;
      }
    );
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it('reads the memory and the space of this computer', async () => {
    mocks.status.mockResolvedValue({});
    const facts = await machine.facts('m1');
    expect(facts.memoryBytes).toBeGreaterThan(1e6);
    expect(facts.diskBytes).toBeGreaterThan(1e6);
  });

  it('writes the settings, leaves a mark and counts what is kept', async () => {
    writeFileSync(path.join(dir, 'docker-compose.yml'), '');
    mkdirSync(path.join(dir, 'data/.steps'), { recursive: true });
    mkdirSync(path.join(dir, 'data/html'));
    writeFileSync(path.join(dir, 'data/html/a b'), '');
    writeFileSync(path.join(dir, 'data/html/two\nlines'), '');
    await machine.writeSettings(target, SECRET);
    await machine.leaveMark(target, 'data/.steps/certificate');
    expect(readFileSync(path.join(dir, '.env'), 'utf8')).toBe(SECRET);
    expect(existsSync(path.join(dir, 'data/.steps/certificate'))).toBe(true);
    const kept = await machine.kept(target, ['html', 'none']);
    expect(kept.folders).toEqual({ html: 2, none: 0 });
    expect(kept.settings).toMatch(/^[0-9a-f]{64}$/);
  });
});

describe('the engine', () => {
  it('is ready only when rdc and the machine know both calls', async () => {
    const both = ['repository_route_hold', 'repository_writes'];
    says(JSON.stringify({ version: 'dev', functions: ['setup', ...both] }));
    expect(await engine.ready('m1')).toBe(true);
    says(JSON.stringify({ version: 'dev', functions: ['setup', both[0]] }));
    expect(await engine.ready('m1')).toBe(false);
    mocks.functions = [both[0]];
    mocks.exec.mockClear();
    expect(await engine.ready('m1')).toBe(false);
    expect(mocks.exec).not.toHaveBeenCalled();
    mocks.functions = both;
  });

  it('asks for the hold and takes only a plain yes or no', async () => {
    mocks.execute.mockResolvedValue(answer({ held: true }));
    expect(await engine.routeHold(target, 'certificate', ['a.example.com'])).toEqual({
      held: true,
    });
    expect(calls()[0]).toMatchObject({
      functionName: 'repository_route_hold',
      params: { repository: 'web', action: 'certificate', hosts: 'a.example.com' },
    });
    for (const action of ['set', 'lift'] as const) {
      mocks.execute.mockClear();
      mocks.execute.mockResolvedValue(answer({ held: true, state: 'held', reason: 'person' }));
      expect(await engine.routeHold(target, action)).toMatchObject({
        held: true,
        reason: 'person',
      });
      expect(calls()[0]).toMatchObject({
        params: { repository: 'web', action, reason: 'install' },
      });
    }
    mocks.execute.mockResolvedValue(answer({ held: 'yes' }));
    await expect(engine.routeHold(target, 'status')).rejects.toThrow();
  });

  it('asks for the writes and refuses an answer that is not whole', async () => {
    const writes = [{ service: 'app', path: '/srv/x', change: 'added' }];
    mocks.execute.mockResolvedValue(answer({ complete: true, writes }));
    expect(await engine.writesOutside(target, { app: ['/data', '/conf'] })).toEqual(writes);
    expect(calls()[0].params).toEqual({
      repository: 'web',
      kept: JSON.stringify({ app: ['/data', '/conf'] }),
    });
    mocks.execute.mockResolvedValue(answer({ complete: false, writes: [] }));
    await expect(engine.writesOutside(target, {})).rejects.toThrow();
  });
});
