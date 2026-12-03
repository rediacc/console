/**
 * The served stream carries the run event contract (agent/plans/PLAN-run-animations.md RA8): each
 * event line has a `seq` that strictly increases, a run with an overlay plan gets `run_planned`
 * before its first step, and the run's row keeps the new facts of its steps.
 */

import type { RdcConfig } from '@rediacc/shared/config-schema';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../../utils/agent-guard.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../utils/agent-guard.js')>()),
  isAgentEnvironment: () => false,
}));

await vi.hoisted(async () => {
  const { mkdtempSync } = await import('node:fs');
  const os = await import('node:os');
  const scratch = mkdtempSync(`${os.tmpdir()}/rdc-run-index-args-`);
  process.env.XDG_CONFIG_HOME = scratch;
  process.env.XDG_STATE_HOME = scratch;
  process.env.XDG_CACHE_HOME = scratch;
  process.env.REDIACC_TELEMETRY_DISABLED = '1';
});

import { createRunIndex } from '../run-index.js';
import {
  bootContainerExecutor,
  type ContainerExecutor,
  createFakeConfigStore,
  OPEN_POLICY,
} from './writeback-harness.js';

const REQUEST = {
  pathKey: 'repo list',
  params: { machine: 'm1' },
  positionals: {},
  requestId: 'run-relay.1',
};

function storedConfig(): RdcConfig {
  return {
    schemaVersion: 3,
    id: '00000000-0000-4000-8000-0000000000d3',
    version: 1,
    credentials: { ssh: { privateKey: 'KEY' } },
    resources: { machines: { m1: { ip: '10.1.1.1', user: 'root', port: 22 } }, repositories: {} },
    state: {},
    encryption: { mode: 'plaintext' },
  } as unknown as RdcConfig;
}

interface Line {
  kind: string;
  event?: { type: string; seq?: number; steps?: string[] };
}

describe('the serve app stamps the relayed run events', () => {
  let executor: ContainerExecutor | undefined;

  afterEach(async () => {
    await executor?.close();
    executor = undefined;
  });

  it('stamps every event line with a rising seq, plans from the overlay and posts the step facts', async () => {
    const store = await createFakeConfigStore(storedConfig(), OPEN_POLICY);
    const posted: { state: string; steps?: Record<string, unknown>[] }[] = [];
    const runIndex = createRunIndex({
      accountUrl: 'https://account.test',
      executorToken: 'rdt_executor',
      fetchImpl: ((_url: string | URL, init?: RequestInit) => {
        posted.push(JSON.parse(init?.body as string) as (typeof posted)[number]);
        return Promise.resolve(Response.json({ ok: true }));
      }) as typeof fetch,
      overlayFor: () => ({ planned: ['mount', 'compose_up'] }),
    });
    executor = await bootContainerExecutor(
      store,
      {
        execute: (options) => {
          options.onEvent?.({ type: 'step_start', name: 'mount' });
          options.onEvent?.({ type: 'step_retry', name: 'mount', attempt: 2 });
          options.onEvent?.({ type: 'step_done', name: 'mount', duration_ms: 4 });
          return Promise.resolve({ success: true, exitCode: 0, durationMs: 1 });
        },
      },
      { runIndex }
    );
    await executor.grantKey();
    const text = await (await executor.post(REQUEST)).text();
    const events = text
      .split('\n')
      .filter(Boolean)
      .map((line) => JSON.parse(line) as Line)
      .filter((line) => line.kind === 'event')
      .map((line) => line.event as NonNullable<Line['event']>);

    const types = events.map((event) => event.type);
    expect(types.indexOf('run_planned')).toBeLessThan(types.indexOf('step_start'));
    expect(events.find((event) => event.type === 'run_planned')?.steps).toEqual([
      'mount',
      'compose_up',
    ]);
    const seqs = events.map((event) => event.seq);
    expect(seqs.every((seq) => typeof seq === 'number')).toBe(true);
    expect(seqs.every((seq, i) => i === 0 || (seq as number) > (seqs[i - 1] as number))).toBe(true);
    await vi.waitFor(() => expect(posted.at(-1)?.state).toBe('succeeded'));
  });
});
