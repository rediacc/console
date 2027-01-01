/**
 * Telemetry across concurrent executor dispatches.
 *
 * The container executor is one process serving many callers. The telemetry
 * service is a process singleton, so three things had to stop assuming one command
 * per process: a failing request must not shut the SDK down for everyone, each
 * request needs its own command span (two `repo status` share a name), and a span
 * carries the organization the account server reported, and nobody else.
 *
 * The real Commander tree and the real dispatchCommand run. Only the OTel SDK
 * factory, the executor and the config are faked.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../config/network-id-discovery.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../config/network-id-discovery.js')>()),
  ensureRepositoryNetworkId: vi.fn(() => Promise.resolve(7)),
}));
vi.mock('../../config/config-resources.js', () => ({
  configService: {
    resetResourceView: vi.fn(),
    getRepository: vi.fn((name: string) =>
      Promise.resolve({ repositoryGuid: `guid-${name}`, credential: 'set', networkId: 7 })
    ),
    getRepositoryKey: vi.fn((name: string) => Promise.resolve(name)),
    getLanguage: vi.fn(() => Promise.resolve('en')),
    applyDefaults: vi.fn((options: Record<string, unknown>) => Promise.resolve(options)),
    setRuntimeConfig: vi.fn(),
    getLocalConfig: vi.fn(() => Promise.resolve({ machines: {}, repositories: {} })),
    getLocalMachine: vi.fn((name: string) =>
      Promise.resolve({ ip: '10.0.0.1', user: 'root', name })
    ),
    getUserEmail: vi.fn(() => Promise.resolve('executor@rediacc.test')),
    getTeam: vi.fn(() => Promise.resolve('executor-team')),
    getCurrent: vi.fn(() =>
      Promise.resolve({
        state: {},
        resources: {
          repositories: {
            alpha: { grand: 'base', tags: { base: {} }, placement: { machine: 'm1' } },
            beta: { grand: 'base', tags: { base: {} }, placement: { machine: 'm2' } },
          },
        },
      })
    ),
  },
}));

const sdk = vi.hoisted(() => {
  interface FakeSpan {
    name: string;
    attributes: Record<string, unknown>;
    status?: { code: number; message?: string };
    ended: boolean;
  }
  const spans: FakeSpan[] = [];
  const state = {
    spans,
    shutdown: vi.fn(() => Promise.resolve()),
    setup: vi.fn(),
  };
  return state;
});

vi.mock('../../telemetry/telemetry-setup.js', () => ({
  setupOtelSdk: (opts: unknown) => {
    sdk.setup(opts);
    const counter = { add: vi.fn() };
    return {
      sdk: { shutdown: sdk.shutdown },
      tracer: {
        startSpan: (name: string) => {
          const span = { name, attributes: {} as Record<string, unknown>, ended: false } as {
            name: string;
            attributes: Record<string, unknown>;
            status?: { code: number; message?: string };
            ended: boolean;
          };
          sdk.spans.push(span);
          return {
            setAttributes: (attrs: Record<string, unknown>) =>
              Object.assign(span.attributes, attrs),
            setStatus: (status: { code: number; message?: string }) => {
              span.status = status;
            },
            end: () => {
              span.ended = true;
            },
          };
        },
      },
      logger: { emit: vi.fn() },
      metricReader: { forceFlush: () => Promise.resolve() },
      commandCounter: counter,
      commandDuration: { record: vi.fn() },
      errorCounter: counter,
      apiCallDuration: { record: vi.fn() },
    };
  },
}));

const profiling = vi.hoisted(() => ({ start: vi.fn(), stop: vi.fn(() => Promise.resolve()) }));
vi.mock('../../telemetry/profiling.js', () => ({
  startProfiling: profiling.start,
  stopProfiling: profiling.stop,
}));

const credentialFetch = vi.hoisted(() => ({ command: vi.fn(), plain: vi.fn() }));
vi.mock('../../telemetry/otlp-credentials.js', async (original) => ({
  ...(await original<Record<string, unknown>>()),
  fetchCommandOtlpCredentials: credentialFetch.command,
  fetchOtlpCredentials: credentialFetch.plain,
}));

import { SpanStatusCode } from '@opentelemetry/api';
import type { ExecuteOptions, ExecuteResult, Executor } from '../../executor/types.js';
import {
  containerTelemetryConfig,
  initContainerTelemetry,
} from '../../telemetry/container-telemetry.js';
import { plainTelemetryLogin } from '../../telemetry/otlp-credentials.js';
import { currentRequestTelemetry } from '../../telemetry/request-telemetry.js';
import { telemetryService } from '../../telemetry/telemetry.js';
import { setOwnContainer } from '../../telemetry/telemetry-switch.js';
import { dispatchCommand, prepareCommand } from '../command-dispatch.js';

const SAVED_ENV = { ...process.env };

/** An executor whose calls all wait on one gate, so every dispatch is in flight together. */
function gatedExecutor(failMachine: string) {
  let open!: () => void;
  const gate = new Promise<void>((resolve) => {
    open = resolve;
  });
  let waiting = 0;
  const executor: Executor = {
    async execute(options: ExecuteOptions): Promise<ExecuteResult> {
      waiting += 1;
      if (waiting === 2) open();
      await gate;
      const failed = options.machineName === failMachine;
      return failed
        ? { success: false, exitCode: 7, durationMs: 1, error: 'the machine said no' }
        : { success: true, exitCode: 0, durationMs: 1, stdout: 'ok' };
    },
  };
  return executor;
}

function dispatchStatus(ref: string, executor: Executor, userId: string) {
  return dispatchCommand({
    prepared: prepareCommand('repo status', {}, { ref }),
    executor,
    onEvent: () => {},
    telemetryOrg: { orgId: `org-${userId}`, statistics: true },
  });
}

describe('container executor telemetry', () => {
  beforeEach(async () => {
    delete process.env.CI;
    delete process.env.REDIACC_TELEMETRY_DISABLED;
    process.env.REDIACC_REGION = 'eu';
    setOwnContainer(true);
    sdk.spans.length = 0;
    vi.clearAllMocks();
    telemetryService.setRuntimeOtlpCredentials({ user: 'u', pass: 'p' });
    // What `serve --mode container` does once, at process start.
    await telemetryService.initialize(containerTelemetryConfig());
  });

  afterEach(() => {
    process.env = { ...SAVED_ENV };
  });

  it('runs one SDK, under the executor service name, whatever the dispatches do', async () => {
    const executor = gatedExecutor('m1');

    const [failed, ok] = await Promise.all([
      dispatchStatus('alpha', executor, 'caller-a'),
      dispatchStatus('beta', executor, 'caller-b'),
    ]);

    // One of the two failed, and the other did not notice.
    expect(failed.result.success).toBe(false);
    expect(ok.result.success).toBe(true);

    // One SDK, built once, as the container executor in production in the Worker's region.
    expect(sdk.setup).toHaveBeenCalledTimes(1);
    expect(sdk.setup).toHaveBeenCalledWith(
      expect.objectContaining({
        serviceName: 'rediacc-proxy-executor',
        environment: 'production',
        region: 'eu',
      })
    );

    // The failing request did not shut it down.
    expect(sdk.shutdown).not.toHaveBeenCalled();
    expect(telemetryService.isRunning()).toBe(true);
  });

  it('opens one command span per request, each carrying its own organization', async () => {
    const executor = gatedExecutor('m1');

    await Promise.all([
      dispatchStatus('alpha', executor, 'caller-a'),
      dispatchStatus('beta', executor, 'caller-b'),
    ]);

    const commandSpans = sdk.spans.filter((s) => s.name === 'cli.command.repo status');
    expect(commandSpans).toHaveLength(2);
    expect(commandSpans.map((s) => s.attributes['user.organization']).sort()).toEqual([
      'org-caller-a',
      'org-caller-b',
    ]);
    // The organization is the only one a span names: no person, team or subscription, of the caller or of the executor.
    expect(JSON.stringify(commandSpans)).not.toMatch(
      /user\.id|user\.email|user\.team|team\.name|subscription|session|executor/
    );

    // Both spans were closed, the failing one as an error, the other as success. Neither overwrote the other under the shared command name.
    expect(commandSpans.every((s) => s.ended)).toBe(true);
    const byCaller = Object.fromEntries(
      commandSpans.map((s) => [s.attributes['user.organization'], s])
    );
    expect(byCaller['org-caller-a'].status?.code).toBe(SpanStatusCode.ERROR);
    expect(byCaller['org-caller-b'].status?.code).toBe(SpanStatusCode.OK);
  });

  it('sends neither the words of a remote command nor an error that repeats them', async () => {
    const executor: Executor = {
      execute: () =>
        Promise.resolve({
          success: false,
          exitCode: 7,
          durationMs: 1,
          error: 'mysql: access refused for S3NTINEL-word',
        }),
    };
    const { result } = await dispatchCommand({
      prepared: prepareCommand('repo exec', {}, { ref: 'alpha', cmd: ['mysql', 'S3NTINEL-word'] }),
      executor,
      onEvent: () => {},
      telemetryOrg: { orgId: 'o' },
    });

    expect(result.exitCode).toBe(7);
    const span = sdk.spans.find((s) => s.name === 'cli.command.repo exec');
    expect(span?.ended).toBe(true);
    expect(JSON.parse(String(span?.attributes['cli.args']))).toEqual(Array(3).fill('[REDACTED]'));
    expect(JSON.stringify(sdk.spans)).not.toContain('S3NTINEL');
  });

  it('runs the machine calls in the scope that names the organization and its yes', async () => {
    const decided: unknown[] = [];
    const executor: Executor = {
      execute: () => {
        decided.push(currentRequestTelemetry()?.org);
        return Promise.resolve({ success: true, exitCode: 0, durationMs: 1, stdout: 'ok' });
      },
    };
    for (const telemetryOrg of [{ orgId: 'o', servers: true }, { orgId: 'o' }]) {
      await dispatchCommand({
        prepared: prepareCommand('repo status', {}, { ref: 'alpha' }),
        executor,
        onEvent: () => {},
        telemetryOrg,
      });
    }
    // agentTelemetry (telemetry-switch.test.ts) decides on exactly this.
    expect(decided).toEqual([{ orgId: 'o', servers: true }, { orgId: 'o' }]);
  });

  it('leaves credentials, SDK start and profiling to the process, not the request', async () => {
    const executor = gatedExecutor('none');

    await Promise.all([
      dispatchStatus('alpha', executor, 'caller-a'),
      dispatchStatus('beta', executor, 'caller-b'),
    ]);

    expect(credentialFetch.command).not.toHaveBeenCalled();
    expect(credentialFetch.plain).not.toHaveBeenCalled();
    expect(profiling.start).not.toHaveBeenCalled();
  });
});

describe('initContainerTelemetry (serve --mode container start)', () => {
  beforeEach(() => {
    process.env.REDIACC_EXECUTOR_TARGET = 'eu';
    delete process.env.CI;
    delete process.env.REDIACC_TELEMETRY_DISABLED;
    vi.clearAllMocks();
    credentialFetch.plain.mockResolvedValue({ user: 'u', pass: 'p' });
  });

  afterEach(() => {
    process.env = { ...SAVED_ENV };
  });

  it('fetches the credential and initialises the SDK when telemetry is enabled', async () => {
    const init = vi.spyOn(telemetryService, 'initialize').mockResolvedValue(undefined);
    await initContainerTelemetry();
    // The egress of the container refuses the tunnel, so the credential is asked with a plain GET.
    expect(credentialFetch.plain.mock.calls).toEqual([[expect.any(String), plainTelemetryLogin]]);
    expect(init).toHaveBeenCalledWith(
      expect.objectContaining({ serviceName: 'rediacc-proxy-executor' })
    );
    init.mockRestore();
  });

  it.each([
    ['CI', { CI: 'true' }],
    ['REDIACC_TELEMETRY_DISABLED', { REDIACC_TELEMETRY_DISABLED: '1' }],
  ])('makes no credential fetch and starts no SDK when %s is set', async (_name, env) => {
    Object.assign(process.env, env);
    const init = vi.spyOn(telemetryService, 'initialize').mockResolvedValue(undefined);
    await initContainerTelemetry();
    expect(credentialFetch.plain).not.toHaveBeenCalled();
    expect(init).not.toHaveBeenCalled();
    init.mockRestore();
  });
});
