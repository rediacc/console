/**
 * The run row's structured result is the call's in-memory result store entry (PLAN-run-result-store RS3):
 * the dispatcher ends the row after `shapeOutput` stored the output, so `RunOutcome.result` is the stored
 * (redacted, ANSI-stripped) copy and stdout is only the fallback when no entry exists.
 */

import type { RdcConfig } from '@rediacc/shared/config-schema';
import { listProxyTools } from '@rediacc/shared/mcp/registry';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { TEST_GATE } from '../../ai/guards/pipeline.js';
import { ResultStore, resultScopeOf } from '../../ai/result-store.js';
import { prepareCall } from '../../ai/tools/request.js';
import { runAiTool } from '../../ai/tools.js';
import type { ExecuteResult, Executor } from '../../executor/types.js';
import { createRedactor } from '../../redact/redactor.js';
import { dispatcher } from '../mcp-call-dispatch.js';
import { RunStream } from '../run-index.js';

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
          },
        },
      })
    ),
  },
}));

const TELEMETRY_BEFORE = process.env.REDIACC_TELEMETRY_DISABLED;
process.env.REDIACC_TELEMETRY_DISABLED = '1';
afterAll(() => {
  if (TELEMETRY_BEFORE === undefined) delete process.env.REDIACC_TELEMETRY_DISABLED;
  else process.env.REDIACC_TELEMETRY_DISABLED = TELEMETRY_BEFORE;
});

const principal = { userId: 'u1', orgId: 'o1', userEmail: 'u1@customer.test' };
const STDOUT = '\u001b[32m{"state":"up"}\u001b[0m';
const STORED = '{"state":"up"}';

const config = {
  schemaVersion: 3,
  id: '00000000-0000-4000-8000-0000000000e1',
  version: 1,
  resources: {
    machines: { m1: { ip: '10.1.1.1', user: 'root', port: 22 } },
    repositories: {
      alpha: {
        grand: 'latest',
        placement: { machine: 'm1' },
        tags: { latest: { repositoryGuid: '11111111-1111-4111-8111-111111111111' } },
      },
    },
  },
  encryption: { mode: 'plaintext' },
  policy: { version: 1, defaults: { commands: { allow: ['*'] }, allowGrandRepos: true } },
} as unknown as RdcConfig;

function fakeIndex() {
  const handle = {
    runId: '',
    step: vi.fn(),
    stepDone: vi.fn(),
    job: vi.fn(),
    observe: vi.fn(),
    stream: new RunStream(),
    end: vi.fn((_outcome: unknown) => Promise.resolve()),
  };
  const index = {
    begin: vi.fn(() => handle),
    jobEvents: vi.fn(),
    stampPolled: vi.fn(),
    endJob: vi.fn(),
  };
  return { index, handle };
}

function executorOf(stdout: string): Executor {
  return {
    execute: (): Promise<ExecuteResult> =>
      Promise.resolve({ success: true, exitCode: 0, durationMs: 1, stdout }),
  };
}

const SECRET = 'hunter2-very-secret-value';

async function runTool(
  results: boolean,
  options: { stdout?: string; redactor?: ReturnType<typeof createRedactor> } = {}
) {
  const executor = executorOf(options.stdout ?? STDOUT);
  const { index, handle } = fakeIndex();
  const spec = listProxyTools().find((e) => e.name === 'repo_status');
  if (!spec) throw new Error('repo_status is not served');
  const input = { ref: 'alpha' };
  const checked = prepareCall(spec, input, undefined);
  if ('status' in checked) throw new Error('repo_status was refused');
  const run = dispatcher(
    {
      deps: {
        executor,
        auth: { canWriteAudit: () => Promise.resolve({ ok: true }) },
        runIndex: index,
        sessions: { sessionForExec: () => 'latest-session', isSealed: () => true },
      },
      busy: { track: <T>(fn: () => Promise<T>) => fn() },
      handle: { grantId: '', config, principal, scope: { readOnly: false } },
      requestId: 'conv-1:call-1',
      windowMs: 10_000,
    } as never,
    checked.request
  );
  const store = new ResultStore();
  await runAiTool(
    {
      principal: { ...principal, teamId: null, orgRole: 'owner' },
      config,
      gate: TEST_GATE,
      redactor: options.redactor ?? createRedactor(),
      run,
      ...(results ? { results: resultScopeOf(store, 'scope') } : {}),
    } as never,
    spec,
    input,
    { toolCallId: 'call-1' }
  );
  await vi.waitFor(() => expect(handle.end).toHaveBeenCalledTimes(1));
  return { ended: handle.end.mock.calls[0]?.[0] as { result?: string; stdout?: string }, store };
}

describe('the run row result of a dispatched tool call', () => {
  it('is the result store entry, not the raw stdout', async () => {
    const { ended, store } = await runTool(true);
    const entry = store.get('scope', 'r1');
    expect(entry?.raw).toBe(STORED);
    expect(ended.result).toBe(entry?.raw);
    expect(ended.result).not.toBe(STDOUT);
  });

  it('is the redacted copy: a known secret in stdout never reaches the row result', async () => {
    const stdout = `{"state":"up","note":"${SECRET}"}`;
    const redactor = createRedactor({ secrets: [{ value: SECRET, label: 'test-secret' }] });
    const { ended, store } = await runTool(true, { stdout, redactor });
    expect(store.get('scope', 'r1')?.raw).not.toContain(SECRET);
    expect(ended.result).not.toContain(SECRET);
    expect(ended.result).toBe(store.get('scope', 'r1')?.raw);
  });

  it('control: the same stdout with an empty redactor keeps the value, so the test above can fail', async () => {
    const stdout = `{"state":"up","note":"${SECRET}"}`;
    const { ended } = await runTool(true, { stdout });
    expect(ended.result).toContain(SECRET);
  });

  it('control: with no store entry the row carries no result of its own, so stdout is the fallback', async () => {
    const { ended } = await runTool(false);
    expect(ended.result).toBeUndefined();
  });
});
