/** The real calls behind an install and a publish: which function runs with which parameters. The job of the install itself is in install-whole-way.test.ts. */

import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { WK_DATASTORE_PATH } from '@rediacc/shared/config/well-known.generated';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  execute: vi.fn(),
  exec: vi.fn(),
  release: vi.fn(),
  repos: new Map<string, Record<string, unknown>>(),
  dns: vi.fn(),
  status: vi.fn(),
  functions: ['repository_route_hold'],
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
vi.mock('../../../commands/repo-create-delete.js', () => ({
  knownRepoKeys: async () => [...mocks.repos.keys()],
}));
vi.mock('../../../commands/repo-batch-utils.js', () => ({ ensureDns: mocks.dns }));
vi.mock('../../config/config-resources.js', () => ({
  configService: {
    getRepository: async (ref: string) => mocks.repos.get(ref),
    getLiveGrand: async (name: string) => mocks.repos.get(name),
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

  it('is a probe, so its output never becomes the answer of a served command', async () => {
    await machine.start(target);
    await machine.applyFiles(target, { Rediaccfile: 'x' });
    expect(calls().map((options) => options.probe)).toEqual([true, true]);
  });

  it('keeps the words of the services it uses out of the output', async () => {
    mocks.dns.mockImplementation(() => {
      mocks.warnings.push('planted');
    });
    await machine.makeDns(target);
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

  it('reads the record', async () => {
    const text = Buffer.from('{"app":"x"}').toString('base64');
    mocks.execute.mockResolvedValue(answer(`noise\nRDC_CAT_B64:${text}\n`));
    expect(await machine.readFile(target, 'blueprint.json')).toBe('{"app":"x"}');
  });
});

describe('the script, run by a real shell', () => {
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(path.join(tmpdir(), 'install-live-'));
    // Stands for the root rights of the machine.
    writeFileSync(path.join(dir, 'sudo'), '#!/bin/sh\nshift\nexec "$@"\n', { mode: 0o755 });
    mocks.exec.mockImplementation(
      (command: string, options: { onStdout?: (data: Buffer) => void }) => {
        const run = spawnSync('sh', ['-c', command.replace(WK_DATASTORE_PATH, dir)], {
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
});

describe('the engine', () => {
  it('is ready only when rdc and the machine know the install and the hold', async () => {
    const needed = ['repository_route_hold', 'repository_install', 'repository_install_status'];
    says(JSON.stringify({ version: 'dev', functions: ['setup', ...needed] }));
    expect(await engine.ready('m1')).toBe(true);
    for (const missing of needed) {
      says(JSON.stringify({ functions: needed.filter((name) => name !== missing) }));
      expect(await engine.ready('m1')).toBe(false);
    }
    mocks.functions = [];
    mocks.exec.mockClear();
    expect(await engine.ready('m1')).toBe(false);
    expect(mocks.exec).not.toHaveBeenCalled();
    mocks.functions = ['repository_route_hold'];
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
});
